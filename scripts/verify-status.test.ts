// Prova de que verify-status.ts consegue falhar: parte de um TESTING-STATUS.md válido,
// quebra uma coisa por vez e exige que o verificador acuse aquela coisa.
// verify-docs.mutants.test.ts neutraliza cada checagem e roda esta suíte: checagem
// nova sem caso aqui quebra lá.

import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { caminhos, checkStatus, dataLocal, dataValida, type StatusOptions } from "./verify-status.ts";

const HOJE = "2026-12-05";

const VALIDO = `# Estado dos Testes — Agenda

- **Norma adotada:** testing-playbook, versão/commit: \`v1.7.0\`

## Mapa de riscos

| # | Risco (o bug concreto) | Impacto | Probabilidade | Teste que prova | Camada | Visto falhar em |
|---|---|---|---|---|---|---|
| 1 | Paciente cancela a consulta de outro | Alto | Alta | \`tests/api/cancel.test.ts\` › "Bruno não cancela a da Ana" | API | 2026-11-20 |
| 2 | Reembolso integral com menos de 24h | Alto | Alta | \`tests/unit/refund.test.ts\` | Unitário | 2026-11-21 |
| 3 | Lembrete com horário errado | Médio | Média | **nenhum — lacuna** | | |
| 4 | Estorno em dobro no reenvio | Alto | Média | nenhum — risco aceito | | |

- **Datas** em todo o arquivo: \`AAAA-MM-DD\`. (texto explicativo do template: não é resto de exemplo)

## Última revisão de suíte

| Data | Quem rodou | Escopo | Suíte (total · falhas · tempo) | Veredictos |
|---|---|---|---|---|
| 2026-11-15 | Ana | suíte inteira | 80 · 0 · 12s | manter 60 · consertar 8 · mover 2 · apagar 10 |

## Pendências da revisão

| # | Teste / grupo | Veredicto | Defeito | Decisão | Responsável | Prazo |
|---|---|---|---|---|---|---|
| 1 | \`"paciente não lista consulta de outro"\` | consertar | sem controle positivo | acrescentar o "dono vê" | Ana | 2026-12-20 |

## Riscos aceitos

| Risco | Por que não é testado | Quem aceitou | Aceito em | Revisar em |
|---|---|---|---|---|
| Estorno em dobro no reenvio | provedor sem sandbox de idempotência | Bruno | 2026-11-16 | 2027-02-16 |

## Testes instáveis

| Teste | Sintoma | Causa (espera fixa · ordem · relógio · rede) | Decisão | Desde |
|---|---|---|---|---|
| \`e2e/agenda.spec.ts\` | falha 1 em 20 | espera fixa | consertar a espera | 2026-11-30 |

## Performance

| Endpoint / fluxo | SLO (de onde veio) | Threshold no teste | Tipo | Última execução |
|---|---|---|---|---|
| GET /slots | p95 < 400ms (contrato com clínicas) | p(95)<400 | carga | 2026-11-28 |

## Fora do alcance desta suíte

- [ ] \`________\`
`;

const EXISTENTES = new Set(["tests/api/cancel.test.ts", "tests/unit/refund.test.ts"]);
const base: StatusOptions = { today: HOJE, exists: (p) => EXISTENTES.has(p) };

/** Troca um trecho único do válido; falha se o trecho não existir (mutação que não muta). */
function mutar(de: string, para: string): string {
  assertEquals(VALIDO.split(de).length - 1, 1, `trecho não é único no fixture: ${de}`);
  return VALIDO.replace(de, para);
}
async function acusa(md: string, padrao: RegExp, opts: StatusOptions = base) {
  const r = await checkStatus(md, opts);
  assert(r.errors.some((e) => padrao.test(e)), `esperava erro ${padrao}; erros: ${JSON.stringify(r.errors)}`);
}
async function avisa(md: string, padrao: RegExp, opts: StatusOptions = base) {
  const r = await checkStatus(md, opts);
  assertEquals(r.errors, [], "dívida não é erro sem --strict");
  assert(r.warnings.some((w) => padrao.test(w)), `esperava aviso ${padrao}; avisos: ${JSON.stringify(r.warnings)}`);
  const s = await checkStatus(md, { ...opts, strict: true });
  assert(s.errors.some((e) => padrao.test(e)), `com strict esperava erro ${padrao}; erros: ${JSON.stringify(s.errors)}`);
}

