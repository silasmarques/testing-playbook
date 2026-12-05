// Verificação determinística do testing-playbook (CI e local):
//   deno task docs            (ou: deno run --allow-read scripts/verify-docs.ts [--strict-dates])
//
// 1. Todo link relativo (arquivo OU pasta) aponta para algo que existe, e toda âncora
//    (#título) aponta para um título que existe. Links ao repo companheiro
//    (../security-playbook/...) são conferidos quando ele está clonado ao lado; sem
//    ele, são apenas contados.
// 2. Frontmatter dos módulos: bloco no topo, `last-review` válido, `sources` http(s);
//    toda URL citada no corpo do módulo está em `sources`.
// 3. Regras: ids Rn/Pn sem duplicata; toda referência ("[viola R3]", "(R1, R7)",
//    "test-layers R3", "[test-layers](…) P1", "inegociável 13") aponta para algo que existe.
// 4. Inegociáveis numeradas em sequência; contagens anunciadas batem com o que existe.
// 5. Todo módulo e prompt está no roteamento do TESTING.md (nada órfão).
// 6. Limites de tamanho. Cadência de revisão: aviso; com --strict-dates, erro.
// 7. Com --git: módulo alterado depois do próprio `last-review` é erro.
//
// As garantias acima são provadas em scripts/verify-docs.test.ts, que quebra cada uma
// de propósito e exige que esta verificação acuse. E scripts/verify-docs.mutants.test.ts
// prova que nenhuma ficou sem mutação: neutraliza cada `errors.push` deste arquivo e
// exige que a suíte perceba. Por isso cada `errors.push` fica numa linha só.
//
// O que fica de fora (precisa de rede): se as URLs externas ainda respondem — isso é
// scripts/verify-links.ts, que roda no workflow semanal.

export interface Result { errors: string[]; warnings: string[]; info: string[]; summary: string }
export interface Options {
  strictDates?: boolean;
  today?: number;
  /** Data (AAAA-MM-DD) da última alteração de um arquivo, ou null se desconhecida. Sem isto, a garantia 7 não roda. */
  lastChange?: (path: string) => Promise<string | null>;
}

const MODULE_DIRS = ["strategy", "playbooks"] as const;
const DOC_DIRS = ["strategy", "playbooks", "prompts", "examples", "templates"] as const;
/** Pastas cujos .md têm os links conferidos, mas que não entram no roteamento do TESTING.md. */
const LINK_ONLY_DIRS = ["lab"] as const;
/** Dias até a revisão vencer: playbooks trimestral (+30 de folga); strategy anual. */
const REVIEW_LIMIT: Record<string, number> = { playbooks: 120, strategy: 400 };

/** Resolve "a/./b/../c" sem tocar no disco. */
function normalize(p: string): string {
  const out: string[] = [];
  for (const part of p.split("/")) {
    if (part === "." ) continue;
    if (part === ".." && out.length && out[out.length - 1] !== "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

const exists = async (p: string) => { try { await Deno.stat(p); return true; } catch { return false; } };

/** Troca blocos de código por linhas vazias: link dentro de exemplo não é da doc. */
export const prose = (md: string) => md.replace(/```[\s\S]*?```/g, (b) => "\n".repeat(b.split("\n").length - 1));

/** Âncora que o GitHub gera para um título. */
const slug = (h: string) =>
  h.trim().toLowerCase().replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{N}\p{M} _-]/gu, "").replace(/ /g, "-");

function anchorsOf(md: string): Set<string> {
  const out = new Set<string>();
  for (const m of prose(md).matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const base = slug(m[1]!);
    let s = base;
    for (let n = 1; out.has(s); n++) s = `${base}-${n}`;
    out.add(s);
  }
  return out;
}

async function mdIn(root: string, dir: string): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(dir === "." ? root : `${root}/${dir}`)) {
    if (e.isFile && e.name.endsWith(".md")) out.push(dir === "." ? e.name : `${dir}/${e.name}`);
  }
  return out.sort();
}

