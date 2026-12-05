// O que cada braço da medição recebe — e, principalmente, o que NÃO pode receber.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { copiarNorma, LAB_DIR } from "../lab/lib.ts";
import { type FeatureCandidatos, montarPrompt, montarPromptEstrategia } from "./prompt.ts";

const MD = await Deno.readTextFile(`${LAB_DIR}/../prompts/suite-review.md`);

async function arquivos(dir: string, base = ""): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(`${dir}/${base}`)) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory) out.push(...await arquivos(dir, rel)); else out.push(rel);
  }
  return out.sort();
}

Deno.test("a cópia da norma entregue ao avaliado não contém gabarito, laboratório nem pontuador", async () => {
  const dir = await copiarNorma();
  const lista = await arquivos(dir);
  assert(lista.includes("TESTING.md") && lista.includes("prompts/suite-review.md") && lista.includes("playbooks/api-testing.md"), "controle positivo: a norma tem de estar lá");
  assertEquals(lista.filter((f) => /gabarito|^lab\/|^eval\/|^docs\/|^scripts\/|\.json$/.test(f)), []);
  for (const f of lista) {
    const texto = await Deno.readTextFile(`${dir}/${f}`);
    assert(!/"mata"|"pistas"/.test(texto), `${f} carrega conteúdo do gabarito`);
  }
  // os links da norma copiada continuam resolvendo dentro da cópia (o agente segue o roteamento)
  const testing = await Deno.readTextFile(`${dir}/TESTING.md`);
  for (const m of testing.matchAll(/\]\(((?:strategy|playbooks|prompts|examples|templates)\/[^)#]+)\)/g)) assert(lista.includes(m[1]!), `roteamento aponta para ${m[1]}, que não foi copiado`);
  await Deno.remove(dir.replace(/\/testing-playbook$/, ""), { recursive: true });
});

Deno.test("braço playbook: aponta para a cópia da norma e não deixa lacuna por preencher", () => {
  const p = montarPrompt("playbook", MD, "/tmp/norma/testing-playbook");
  assert(p.includes("(/tmp/norma/testing-playbook/TESTING.md)"));
  assert(!/<caminho|\[pasta|\[produto/.test(p), "sobrou placeholder");
  assert(p.includes("Não altere os testes."));
  assert(p.includes("ABRA na norma") && p.includes("`integration-testing.md` R1, R4 e P2"), "o braço com a norma tem de mandar abri-la");
  assert(p.includes("revisao.json"));
});

Deno.test("braço metodo: mesmo método, nenhuma referência à norma", () => {
  const p = montarPrompt("metodo", MD, "/tmp/norma/testing-playbook");
  assert(!/playbook|TESTING\.md|test-layers|integration-testing|test-value|módulos da norma|\/tmp\/norma/.test(p), "o braço sem a norma ainda a cita");
  assert(p.includes("prove que conseguem falhar"), "o método tem de continuar inteiro");
  assert(!/<caminho|\[pasta|\[produto/.test(p));
});

Deno.test("braço baseline: não herda nada do prompt de revisão", () => {
  const p = montarPrompt("baseline", MD, "/x");
  assert(!/playbook|controle positivo|REIMPLEMENTA/.test(p));
});

Deno.test("se o prompt publicado mudar e a adaptação não casar, falha em vez de medir outro prompt", () => {
  assertThrows(() => montarPrompt("playbook", MD.replace("Primeiro o relatório.", "Relatório antes."), "/x"), Error, "prompts/suite-review.md mudou");
  assertThrows(() => montarPrompt("metodo", MD.replace("usando o testing-playbook", "com o testing-playbook"), "/x"), Error, "prompts/suite-review.md mudou");
});

// --- segunda medição: decisões de estratégia

const MD2 = await Deno.readTextFile(`${LAB_DIR}/../prompts/test-strategy.md`);
const F: FeatureCandidatos = JSON.parse(await Deno.readTextFile(`${LAB_DIR}/estrategia/candidatos.json`));

Deno.test("estratégia: os três braços recebem os mesmos candidatos e o mesmo formato, e nenhum recebe o gabarito", () => {
  for (const braco of ["playbook", "metodo", "baseline"] as const) {
    const p = montarPromptEstrategia(braco, MD2, "/tmp/norma/testing-playbook", F);
    for (const c of F.candidatos) assert(p.includes(`${c.id}. ${c.texto}`), `${braco}: falta ${c.id}`);
    assert(p.includes("decisoes.json") && p.includes(F.feature));
    assert(!/<caminho|\[nome\]|\[linguagens|\[descrever|Saída obrigatória/.test(p), `${braco}: sobrou placeholder ou a saída do prompt original`);
    assert(!/"classes"|"regras"|Isca:/.test(p), `${braco}: o prompt carrega conteúdo do gabarito`);
  }
});

Deno.test("estratégia: só o braço playbook cita a norma", () => {
  const com = montarPromptEstrategia("playbook", MD2, "/tmp/norma/testing-playbook", F);
  assert(com.includes("(/tmp/norma/testing-playbook/TESTING.md)") && com.includes("ABRA na norma"));
  for (const braco of ["metodo", "baseline"] as const) {
    const p = montarPromptEstrategia(braco, MD2, "/tmp/norma/testing-playbook", F);
    assert(!/playbook|TESTING\.md|test-layers|test-value|quality-gates|\/tmp\/norma/.test(p), `${braco} ainda cita a norma`);
  }
  assert(montarPromptEstrategia("metodo", MD2, "/x", F).includes("BUG NOMEADO"), "o método tem de continuar inteiro");
  assert(!montarPromptEstrategia("baseline", MD2, "/x", F).includes("BUG NOMEADO"));
});

Deno.test("estratégia: prompt publicado que muda sem a adaptação casar faz a medição falhar", () => {
  assertThrows(() => montarPromptEstrategia("playbook", MD2.replace("Saída obrigatória:", "Saída:"), "/x", F), Error, "mudou");
  assertThrows(() => montarPromptEstrategia("metodo", MD2.replace("Regras (do playbook):", "Regras da casa:"), "/x", F), Error, "mudou");
});