Deno.test("controle positivo: o registro válido passa, só com a dívida que ele declara", async () => {
  const r = await checkStatus(VALIDO, { ...base, lastChange: () => Promise.resolve("2026-11-01") });
  assertEquals(r.errors, []);
  assertEquals(r.warnings, []);
  assertEquals(r.summary, "4 risco(s): 2 com teste visto falhar · 0 com teste nunca visto falhar · 1 lacuna(s) · 1 aceito(s) · última revisão 2026-11-15");
});

// --- restos do template ---------------------------------------------------------
Deno.test("mutação: linha de exemplo do template não substituída", () => acusa(mutar("| 2026-11-20 |", "| AAAA-MM-DD |"), /linha de exemplo do template/));
Deno.test("mutação: título do template", () => acusa(mutar("— Agenda", "— <nome do projeto>"), /nome do projeto/));
Deno.test("dívida: campo do cabeçalho em branco", () => avisa(mutar("`v1.7.0`", "`________`"), /________/));

// --- mapa de riscos -------------------------------------------------------------
Deno.test("mutação: sem a seção do mapa", () => acusa(mutar("## Mapa de riscos", "## Riscos do produto"), /falta a seção/));
Deno.test("mutação: coluna do mapa renomeada", () => acusa(mutar("| Camada | Visto falhar em |", "| Camada | Provado em |"), /tabela sem a coluna "visto falhar em"/));
Deno.test("mutação: mapa sem nenhuma linha", async () => {
  const semLinhas = VALIDO.split("\n").filter((l) => !/^\| [1-4] \| (Paciente|Reembolso|Lembrete|Estorno)/.test(l)).join("\n");
  await acusa(semLinhas, /mapa de riscos vazio/);
});
Deno.test("mutação: linha sem o risco", () => acusa(mutar("| 2 | Reembolso integral com menos de 24h |", "| 2 | |"), /linha sem o risco/));
Deno.test("mutação: impacto fora da escala", () => acusa(mutar("| Lembrete com horário errado | Médio |", "| Lembrete com horário errado | 7 |"), /impacto "7"/));
Deno.test("mutação: probabilidade fora da escala", () => acusa(mutar("| Médio | Média |", "| Médio | talvez |"), /probabilidade "talvez"/));
Deno.test("mutação: data inválida em 'Visto falhar em'", () => acusa(mutar("| 2026-11-21 |", "| 2026-02-30 |"), /"Visto falhar em" não é uma data/));
Deno.test("mutação: 'Visto falhar em' no futuro", () => acusa(mutar("| 2026-11-21 |", "| 2027-01-01 |"), /no futuro \(2027-01-01\)/));
Deno.test("mutação: 'tem cobertura' no lugar do arquivo", () => acusa(mutar("`tests/unit/refund.test.ts`", "tem cobertura"), /não nomeia um arquivo/));
Deno.test("mutação: arquivo de teste que não existe", () => acusa(mutar("`tests/unit/refund.test.ts`", "`tests/unit/reembolso.test.ts`"), /`tests\/unit\/reembolso\.test\.ts` não existe/));
Deno.test("mutação: teste sem camada", () => acusa(mutar("| Unitário |", "| |"), /teste sem camada/));
Deno.test("mutação: risco marcado como aceito sem linha em 'Riscos aceitos'", () =>
  acusa(mutar("| Estorno em dobro no reenvio | provedor sem sandbox de idempotência | Bruno | 2026-11-16 | 2027-02-16 |", "| | | | | |"), /"Riscos aceitos" está vazia/));