/** Todos os .md que fazem parte do produto, por caminho relativo. */
export async function readDocs(root: string): Promise<Map<string, string>> {
  const files = await mdIn(root, ".");
  for (const d of [...DOC_DIRS, ...LINK_ONLY_DIRS]) files.push(...await mdIn(root, d));
  const texts = new Map<string, string>();
  for (const f of files) texts.set(f, await Deno.readTextFile(`${root}/${f}`));
  return texts;
}

export async function verify(root: string, opts: Options = {}): Promise<Result> {
  const errors: string[] = [], warnings: string[] = [], info: string[] = [];
  const today = opts.today ?? Date.now();

  const texts = await readDocs(root);
  const files = [...texts.keys()];

  // --- 1. links relativos ---
  const companionPresent = await exists(`${root}/../security-playbook/SECURITY.md`);
  let companionRefs = 0;
  for (const [file, text] of texts) {
    const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : ".";
    for (const m of prose(text).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:)/.test(m[1]!)) continue;
      const [target = "", fragment] = m[1]!.split("#");
      if (target.includes("security-playbook")) {
        companionRefs++;
        if (!companionPresent) continue;
      }
      if (target && !(await exists(`${root}/${dir}/${target}`))) errors.push(`link quebrado: ${file} -> ${m[1]}`);
      // âncora: só dá para conferir em .md deste repo (o próprio arquivo ou outro já lido)
      const alvo = target ? [...texts.keys()].find((f) => `${root}/${f}` === normalize(`${root}/${dir}/${target}`)) : file;
      if (fragment && alvo && !anchorsOf(texts.get(alvo)!).has(decodeURIComponent(fragment))) errors.push(`âncora quebrada: ${file} -> ${m[1]}`);
    }
  }
  if (companionRefs) {
    info.push(companionPresent
      ? `${companionRefs} referência(s) ao security-playbook conferida(s) (repo irmão presente).`
      : `${companionRefs} referência(s) ao security-playbook NÃO conferida(s): repo irmão ausente.`);
  }

  // --- 2. frontmatter + 3a. ids de regra ---
  interface Module { path: string; name: string; ids: Set<string>; review: string | null }
  const modules = new Map<string, Module>();
  for (const dir of MODULE_DIRS) {
    for (const path of await mdIn(root, dir)) {
      const text = texts.get(path)!;
      const fm = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
      if (fm === undefined) errors.push(`sem frontmatter no topo: ${path}`);
      const review = fm?.match(/^last-review:\s*(\d{4}-\d{2}-\d{2})\s*$/m)?.[1] ?? null;
      if (!review || Number.isNaN(Date.parse(review))) errors.push(`frontmatter sem last-review válido: ${path}`);
      const src = fm?.match(/^sources:\s*\n((?:\s+-.*\n?)*)/m);
      if (fm !== undefined && /^sources:/m.test(fm)) {
        const items = (src?.[1] ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
        if (items.length === 0) errors.push(`sources vazio: ${path}`);
        for (const it of items) if (!/^-\s+https?:\/\/\S+$/.test(it)) errors.push(`source inválida em ${path}: ${it}`);
      }
      // URL citada no corpo sem estar em sources é afirmação com fonte que ninguém se comprometeu a reabrir
      const declared = new Set((src?.[1] ?? "").split("\n").map((l) => l.trim().replace(/^-\s+/, "")));
      for (const m of prose(text).matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
        if (!declared.has(m[1]!) && !m[1]!.startsWith("https://github.com/silasmarques/")) errors.push(`fonte fora de sources: ${path} cita ${m[1]} no corpo, mas não em sources`);
      }
      const ids = new Set<string>();
      const found = [
        ...[...text.matchAll(/^- \*\*(R\d+) — /gm)].map((m) => m[1]!),
        ...[...text.matchAll(/^### (P\d+) — /gm)].map((m) => m[1]!),
      ];
      for (const id of found) {
        if (ids.has(id)) errors.push(`id duplicado: ${path} define ${id} mais de uma vez`);
        ids.add(id);
      }
      if (![...ids].some((i) => i.startsWith("R"))) errors.push(`módulo sem regras (Rn): ${path}`);
      const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
      modules.set(name, { path, name, ids, review: Number.isNaN(Date.parse(review ?? "")) ? null : review });
    }
  }

  // --- 3b. referências a regras ---
  const names = [...modules.keys()].sort((a, b) => b.length - a.length).join("|");
  const crossRe = new RegExp("(?<![\\w/-])`?(" + names + ")(?:\\.md)?`?\\s+([RP]\\d+)", "g");
  /** A mesma referência escrita como link: "[test-layers](strategy/test-layers.md) P3". */
  const linkRe = new RegExp("\\]\\((?:[^)\\s]*/)?(" + names + ")\\.md\\)\\s+([RP]\\d+)", "g");
  for (const [file, text] of texts) {
    const own = [...modules.values()].find((m) => m.path === file);
    const ownCheck = (id: string, ctx: string) => {
      if (own && !own.ids.has(id)) errors.push(`referência inexistente: ${file} cita ${id} (${ctx})`);
    };
    // "módulo Rn" em qualquer arquivo
    for (const m of [...text.matchAll(crossRe), ...text.matchAll(linkRe)]) {
      if (!modules.get(m[1]!)!.ids.has(m[2]!)) errors.push(`referência inexistente: ${file} cita ${m[1]} ${m[2]}`);
    }
    if (!own) continue;
    // "[viola R1, R7]" / "[viola test-layers R3]"
    for (const m of text.matchAll(/\[viola ([^\]]+)\]/g)) {
      for (const part of m[1]!.split(/[,;]/).map((p) => p.trim())) {
        if (/^[RP]\d+$/.test(part)) ownCheck(part, m[0]);
        else if (!new RegExp(`^\`?(?:${names})(?:\\.md)?\`? [RP]\\d+$`).test(part)) {
          errors.push(`referência não reconhecida: ${file} ${m[0]} — use "Rn" ou "<módulo> Rn"`);
        }
      }
    }
    // "(R1, R7)" / "(R4/R5)" / "(P1)"
    for (const m of text.matchAll(/\(((?:[RP]\d+)(?:\s*[,/]\s*[RP]\d+)*)\)/g)) {
      for (const id of m[1]!.split(/\s*[,/]\s*/)) ownCheck(id, m[0]);
    }
  }

  // --- 4. inegociáveis e contagens ---
  const testing = texts.get("TESTING.md") ?? "";
  const b1 = testing.slice(testing.indexOf("## Bloco 1"), testing.indexOf("## Bloco 2"));
  const rules = [...b1.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]));
  if (rules.length === 0) errors.push("TESTING.md: Bloco 1 sem inegociáveis");
  rules.forEach((n, i) => { if (n !== i + 1) errors.push(`TESTING.md: inegociável fora de sequência (esperado ${i + 1}, achado ${n})`); });
  for (const [file, text] of texts) {
    for (const m of text.matchAll(/inegociáve(?:l|is) (\d+)/g)) {
      if (Number(m[1]) < 1 || Number(m[1]) > rules.length) errors.push(`referência inexistente: ${file} cita a inegociável ${m[1]}, mas existem ${rules.length}`);
    }
  }
  const count = (dir: string) => files.filter((f) => f.startsWith(`${dir}/`)).length;
  const expected = { rules: rules.length, strategy: count("strategy"), playbooks: count("playbooks"), prompts: count("prompts"), examples: count("examples") };
  const expectCount = (file: string, re: RegExp, n: number, what: string, required = true) => {
    const all = [...(texts.get(file) ?? "").matchAll(re)];
    if (all.length === 0 && required) errors.push(`${file}: não anuncia a contagem de ${what}`);
    for (const m of all) if (Number(m[1]) !== n) errors.push(`${file}: anuncia ${m[1]} ${what}, mas existem ${n}`);
  };
  for (const f of ["README.md", "TESTING.md"]) {
    expectCount(f, /(\d+) (?:regras )?inegociáveis/gi, expected.rules, "inegociáveis", f === "README.md");
    expectCount(f, /(\d+) módulos (?:de estratégia|(?:de )?\[strategy\/\])/g, expected.strategy, "módulos de strategy");
    expectCount(f, /(\d+) (?:\[playbooks\/\]|playbooks de camada)/g, expected.playbooks, "playbooks");
    expectCount(f, /(\d+) (?:\[prompts?\/?\]|prompts? prontos?)/g, expected.prompts, "prompts");
    expectCount(f, /(\d+) \[exemplos? resolvidos?\]/g, expected.examples, "exemplos resolvidos");
  }

  // --- 5. roteamento completo ---
  const b2 = testing.slice(testing.indexOf("## Bloco 2"), testing.indexOf("## Bloco 3"));
  for (const f of files) {
    if (DOC_DIRS.some((d) => f.startsWith(`${d}/`)) && !b2.includes(`(${f})`)) errors.push(`fora do roteamento: ${f} não aparece no Bloco 2 do TESTING.md`);
  }

  // --- 6. tamanho e cadência ---
  const lines = (f: string) => (texts.get(f) ?? "").split("\n").length;
  if (lines("TESTING.md") > 150) errors.push(`TESTING.md com ${lines("TESTING.md")} linhas (limite 150 — é o arquivo que sempre vai para o contexto)`);
  for (const mod of modules.values()) {
    if (lines(mod.path) > 400) errors.push(`${mod.path} com ${lines(mod.path)} linhas (limite 400)`);
    if (!mod.review) continue;
    const changed = await opts.lastChange?.(mod.path);
    if (changed && changed > mod.review) errors.push(`alterado depois da revisão: ${mod.path} mudou em ${changed}, mas last-review é ${mod.review} — reabra as sources e atualize`);
    const age = Math.floor((today - Date.parse(mod.review)) / 86_400_000);
    const limit = REVIEW_LIMIT[mod.path.split("/")[0]!]!;
    if (age < 0) errors.push(`last-review no futuro: ${mod.path} (${mod.review})`);
    else if (age > limit) (opts.strictDates ? errors : warnings).push(`revisão vencida: ${mod.path} revisado há ${age} dias (limite ${limit})`);
  }

  const summary = `${files.length} arquivos, ${modules.size} módulos (${expected.strategy} strategy + ${expected.playbooks} playbooks), ` +
    `${expected.prompts} prompts, ${expected.rules} inegociáveis`;
  return { errors, warnings, info, summary };
}

