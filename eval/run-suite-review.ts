// Mede se uma IA, usando o prompt de revisão de suíte, separa os testes bons dos
// defeituosos da cobaia (lab/cobaia) e aponta os riscos sem teste.
//
//   deno task eval                       # braço "playbook": prompt de revisão + a norma
//   deno task eval --arm metodo          # o mesmo prompt, SEM acesso à norma
//   deno task eval --arm baseline        # pedido de uma linha (--baseline é atalho)
//   deno task eval --prompt-only         # imprime o prompt do braço, para rodar à mão
//   deno task eval --score revisao.json  # só pontua uma revisão já feita (sem chamar IA)
//   opções: --model sonnet  --keep  --out relatorio.md
//
// playbook × baseline mistura dois efeitos (prompt detalhado + norma). O que mede a
// norma é playbook × metodo. Rode os três, mais de uma vez.
//
// NÃO roda no CI: chama o CLI `claude`, custa tokens e varia a cada execução.
// A pontuação é determinística e testada (eval/score.ts). Uma execução é uma amostra.
//
// Isolamento: a cobaia é copiada SEM o gabarito, e o braço "playbook" recebe uma cópia
// só da norma (lab/lib.ts copiarNorma) — nunca a raiz do repositório, que contém
// lab/gabarito.json. O prompt é o próprio bloco de prompts/suite-review.md.
// O que o script NÃO isola: instruções globais do seu ambiente (ex.: ~/.claude/CLAUDE.md
// citando o playbook) chegam aos três braços. Para um baseline limpo, rode num ambiente
// sem elas.

import { copiarCobaia, copiarNorma, gabarito } from "../lab/lib.ts";
import { type Braco, BRACOS, montarPrompt } from "./prompt.ts";
import { parseRevisao, pontuar, relatorio } from "./score.ts";

const argv = new Map<string, string>();
for (let i = 0; i < Deno.args.length; i++) {
  const a = Deno.args[i]!;
  if (!a.startsWith("--")) continue;
  const next = Deno.args[i + 1];
  argv.set(a.slice(2), next === undefined || next.startsWith("--") ? "true" : next);
}
const g = await gabarito();

async function finish(titulo: string, raw: string | null): Promise<never> {
  const rev = raw === null ? null : parseRevisao(raw);
  const texto = rev
    ? relatorio(titulo, pontuar(g, rev))
    : `# ${titulo}\n\n**Sem resultado pontuável:** não há revisao.json legível (precisa de "veredictos": [...]).`;
  console.log(texto);
  const out = argv.get("out");
  if (out) await Deno.writeTextFile(out, texto + "\n");
  Deno.exit(rev ? 0 : 1);
}

const scoreOnly = argv.get("score");
if (scoreOnly) await finish(`Revisão de suíte — arquivo ${scoreOnly}`, await Deno.readTextFile(scoreOnly));

const braco = (argv.has("baseline") ? "baseline" : argv.get("arm") ?? "playbook") as Braco;
if (!BRACOS.includes(braco)) {
  console.error(`ERRO: --arm ${braco} não existe. Use: ${BRACOS.join(" | ")}`);
  Deno.exit(2);
}
const model = argv.get("model") ?? "sonnet";

const playbookMd = new URL("../prompts/suite-review.md", import.meta.url);
const norma = braco === "playbook" ? await copiarNorma() : "";
const prompt = montarPrompt(braco, await Deno.readTextFile(playbookMd), norma);
const limpar = async (...dirs: string[]) => { for (const d of dirs) if (d) await Deno.remove(d, { recursive: true }); };
const normaTmp = norma.replace(/\/testing-playbook$/, "");

// Sem o CLI: imprime o prompt para colar em qualquer IA, dentro de uma cópia de lab/cobaia.
if (argv.has("prompt-only")) {
  console.log(prompt);
  if (norma) console.error(`\n(a norma que este prompt cita foi copiada para ${norma} — dê à IA acesso de leitura só a essa pasta e à cópia da cobaia)`);
  Deno.exit(0);
}

const dir = await copiarCobaia();
const bin = Deno.env.get("CLAUDE_BIN") ?? "claude";
const args = [
  "-p", prompt,
  "--output-format", "json",
  "--permission-mode", "acceptEdits",
  "--allowedTools", "Read Write Edit Glob Grep Bash(deno test:*)",
  "--model", model,
  "--append-system-prompt", "Sessão não-interativa: não faça perguntas. Conclua e escreva revisao.json com a ferramenta Write.",
];
if (norma) args.push("--add-dir", norma);

console.error(`Revisão de suíte — modelo ${model} — braço ${braco} — cobaia em ${dir}`);
const started = Date.now();
let code: number;
try {
  code = (await new Deno.Command(bin, { args, cwd: dir, stdout: "piped", stderr: "piped" }).output()).code;
} catch (e) {
  if (!(e instanceof Deno.errors.NotFound)) throw e;
  console.error(`ERRO: CLI "${bin}" não encontrado. Defina CLAUDE_BIN, ou rode o prompt à mão numa cópia de lab/cobaia e pontue com --score.`);
  await limpar(dir, normaTmp);
  Deno.exit(127);
}

let raw: string | null = null;
try { raw = await Deno.readTextFile(`${dir}/revisao.json`); } catch { /* o agente não escreveu o arquivo */ }
if (!argv.has("keep")) await limpar(dir, normaTmp);
await finish(
  `Revisão de suíte — ${new Date().toISOString().slice(0, 16)} — modelo ${model} — braço ${braco} — ${Math.round((Date.now() - started) / 1000)}s — exit ${code}`,
  raw,
);
