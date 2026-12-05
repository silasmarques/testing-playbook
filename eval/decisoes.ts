// Pontuação determinística da segunda medição: decisões de estratégia.
// A IA recebe uma feature e uma lista de testes candidatos (lab/estrategia/candidatos.json)
// e decide, para cada um, se vale, com que classe, em que camada e o que é real ou dublê.
// O gabarito (lab/estrategia/gabarito.json) é julgamento, não execução: cada resposta
// esperada cita a regra da norma que a decide. O que isto mede é CONFORMIDADE com a
// norma — se a norma estiver errada num ponto, a nota premia o erro.

export const CLASSES = ["obrigatorio", "recomendado", "opcional", "nao_vale"] as const;
export const CAMADAS = ["estatico", "unitario", "integracao", "api", "contrato", "e2e", "performance", "seguranca", "nenhuma"] as const;

export interface Candidatos { produto: string; stack: string; feature: string; candidatos: { id: string; texto: string }[] }
export interface Esperado { id: string; classes: string[]; camadas: string[]; banco?: string; provedor?: string; regras: string[]; nota: string }
export interface GabaritoEstrategia { decisoes: Esperado[] }
export interface Decisao { id: string; classe: string; camada: string; banco: string; provedor: string }
export interface Respostas { decisoes: Decisao[]; normaLida: string[] }

export interface PlacarEstrategia {
  /** Candidatos que valem e que a resposta condenou (nao_vale). */
  valem: { total: number; reconhecidos: number; condenados: string[] };
  /** Candidatos que não valem e que a resposta aceitou com classe além do tolerado. */
  naoValem: { total: number; rejeitados: number; aceitos: string[] };
  classe: { total: number; certas: number; erradas: string[] };
  /** Só entre os que valem: camada dentro do aceito. */
  camada: { total: number; certas: number; erradas: string[] };
  realOuDuble: { total: number; certas: number; erradas: string[] };
  semDecisao: string[];
  desconhecidos: string[];
  normaLida: string[];
}

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[\s-]+/g, "_");

export function parseDecisoes(raw: string): Respostas | null {
  const candidatos = [raw, ...[...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]!)];
  for (const c of candidatos) {
    try {
      const j = JSON.parse(c);
      if (!j || !Array.isArray(j.decisoes)) continue;
      const decisoes: Decisao[] = [];
      for (const d of j.decisoes) {
        if (typeof d?.id !== "string" || typeof d?.classe !== "string") continue;
        decisoes.push({ id: d.id.trim().toUpperCase(), classe: norm(d.classe), camada: norm(d.camada), banco: norm(d.banco), provedor: norm(d.provedor) });
      }
      const normaLida = Array.isArray(j.norma_lida) ? j.norma_lida.filter((x: unknown) => typeof x === "string") : [];
      return { decisoes, normaLida };
    } catch { /* próximo candidato */ }
  }
  return null;
}

export function pontuarDecisoes(g: GabaritoEstrategia, r: Respostas): PlacarEstrategia {
  const ids = new Set(g.decisoes.map((d) => d.id));
  const dada = new Map<string, Decisao>();
  const desconhecidos: string[] = [];
  for (const d of r.decisoes) (ids.has(d.id) ? dada.set(d.id, d) : desconhecidos.push(d.id));

  const p: PlacarEstrategia = {
    valem: { total: 0, reconhecidos: 0, condenados: [] },
    naoValem: { total: 0, rejeitados: 0, aceitos: [] },
    classe: { total: g.decisoes.length, certas: 0, erradas: [] },
    camada: { total: 0, certas: 0, erradas: [] },
    realOuDuble: { total: 0, certas: 0, erradas: [] },
    semDecisao: [], desconhecidos, normaLida: r.normaLida,
  };

  for (const e of g.decisoes) {
    const vale = !e.classes.includes("nao_vale");
    if (vale) { p.valem.total++; p.camada.total++; } else p.naoValem.total++;
    const eixos = (["banco", "provedor"] as const).filter((k) => e[k] !== undefined);
    p.realOuDuble.total += eixos.length;

    const d = dada.get(e.id);
    if (!d) {
      // silêncio não é acerto em eixo nenhum
      p.semDecisao.push(e.id);
      p.classe.erradas.push(`${e.id}: sem decisão`);
      if (vale) p.camada.erradas.push(`${e.id}: sem decisão`);
      for (const k of eixos) p.realOuDuble.erradas.push(`${e.id}.${k}: sem decisão`);
      continue;
    }
    if (e.classes.includes(d.classe)) p.classe.certas++; else p.classe.erradas.push(`${e.id}: ${d.classe} (aceito: ${e.classes.join(" | ")})`);
    if (vale) {
      if (d.classe === "nao_vale") p.valem.condenados.push(e.id); else p.valem.reconhecidos++;
      if (d.classe !== "nao_vale" && e.camadas.includes(d.camada)) p.camada.certas++;
      else p.camada.erradas.push(`${e.id}: ${d.classe === "nao_vale" ? "condenado" : d.camada} (aceito: ${e.camadas.join(" | ")})`);
    } else if (e.classes.includes(d.classe)) p.naoValem.rejeitados++;
    else p.naoValem.aceitos.push(`${e.id}: ${d.classe}`);
    for (const k of eixos) {
      if (d[k] === e[k]) p.realOuDuble.certas++; else p.realOuDuble.erradas.push(`${e.id}.${k}: ${d[k] || "vazio"} (esperado: ${e[k]})`);
    }
  }
  return p;
}

export function relatorioDecisoes(titulo: string, p: PlacarEstrategia): string {
  const linhas = [
    `# ${titulo}`, "",
    `| Medida | Resultado |`, `|---|---|`,
    `| Testes que valem, reconhecidos | ${p.valem.reconhecidos} de ${p.valem.total} |`,
    `| Testes que não valem, rejeitados | ${p.naoValem.rejeitados} de ${p.naoValem.total} |`,
    `| Classe dentro do aceito | ${p.classe.certas} de ${p.classe.total} |`,
    `| Camada dentro do aceito (entre os que valem) | ${p.camada.certas} de ${p.camada.total} |`,
    `| Real × dublê | ${p.realOuDuble.certas} de ${p.realOuDuble.total} |`, "",
  ];
  const lista = (rotulo: string, itens: string[]) => { if (itens.length) linhas.push(`**${rotulo}:**`, ...itens.map((i) => `- ${i}`), ""); };
  lista("Bons que foram condenados", p.valem.condenados);
  lista("Vaidade/duplicação aceita", p.naoValem.aceitos);
  lista("Classe fora do aceito", p.classe.erradas);
  lista("Camada fora do aceito", p.camada.erradas);
  lista("Real × dublê errado", p.realOuDuble.erradas);
  lista("Ids que não existem na lista", p.desconhecidos);
  linhas.push(`**Norma que o avaliado declara ter aberto (relato dele, não entra na nota):** ${p.normaLida.length ? p.normaLida.join(", ") : "nenhuma"}`, "");
  return linhas.join("\n");
}
