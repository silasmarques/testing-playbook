// O TESTING-STATUS.md de um projeto está coerente com o que ele mesmo declara?
// Roda NO PROJETO que adota o playbook, não neste repositório:
//
//   deno run --allow-read --allow-run=git <caminho-do-clone>/testing-playbook/scripts/verify-status.ts --git
//   opções: [arquivo]   padrão: ./TESTING-STATUS.md
//           --git       confere se o arquivo de teste mudou depois de "Visto falhar em"
//           --strict    dívida (lacuna, prova que falta ou envelheceu, prazo vencido) vira erro
//           --github    avisos no formato de anotação do GitHub Actions
//
// Duas categorias, de propósito:
//   ERRO   = o registro está errado ou incompleto (arquivo de teste que não existe, data
//            inválida, risco aceito sem dono, exemplo do template não substituído).
//   DÍVIDA = o registro está certo e mostra algo por fazer (lacuna, teste nunca visto
//            falhar, revisão vencida). É aviso; com --strict, erro. Dívida que vira erro
//            só pela passagem do tempo quebra o CI por motivo alheio ao diff — por isso
//            o padrão é avisar.
//
// O que isto NÃO prova: que o teste citado protege o risco, nem que ele foi mesmo visto
// falhar na data escrita. Prova que o registro é consistente e que aponta para arquivos
// que existem. Verificação nova entra com a mutação em verify-status.test.ts — e cada
// `errors.push` fica numa linha só (verify-docs.mutants.test.ts cobra).

export interface StatusOptions {
  /** AAAA-MM-DD; padrão: hoje. */
  today?: string;
  strict?: boolean;
  /** O caminho citado em "Teste que prova" existe? Sem isto, a existência não é conferida. */
  exists?: (path: string) => boolean | Promise<boolean>;
  /** Data (AAAA-MM-DD) da última alteração do arquivo. Sem isto, o envelhecimento não é conferido. */
  lastChange?: (path: string) => Promise<string | null>;
}
export interface StatusResult { errors: string[]; warnings: string[]; summary: string }

type Row = Record<string, string>;
interface Table { cols: string[]; rows: Row[] }

const NIVEIS = /^(alt[oa]|m[eé]di[oa]|baix[oa])$/i;
const VEREDICTOS = /^(manter|consertar|mover|apagar)$/i;
const DIAS_ENTRE_REVISOES = 92; // "a cada trimestre" (README, Etapa 8)

