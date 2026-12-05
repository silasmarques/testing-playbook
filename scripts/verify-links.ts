// As URLs externas citadas na norma ainda respondem?
//   deno task links
//
// Fica FORA de `deno task ci`: depende de rede e de site de terceiro, e teste que falha
// por motivo alheio ao diff é o teste instável que a norma proíbe (inegociável 8).
// Roda no workflow semanal (review-cadence) e antes de atualizar um `last-review`.
//
// Limite: status 2xx prova que a página existe, não que ainda diz o que citamos.
// Isso continua sendo leitura humana.

import { prose, readDocs } from "./verify-docs.ts";

export type Status = (url: string) => Promise<number>;

/** URLs em links de prosa e em `sources` do frontmatter, com os arquivos que as citam. */
export function externalUrls(texts: Map<string, string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [file, text] of texts) {
    const found = [
      ...[...prose(text).matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]!),
      ...[...text.matchAll(/^\s+-\s+(https?:\/\/\S+)\s*$/gm)].map((m) => m[1]!),
      ...[...prose(text).matchAll(/(?<![(\w])(https?:\/\/[^\s)>`"]+)/g)].map((m) => m[1]!.replace(/[.,;]$/, "")),
    ];
    for (const url of new Set(found)) out.set(url, [...(out.get(url) ?? []), file]);
  }
  return out;
}

export async function checkLinks(texts: Map<string, string>, status: Status): Promise<string[]> {
  const errors: string[] = [];
  const urls = [...externalUrls(texts)].sort(([a], [b]) => a.localeCompare(b));
  const results = await Promise.all(urls.map(async ([url]) => { try { return await status(url); } catch { return 0; } }));
  urls.forEach(([url, files], i) => {
    const code = results[i]!;
    if (code < 200 || code >= 300) errors.push(`fonte fora do ar (${code || "sem resposta"}): ${url} — citada em ${files.join(", ")}`);
  });
  return errors;
}

const httpStatus: Status = async (url) => {
  const r = await fetch(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (link-check)" }, signal: AbortSignal.timeout(30_000) });
  await r.body?.cancel();
  return r.status;
};

if (import.meta.main) {
  const texts = await readDocs(".");
  const errors = await checkLinks(texts, httpStatus);
  if (errors.length) {
    console.error(`verify-links: ${errors.length} problema(s)\n`);
    for (const e of errors) console.error(`  - ${e}`);
    Deno.exit(1);
  }
  console.log(`verify-links OK: ${externalUrls(texts).size} URLs externas responderam.`);
}
