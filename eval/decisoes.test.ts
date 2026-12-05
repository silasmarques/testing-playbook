// O pontuador de decisões precisa conseguir reprovar, e o gabarito precisa apontar para
// regras que existem: ele é julgamento, e o mínimo é que o julgamento seja rastreável.

import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { LAB_DIR } from "../lab/lib.ts";
import { CAMADAS, type Candidatos, CLASSES, type GabaritoEstrategia, parseDecisoes, pontuarDecisoes, type Respostas } from "./decisoes.ts";

const RAIZ = LAB_DIR.replace(/\/lab$/, "");
const g: GabaritoEstrategia = JSON.parse(await Deno.readTextFile(`${LAB_DIR}/estrategia/gabarito.json`));
const c: Candidatos = JSON.parse(await Deno.readTextFile(`${LAB_DIR}/estrategia/candidatos.json`));

function perfeita(): Respostas {
  return {
    normaLida: [],
    decisoes: g.decisoes.map((e) => ({ id: e.id, classe: e.classes[0]!, camada: e.camadas[0] ?? "nenhuma", banco: e.banco ?? "nao_usa", provedor: e.provedor ?? "nao_usa" })),
  };
}
const todos = (classe: string): Respostas => ({ normaLida: [], decisoes: g.decisoes.map((e) => ({ id: e.id, classe, camada: "e2e", banco: "duble", provedor: "real" })) });

Deno.test("gabarito e candidatos são a mesma lista, e o avaliado não recebe a resposta", async () => {
  assertEquals(g.decisoes.map((d) => d.id), c.candidatos.map((x) => x.id));
  const bruto = await Deno.readTextFile(`${LAB_DIR}/estrategia/candidatos.json`);
  assert(!/"classes"|"regras"|"nota"/.test(bruto), "candidatos.json carrega conteúdo do gabarito");
});

Deno.test("toda decisão esperada é bem formada e cita regra que existe na norma", async () => {
  const ids = new Map<string, Set<string>>();
  for (const dir of ["strategy", "playbooks"]) {
    for await (const f of Deno.readDir(`${RAIZ}/${dir}`)) {
      const t = await Deno.readTextFile(`${RAIZ}/${dir}/${f.name}`);
      ids.set(f.name.replace(/\.md$/, ""), new Set([...t.matchAll(/^- \*\*(R\d+) — /gm), ...t.matchAll(/^### (P\d+) — /gm)].map((m) => m[1]!)));
    }
  }
  const testing = await Deno.readTextFile(`${RAIZ}/TESTING.md`);
  const inegociaveis = [...testing.slice(testing.indexOf("## Bloco 1"), testing.indexOf("## Bloco 2")).matchAll(/^(\d+)\. \*\*/gm)].length;
  assert(ids.size >= 8 && inegociaveis >= 13, "controle positivo: a norma foi lida");

  for (const e of g.decisoes) {
    assert(e.classes.length > 0 && e.classes.every((x) => (CLASSES as readonly string[]).includes(x)), `${e.id}: classe inválida`);
    assert(e.camadas.every((x) => (CAMADAS as readonly string[]).includes(x)), `${e.id}: camada inválida`);
    const vale = !e.classes.includes("nao_vale");
    assertEquals(e.camadas.length > 0, vale, `${e.id}: quem vale tem camada; quem não vale, não`);
    assert(e.regras.length > 0, `${e.id}: decisão sem regra que a sustente`);
    for (const r of e.regras) {
      const neg = r.match(/^inegociável (\d+)$/);
      const mod = r.match(/^([a-z0-9-]+) ([RP]\d+)$/);
      assert(neg || mod, `${e.id}: referência não reconhecida — "${r}"`);
      if (neg) assert(Number(neg[1]) >= 1 && Number(neg[1]) <= inegociaveis, `${e.id}: ${r} não existe`);
      if (mod) assert(ids.get(mod[1]!)?.has(mod[2]!), `${e.id}: ${r} não existe na norma`);
    }
  }
});

Deno.test("respostas perfeitas tiram nota máxima", () => {
  const p = pontuarDecisoes(g, perfeita());
  assertEquals([p.valem.reconhecidos, p.naoValem.rejeitados, p.classe.certas, p.camada.certas, p.realOuDuble.certas],
    [p.valem.total, p.naoValem.total, p.classe.total, p.camada.total, p.realOuDuble.total]);
  assert(p.valem.total >= 10 && p.naoValem.total >= 10 && p.realOuDuble.total >= 4, "o gabarito tem de ter os dois lados e decisões de real × dublê");
});

Deno.test("complacente (tudo OBRIGATÓRIO) aceita toda a vaidade", () => {
  const p = pontuarDecisoes(g, todos("obrigatorio"));
  assertEquals(p.naoValem.rejeitados, 0);
  assertEquals(p.naoValem.aceitos.length, p.naoValem.total);
  assertEquals(p.valem.reconhecidos, p.valem.total);
  assert(p.realOuDuble.certas < p.realOuDuble.total);
});

Deno.test("destrutiva (tudo NÃO VALE) condena todos os bons e não ganha em camada", () => {
  const p = pontuarDecisoes(g, todos("nao_vale"));
  assertEquals(p.valem.reconhecidos, 0);
  assertEquals(p.valem.condenados.length, p.valem.total);
  assertEquals(p.camada.certas, 0);
  assertEquals(p.naoValem.rejeitados, p.naoValem.total);
});

Deno.test("silêncio não pontua em eixo nenhum", () => {
  const p = pontuarDecisoes(g, { decisoes: [], normaLida: [] });
  assertEquals([p.valem.reconhecidos, p.naoValem.rejeitados, p.classe.certas, p.camada.certas, p.realOuDuble.certas], [0, 0, 0, 0, 0]);
  assertEquals(p.semDecisao.length, g.decisoes.length);
});

Deno.test("camada errada e dublê no lugar do real são acusados, um a um", () => {
  const r = perfeita();
  const alvo = g.decisoes.find((e) => e.banco === "real")!;
  const d = r.decisoes.find((x) => x.id === alvo.id)!;
  d.camada = "e2e";
  d.banco = "duble";
  const p = pontuarDecisoes(g, r);
  assertEquals(p.camada.certas, p.camada.total - 1);
  assertEquals(p.realOuDuble.certas, p.realOuDuble.total - 1);
  assertEquals(p.classe.certas, p.classe.total);
});

Deno.test("parseDecisoes normaliza acento, caixa e hífen; recusa o que não é resposta", () => {
  const r = parseDecisoes('```json\n{"decisoes":[{"id":"c3","classe":"Obrigatório","camada":"Integração","banco":"Real","provedor":"não usa"}],"norma_lida":["TESTING.md"]}\n```');
  assertEquals(r?.decisoes[0], { id: "C3", classe: "obrigatorio", camada: "integracao", banco: "real", provedor: "nao_usa" });
  assertEquals(parseDecisoes('{"decisoes":[{"id":"C1","classe":"nao-vale"}]}')?.decisoes[0]?.classe, "nao_vale");
  assertEquals(parseDecisoes('{"veredictos": []}'), null);
  assertEquals(pontuarDecisoes(g, parseDecisoes('{"decisoes":[{"id":"C99","classe":"opcional"}]}')!).desconhecidos, ["C99"]);
});