const limpa = (c: string) => c.replace(/[`*]/g, "").trim();
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Data local (não UTC): é a que a pessoa escreve no registro e a que o git mostra em %cs. */
export function dataLocal(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** AAAA-MM-DD que existe no calendário. */
export function dataValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Corpo de cada seção `## Título`, pela chave normalizada (sem acento, minúscula). */
export function secoes(md: string): Map<string, string> {
  const out = new Map<string, string>();
  const partes = md.split(/^## +(.+)$/m);
  for (let i = 1; i < partes.length; i += 2) out.set(norm(partes[i]!.trim()), partes[i + 1] ?? "");
  return out;
}

/** Primeira tabela do trecho. Linha inteiramente vazia (fora a coluna "#") é descartada. */
export function tabela(trecho: string): Table | null {
  const linhas = trecho.split("\n").filter((l) => l.trim().startsWith("|"));
  if (linhas.length < 2) return null;
  const celulas = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const cols = celulas(linhas[0]!).map((c) => norm(limpa(c)));
  const rows = linhas.slice(2).map((l) => {
    const cs = celulas(l);
    return Object.fromEntries(cols.map((c, i) => [c, cs[i] ?? ""]));
  }).filter((r) => cols.some((c) => c !== "#" && limpa(r[c]!) !== ""));
  return { cols, rows };
}

/** Caminhos de arquivo citados entre crases: `tests/api/x.test.ts`, `x_test.go:42`. */
export function caminhos(celula: string): string[] {
  return [...celula.matchAll(/`([^`\s]+\.[A-Za-z0-9]+)(?::\d+)?`/g)].map((m) => m[1]!);
}

export async function checkStatus(md: string, opts: StatusOptions = {}): Promise<StatusResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const divida = opts.strict ? errors : warnings;
  const hoje = opts.today ?? dataLocal();
  const secs = secoes(md);

  /** Tabela da seção com as colunas exigidas; null se a seção não existe (seção opcional removida). */
  const tabelaDe = (titulo: string, exigidas: string[]): Table | null => {
    const corpo = secs.get(norm(titulo));
    if (corpo === undefined) return null;
    const t = tabela(corpo);
    const faltam = exigidas.map(norm).filter((c) => !t?.cols.includes(c));
    if (faltam.length) { errors.push(`"${titulo}": tabela sem a coluna ${faltam.map((c) => `"${c}"`).join(", ")} — o cabeçalho do template foi alterado?`); return null; }
    return t;
  };
  /** Data preenchida e válida; acusa a inválida e a futura. Vazia devolve "". */
  const data = (r: Row, col: string, onde: string): string => {
    const v = limpa(r[norm(col)] ?? "");
    if (v === "") return "";
    if (!dataValida(v)) { errors.push(`${onde}: "${col}" não é uma data AAAA-MM-DD válida ("${v}")`); return ""; }
    return v;
  };

  // --- restos do template -------------------------------------------------------
  if (md.split("\n").some((l) => l.trim().startsWith("|") && l.includes("AAAA-MM-DD"))) errors.push(`linha de exemplo do template não substituída: ainda há "AAAA-MM-DD" numa tabela`);
  if (/<nome do projeto>/.test(md)) errors.push(`título ainda é o do template: troque "<nome do projeto>"`);
  const brancos = md.split("\n").filter((l) => l.includes("________") && !l.trim().startsWith("- [ ]"));
  if (brancos.length) divida.push(`${brancos.length} campo(s) do cabeçalho ou da revisão ainda com "________"`);

  // --- mapa de riscos -----------------------------------------------------------
  const COLS_MAPA = ["Risco (o bug concreto)", "Impacto", "Probabilidade", "Teste que prova", "Camada", "Visto falhar em"];
  if (!secs.has(norm("Mapa de riscos"))) errors.push(`falta a seção "## Mapa de riscos" — é a entrada de toda estratégia e de toda revisão`);
  const mapa = tabelaDe("Mapa de riscos", COLS_MAPA);
  const aceitos = tabelaDe("Riscos aceitos", ["Risco", "Por que não é testado", "Quem aceitou", "Aceito em", "Revisar em"]);
  let provados = 0, nuncaProvados = 0, lacunas = 0, marcadosAceitos = 0;

  if (mapa && mapa.rows.length === 0) errors.push(`mapa de riscos vazio: nenhuma linha preenchida`);
  for (const [i, r] of (mapa?.rows ?? []).entries()) {
    const risco = limpa(r[norm(COLS_MAPA[0]!)]!);
    const onde = `mapa, linha ${limpa(r["#"] ?? "") || i + 1}${risco ? ` (${risco.slice(0, 50)})` : ""}`;
    const impacto = limpa(r["impacto"]!);
    const teste = r[norm("Teste que prova")]!;
    if (risco === "") errors.push(`${onde}: linha sem o risco — nomeie o bug concreto`);
    if (!NIVEIS.test(impacto)) errors.push(`${onde}: impacto "${impacto}" — use Alto, Médio ou Baixo`);
    if (!NIVEIS.test(limpa(r["probabilidade"]!))) errors.push(`${onde}: probabilidade "${limpa(r["probabilidade"]!)}" — use Alta, Média ou Baixa`);
    const visto = data(r, "Visto falhar em", onde);
    if (visto > hoje) errors.push(`${onde}: "Visto falhar em" está no futuro (${visto})`);

    if (/aceito/i.test(teste)) {
      marcadosAceitos++;
      continue;
    }
    if (limpa(teste) === "" || /nenhum|lacuna/i.test(teste)) {
      lacunas++;
      if (/^alt/i.test(impacto)) divida.push(`${onde}: risco de impacto alto sem teste — ganha teste ou vai para "Riscos aceitos"`);
      continue;
    }
    const arquivos = caminhos(teste);
    if (arquivos.length === 0) errors.push(`${onde}: "Teste que prova" não nomeia um arquivo entre crases — "tem cobertura" não vale`);
    for (const a of arquivos) {
      if (opts.exists && !(await opts.exists(a))) errors.push(`${onde}: o arquivo de teste \`${a}\` não existe`);
      const mudou = visto && opts.lastChange ? await opts.lastChange(a) : null;
      if (mudou && mudou > visto) divida.push(`${onde}: \`${a}\` mudou em ${mudou}, depois de visto falhar em ${visto} — prove de novo`);
    }
    if (limpa(r["camada"]!) === "") errors.push(`${onde}: teste sem camada`);
    if (visto) provados++;
    else { nuncaProvados++; divida.push(`${onde}: teste nunca visto falhar — "Visto falhar em" está em branco`); }
  }
  if (marcadosAceitos > 0 && (aceitos?.rows.length ?? 0) === 0) errors.push(`o mapa marca ${marcadosAceitos} risco(s) como aceito(s), mas "Riscos aceitos" está vazia`);

  // --- riscos aceitos -----------------------------------------------------------
  for (const [i, r] of (aceitos?.rows ?? []).entries()) {
    const onde = `riscos aceitos, linha ${i + 1}`;
    if (limpa(r[norm("Quem aceitou")]!) === "") errors.push(`${onde}: sem "Quem aceitou" — sem dono não é risco aceito, é lacuna`);
    if (data(r, "Aceito em", onde) === "") errors.push(`${onde}: sem data válida em "Aceito em"`);
    const revisar = data(r, "Revisar em", onde);
    if (revisar === "") errors.push(`${onde}: sem data válida em "Revisar em"`);
    else if (revisar < hoje) divida.push(`${onde}: revisão do risco aceito venceu em ${revisar}`);
  }

  // --- última revisão de suíte --------------------------------------------------
  const revisoes = tabelaDe("Última revisão de suíte", ["Data", "Escopo", "Veredictos"]);
  const datas = (revisoes?.rows ?? []).map((r, i) => data(r, "Data", `última revisão, linha ${i + 1}`)).filter(Boolean).sort();
  const ultima = datas.at(-1);
  if (ultima && ultima > hoje) errors.push(`última revisão: a data ${ultima} está no futuro`);
  if (ultima && diasEntre(ultima, hoje) > DIAS_ENTRE_REVISOES) divida.push(`última revisão de suíte foi em ${ultima}, há mais de ${DIAS_ENTRE_REVISOES} dias`);

  // --- pendências da revisão ----------------------------------------------------
  const pend = tabelaDe("Pendências da revisão", ["Teste / grupo", "Veredicto", "Decisão", "Prazo"]);
  for (const [i, r] of (pend?.rows ?? []).entries()) {
    const onde = `pendências, linha ${limpa(r["#"] ?? "") || i + 1}`;
    if (!VEREDICTOS.test(limpa(r["veredicto"]!))) errors.push(`${onde}: veredicto "${limpa(r["veredicto"]!)}" — use manter, consertar, mover ou apagar`);
    const prazo = data(r, "Prazo", onde);
    if (prazo && prazo < hoje) divida.push(`${onde}: prazo vencido em ${prazo}`);
  }

  // --- testes instáveis ---------------------------------------------------------
  const inst = tabelaDe("Testes instáveis", ["Teste", "Decisão", "Desde"]);
  for (const [i, r] of (inst?.rows ?? []).entries()) {
    const onde = `testes instáveis, linha ${i + 1}`;
    if (limpa(r["decisao"]!) === "") errors.push(`${onde}: sem decisão — teste instável é consertado na causa ou apagado`);
    if (data(r, "Desde", onde) === "") errors.push(`${onde}: sem data válida em "Desde"`);
  }

  // --- performance --------------------------------------------------------------
  const perf = tabelaDe("Performance", ["Endpoint / fluxo", "SLO (de onde veio)", "Threshold no teste"]);
  for (const [i, r] of (perf?.rows ?? []).entries()) {
    const onde = `performance, linha ${i + 1}`;
    if (limpa(r[norm("SLO (de onde veio)")]!) === "") errors.push(`${onde}: sem SLO — sem SLO não entra aqui`);
    if (limpa(r[norm("Threshold no teste")]!) === "") errors.push(`${onde}: sem threshold — sem threshold não é teste`);
  }

  const total = mapa?.rows.length ?? 0;
  const summary = `${total} risco(s): ${provados} com teste visto falhar · ${nuncaProvados} com teste nunca visto falhar · ${lacunas} lacuna(s) · ${marcadosAceitos} aceito(s)` +
    (ultima ? ` · última revisão ${ultima}` : " · nenhuma revisão registrada");
  return { errors, warnings, summary };
}