Deno.test("dívida: risco alto sem teste", () => avisa(mutar("| Lembrete com horário errado | Médio |", "| Lembrete com horário errado | Alto |"), /impacto alto sem teste/));
Deno.test("dívida: teste nunca visto falhar", () => avisa(mutar("| Unitário | 2026-11-21 |", "| Unitário | |"), /nunca visto falhar/));
Deno.test("dívida: arquivo de teste mudou depois de visto falhar", async () => {
  const mudou = (p: string) => Promise.resolve(p === "tests/unit/refund.test.ts" ? "2026-12-01" : "2026-11-01");
  await avisa(VALIDO, /refund\.test\.ts` mudou em 2026-12-01, depois de visto falhar em 2026-11-21/, { ...base, lastChange: mudou });
});
Deno.test("arquivo alterado no mesmo dia em que foi visto falhar não é dívida", async () => {
  const r = await checkStatus(VALIDO, { ...base, lastChange: (p) => Promise.resolve(p.includes("refund") ? "2026-11-21" : "2026-11-20") });
  assertEquals([r.errors, r.warnings], [[], []]);
});

// --- riscos aceitos -------------------------------------------------------------
Deno.test("mutação: risco aceito sem dono", () => acusa(mutar("| Bruno | 2026-11-16 |", "| | 2026-11-16 |"), /sem dono não é risco aceito/));
Deno.test("mutação: risco aceito sem 'Aceito em'", () => acusa(mutar("| Bruno | 2026-11-16 |", "| Bruno | |"), /sem data válida em "Aceito em"/));
Deno.test("mutação: risco aceito sem 'Revisar em'", () => acusa(mutar("| 2027-02-16 |", "| quando der |"), /sem data válida em "Revisar em"/));
Deno.test("dívida: revisão do risco aceito vencida", () => avisa(mutar("| 2027-02-16 |", "| 2026-12-01 |"), /venceu em 2026-12-01/));

// --- revisão, pendências, instáveis, performance --------------------------------
Deno.test("mutação: data da revisão no futuro", () => acusa(mutar("| 2026-11-15 | Ana |", "| 2026-12-25 | Ana |"), /última revisão: a data 2026-12-25 está no futuro/));
Deno.test("dívida: última revisão há mais de um trimestre", () => avisa(mutar("| 2026-11-15 | Ana |", "| 2026-08-01 | Ana |"), /há mais de 92 dias/));
Deno.test("revisão feita há exatamente 92 dias ainda não é dívida", async () => {
  const r = await checkStatus(mutar("| 2026-11-15 | Ana |", "| 2026-09-04 | Ana |"), base);
  assertEquals([r.errors, r.warnings], [[], []]);
});
Deno.test("mutação: veredicto fora dos quatro", () => acusa(mutar("| consertar | sem controle positivo |", "| ver depois | sem controle positivo |"), /veredicto "ver depois"/));
Deno.test("dívida: pendência com prazo vencido", () => avisa(mutar("| Ana | 2026-12-20 |", "| Ana | 2026-12-01 |"), /prazo vencido em 2026-12-01/));
Deno.test("mutação: teste instável sem decisão", () => acusa(mutar("| consertar a espera |", "| |"), /sem decisão/));
Deno.test("mutação: teste instável sem 'Desde'", () => acusa(mutar("| consertar a espera | 2026-11-30 |", "| consertar a espera | |"), /sem data válida em "Desde"/));
Deno.test("mutação: performance sem SLO", () => acusa(mutar("| p95 < 400ms (contrato com clínicas) |", "| |"), /sem SLO/));
Deno.test("mutação: performance sem threshold", () => acusa(mutar("| p(95)<400 |", "| |"), /sem threshold/));

// --- o que não é erro -----------------------------------------------------------
Deno.test("seção opcional removida do arquivo não é erro", async () => {
  const semPerf = VALIDO.replace(/## Performance[\s\S]*?(?=## Fora do alcance)/, "");
  const r = await checkStatus(semPerf, base);
  assertEquals([r.errors, r.warnings], [[], []]);
});
Deno.test("sem `exists`, a existência do arquivo não é conferida (nem acusada)", async () => {
  const r = await checkStatus(mutar("`tests/unit/refund.test.ts`", "`tests/unit/outro.test.ts`"), { today: HOJE });
  assertEquals(r.errors, []);
});

// --- o template e o verificador não podem se afastar ----------------------------
Deno.test("o template publicado tem todas as seções e colunas que o verificador exige", async () => {
  const template = await Deno.readTextFile(new URL("../templates/TESTING-STATUS.md", import.meta.url));
  const r = await checkStatus(template, { today: HOJE });
  assertEquals(r.errors.filter((e) => /tabela sem a coluna|falta a seção/.test(e)), []);
  // e, sem preencher, ele é recusado pelos restos do template — não passa em branco
  assert(r.errors.some((e) => /linha de exemplo do template/.test(e)) && r.errors.some((e) => /nome do projeto/.test(e)));
});

// --- peças ----------------------------------------------------------------------
Deno.test("dataValida recusa formato errado e dia que não existe", () => {
  assertEquals(["2026-12-05", "2028-02-29", "2026-02-29", "05/12/2026", "2026-13-01", ""].map(dataValida), [true, true, false, false, false, false]);
});
Deno.test("caminhos acha arquivo entre crases, com ou sem linha, e ignora nome de teste", () => {
  assertEquals(caminhos('`tests/a.test.ts:42` › `"nome do teste"` e `pkg/x_test.go`'), ["tests/a.test.ts", "pkg/x_test.go"]);
});

// --- a linha de comando, num projeto de verdade ----------------------------------
// As funções acima recebem `exists` e `lastChange` prontos; aqui é o disco e o git reais.
async function cli(dir: string, ...args: string[]): Promise<{ code: number; saida: string }> {
  const script = new URL("./verify-status.ts", import.meta.url).pathname;
  const o = await new Deno.Command(Deno.execPath(), {
    args: ["run", "--no-check", "--allow-read", "--allow-run=git", script, ...args],
    cwd: dir, env: { NO_COLOR: "1" }, stdout: "piped", stderr: "piped",
  }).output();
  return { code: o.code, saida: new TextDecoder().decode(o.stdout) + new TextDecoder().decode(o.stderr) };
}
async function projeto(): Promise<string> {
  const dir = await Deno.makeTempDir({ prefix: "tp-status-" });
  await Deno.mkdir(`${dir}/tests/api`, { recursive: true });
  await Deno.mkdir(`${dir}/tests/unit`, { recursive: true });
  await Deno.writeTextFile(`${dir}/tests/api/cancel.test.ts`, "// teste\n");
  await Deno.writeTextFile(`${dir}/tests/unit/refund.test.ts`, "// teste\n");
  // datas relativas a hoje: a CLI usa o relógio real (data local, como o git)
  const hoje = dataLocal();
  const longe = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`.replace("-02-29", "-02-28");
  await Deno.writeTextFile(`${dir}/TESTING-STATUS.md`,
    VALIDO.replaceAll("2026-11-20", hoje).replaceAll("2026-11-21", hoje).replaceAll("2026-11-15", hoje)
      .replaceAll("2026-12-20", longe).replaceAll("2027-02-16", longe));
  return dir;
}
async function git(dir: string, ...args: string[]) {
  const o = await new Deno.Command("git", { args: ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], cwd: dir, stdout: "null", stderr: "piped" }).output();
  assert(o.success, `git ${args.join(" ")}: ${new TextDecoder().decode(o.stderr)}`);
}

Deno.test("CLI: projeto coerente sai 0; apagar o arquivo de teste citado faz sair 1", async () => {
  const dir = await projeto();
  const ok = await cli(dir);
  assertEquals(ok.code, 0, ok.saida);
  assert(/verify-status OK/.test(ok.saida), ok.saida);
  await Deno.remove(`${dir}/tests/unit/refund.test.ts`);
  const quebrado = await cli(dir);
  assertEquals(quebrado.code, 1, quebrado.saida);
  assert(/refund\.test\.ts` não existe/.test(quebrado.saida), quebrado.saida);
  await Deno.remove(dir, { recursive: true });
});

Deno.test("CLI --git: teste commitado antes da prova passa; commitado depois é dívida, e erro com --strict", async () => {
  const dir = await projeto();
  await git(dir, "init", "-q");
  await git(dir, "add", ".");
  await git(dir, "commit", "-q", "-m", "inicial");
  const limpo = await cli(dir, "--git", "--strict");
  assertEquals(limpo.code, 0, limpo.saida);
  // a prova passa a ser de ontem; o arquivo, commitado hoje, ficou mais novo que ela
  const hoje = dataLocal();
  const ontem = dataLocal(new Date(Date.now() - 86_400_000));
  const status = await Deno.readTextFile(`${dir}/TESTING-STATUS.md`);
  await Deno.writeTextFile(`${dir}/TESTING-STATUS.md`, status.replace(`| Unitário | ${hoje} |`, `| Unitário | ${ontem} |`));
  const aviso = await cli(dir, "--git");
  assertEquals(aviso.code, 0, aviso.saida);
  assert(/refund\.test\.ts` mudou em/.test(aviso.saida), aviso.saida);
  const estrito = await cli(dir, "--git", "--strict");
  assertEquals(estrito.code, 1, estrito.saida);
  await Deno.remove(dir, { recursive: true });
});

Deno.test("CLI: sem o arquivo, sai 2 e diz de onde copiar", async () => {
  const dir = await Deno.makeTempDir({ prefix: "tp-status-" });
  const r = await cli(dir);
  assertEquals(r.code, 2, r.saida);
  assert(/templates\/TESTING-STATUS\.md/.test(r.saida), r.saida);
  await Deno.remove(dir, { recursive: true });
});
