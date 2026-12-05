// Segunda medição: decisões de estratégia. Mede se uma IA decide, para uma lista de testes
// candidatos de uma feature, o que vale, com que classe, em que camada e o que é real ou
// dublê — os pontos em que a norma deveria decidir.
//
//   deno task eval:estrategia --prompt-only [--arm playbook|metodo|baseline]
//   deno task eval:estrategia --score decisoes.json [--out relatorio.md]
//
// Só os dois passos manuais: imprima o prompt, rode-o em qualquer IA (com acesso de
// leitura à cópia da norma, no braço playbook) e pontue o decisoes.json que ela escrever.
// A resposta esperada é julgamento rastreado à norma (lab/estrategia/gabarito.json),
// não execução: o que se mede é conformidade com a norma. Uma execução é uma amostra.

import { copiarNorma, LAB_DIR } from "../lab/lib.ts";
import { type GabaritoEstrategia, parseDecisoes, pontuarDecisoes, relatorioDecisoes } from "./decisoes.ts";
import { type Braco, BRACOS, type FeatureCandidatos, montarPromptEstrategia } from "./prompt.ts";

const argv = new Map<string, string>();
for (let i = 0; i < Deno.args.length; i++) {
  const a = Deno.args[i]!;
  if (!a.startsWith("--")) continue;
  const next = Deno.args[i + 1];
  argv.set(a.slice(2), next === undefined || next.startsWith("--") ? "true" : next);
}

const score = argv.get("score");
if (score) {
  const g: GabaritoEstrategia = JSON.parse(await Deno.readTextFile(`${LAB_DIR}/estrategia/gabarito.json`));
  const r = parseDecisoes(await Deno.readTextFile(score));
  const texto = r
    ? relatorioDecisoes(`Decisões de estratégia — arquivo ${score}`, pontuarDecisoes(g, r))
    : `# Decisões de estratégia — arquivo ${score}\n\n**Sem resultado pontuável:** precisa de "decisoes": [...].`;
  console.log(texto);
  const out = argv.get("out");
  if (out) await Deno.writeTextFile(out, texto + "\n");
  Deno.exit(r ? 0 : 1);
}

if (!argv.has("prompt-only")) {
  console.error("Use --prompt-only [--arm …] para imprimir o prompt, ou --score decisoes.json para pontuar.");
  Deno.exit(2);
}
const braco = (argv.get("arm") ?? "playbook") as Braco;
if (!BRACOS.includes(braco)) {
  console.error(`ERRO: --arm ${braco} não existe. Use: ${BRACOS.join(" | ")}`);
  Deno.exit(2);
}
const f: FeatureCandidatos = JSON.parse(await Deno.readTextFile(`${LAB_DIR}/estrategia/candidatos.json`));
const norma = braco === "playbook" ? await copiarNorma() : "";
console.log(montarPromptEstrategia(braco, await Deno.readTextFile(new URL("../prompts/test-strategy.md", import.meta.url)), norma, f));
if (norma) console.error(`\n(a norma que este prompt cita foi copiada para ${norma} — dê à IA acesso de leitura só a essa pasta)`);
