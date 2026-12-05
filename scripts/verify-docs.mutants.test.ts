// "Garantia anunciada tem teste que falha" — provado, não prometido.
// Cada `errors.push` de um verificador (verify-docs.ts, verify-status.ts) é neutralizado
// numa cópia do repo e a suíte dele roda contra a cópia: se ficar verde, existe uma
// garantia que ninguém consegue ver falhar. Verificação nova sem mutação quebra aqui.

import { assert, assertEquals } from "jsr:@std/assert@1.0.13";

const REPO = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const SKIP = new Set([".git", "node_modules", "docs", "cov"]);
const PUSH = /errors\.push\(|divida\.push\(|\(opts\.strictDates \? errors : warnings\)\.push\(/; // sem /g: .test() com /g guarda estado e pula linhas

async function copyDir(from: string, to: string): Promise<void> {
  await Deno.mkdir(to, { recursive: true });
  for await (const e of Deno.readDir(from)) {
    if (SKIP.has(e.name)) continue;
    if (e.isDirectory) await copyDir(`${from}/${e.name}`, `${to}/${e.name}`);
    else if (e.isFile) await Deno.copyFile(`${from}/${e.name}`, `${to}/${e.name}`);
  }
}

/** Roda a suíte do verificador na cópia; true = passou inteira. */
async function suitePassa(root: string, suite: string): Promise<boolean> {
  const out = await new Deno.Command(Deno.execPath(), {
    args: ["test", "--no-check", "--allow-read", "--allow-write", "--allow-run", suite],
    cwd: root, env: { NO_COLOR: "1" }, stdout: "null", stderr: "null",
  }).output();
  return out.success;
}

const VERIFICADORES = [
  { alvo: "scripts/verify-docs.ts", suite: "scripts/verify-docs.test.ts", minimo: 20 },
  { alvo: "scripts/verify-status.ts", suite: "scripts/verify-status.test.ts", minimo: 25 },
];

for (const v of VERIFICADORES) Deno.test(`toda checagem de ${v.alvo} morre quando é neutralizada`, async () => {
  const tmp = await Deno.makeTempDir({ prefix: "tp-mutants-" });
  const root = `${tmp}/testing-playbook`;
  await copyDir(REPO, root);
  const alvo = `${root}/${v.alvo}`;
  const original = await Deno.readTextFile(alvo);
  const linhas = original.split("\n");
  // até o CLI: dali para baixo não há garantia, só impressão do resultado
  const fim = linhas.findIndex((l) => l.startsWith("if (import.meta.main)"));
  const checagens = linhas.slice(0, fim).flatMap((l, i) => PUSH.test(l) ? [i] : []);

  assert(checagens.length >= v.minimo, `só achei ${checagens.length} checagens — o padrão de errors.push mudou?`);
  assert(await suitePassa(root, v.suite), "controle positivo: sem mutação a suíte tem de passar na cópia");

  const sobreviventes: string[] = [];
  for (const i of checagens) {
    const mutado = [...linhas];
    mutado[i] = linhas[i]!.replaceAll(new RegExp(PUSH, "g"), "void (");
    await Deno.writeTextFile(alvo, mutado.join("\n"));
    if (await suitePassa(root, v.suite)) sobreviventes.push(`L${i + 1}: ${linhas[i]!.trim().slice(0, 100)}`);
  }
  await Deno.remove(tmp, { recursive: true });
  assertEquals(sobreviventes, [], `checagem sem mutação que a derrube em ${v.suite}`);
});