if (import.meta.main) {
  const flags = new Set(Deno.args.filter((a) => a.startsWith("--")));
  const arquivo = Deno.args.find((a) => !a.startsWith("--")) ?? "TESTING-STATUS.md";
  const dir = arquivo.includes("/") ? arquivo.slice(0, arquivo.lastIndexOf("/")) : ".";
  let md: string;
  try {
    md = await Deno.readTextFile(arquivo);
  } catch {
    console.error(`verify-status: não achei ${arquivo}. Copie templates/TESTING-STATUS.md para a raiz do projeto ou passe o caminho.`);
    Deno.exit(2);
  }
  const git = async (...args: string[]) => {
    const o = await new Deno.Command("git", { args, cwd: dir, stdout: "piped", stderr: "null" }).output();
    return o.success ? new TextDecoder().decode(o.stdout).trim() : "";
  };
  const opts: StatusOptions = {
    strict: flags.has("--strict"),
    exists: async (p) => { try { return (await Deno.stat(`${dir}/${p}`)).isFile; } catch { return false; } },
  };
  const extra: string[] = [];
  if (flags.has("--git")) {
    if ((await git("rev-parse", "--is-shallow-repository")) === "false") {
      opts.lastChange = async (p) => (await git("status", "--porcelain", "--", p)) ? dataLocal() : (await git("log", "-1", "--format=%cs", "--", p)) || null;
    } else extra.push("envelhecimento da prova NÃO conferido: sem git ou com clone raso (use fetch-depth: 0).");
  }
  const r = await checkStatus(md, opts);
  for (const w of [...r.warnings, ...extra]) console.warn(flags.has("--github") ? `::warning title=testing-status::${w}` : `  dívida: ${w}`);
  if (r.errors.length) {
    console.error(`\nverify-status: ${r.errors.length} problema(s) em ${arquivo}\n`);
    for (const e of r.errors) console.error(`  - ${e}`);
    Deno.exit(1);
  }
  console.log(`verify-status OK (${arquivo}): ${r.summary}.`);
}