/** Data da última alteração segundo o git: hoje se há mudança não commitada, senão a do último commit. */
async function gitLastChange(path: string): Promise<string | null> {
  const git = async (...args: string[]) => {
    const o = await new Deno.Command("git", { args, stdout: "piped", stderr: "null" }).output();
    return o.success ? new TextDecoder().decode(o.stdout).trim() : null;
  };
  if (await git("status", "--porcelain", "--", path)) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return (await git("log", "-1", "--format=%cs", "--", path)) || null;
}

if (import.meta.main) {
  const opts: Options = { strictDates: Deno.args.includes("--strict-dates") };
  const extra: string[] = [];
  if (Deno.args.includes("--git")) {
    // Em clone raso o único commit "altera" todos os arquivos: a data não significa nada.
    const shallow = await new Deno.Command("git", { args: ["rev-parse", "--is-shallow-repository"], stdout: "piped", stderr: "null" }).output()
      .then((o) => o.success ? new TextDecoder().decode(o.stdout).trim() : null, () => null);
    if (shallow === "false") opts.lastChange = gitLastChange;
    else extra.push("alteração × last-review NÃO conferida: sem git ou com clone raso (use fetch-depth: 0).");
  }
  const r = await verify(".", opts);
  r.info.push(...extra);
  for (const i of r.info) console.log(`  (i) ${i}`);
  // No GitHub Actions o aviso vira anotação do run, em vez de linha perdida no log.
  for (const w of r.warnings) console.warn(Deno.args.includes("--github") ? `::warning title=testing-playbook::${w}` : `  aviso: ${w}`);
  if (r.errors.length) {
    console.error(`verify-docs: ${r.errors.length} problema(s)\n`);
    for (const e of r.errors) console.error(`  - ${e}`);
    Deno.exit(1);
  }
  console.log(`verify-docs OK: ${r.summary}; links, frontmatter, referências, contagens e roteamento conferidos.`);
}
