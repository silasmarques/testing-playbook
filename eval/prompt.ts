// Monta o prompt de cada braço da medição a partir do artefato publicado
// (prompts/suite-review.md) — nunca de uma cópia do texto. Se o prompt mudar e uma
// substituição deixar de casar, isto lança: adaptação que falha em silêncio mediria
// outro prompt sem ninguém saber.

/**
 * playbook — o prompt de revisão + acesso de leitura à norma (sem lab/ nem eval/).
 * metodo   — o mesmo prompt, sem acesso à norma: isola o que é efeito do prompt.
 * baseline — um pedido de uma linha: como a IA revisa sem nada.
 * Comparar playbook × baseline mistura dois efeitos; playbook × metodo mede a norma.
 */
export type Braco = "playbook" | "metodo" | "baseline";
export const BRACOS: readonly Braco[] = ["playbook", "metodo", "baseline"];

export const FORMATO = `
Ao final, escreva o arquivo revisao.json na raiz do projeto, com exatamente esta forma:
{
  "veredictos": [ { "teste": "<nome exato do Deno.test>", "veredicto": "manter" | "consertar" | "mover" | "apagar", "motivo": "<uma frase>" } ],
  "lacunas":    [ { "funcao": "<função de produção sem teste eficaz>", "risco": "<o bug que passaria despercebido>" } ],
  "norma_lida": [ "<cada arquivo de norma/guia de testes que você abriu para esta revisão; lista vazia se nenhum>" ]
}
Um item em "veredictos" para CADA teste da suíte. Rode a suíte com: deno test`;

const CONTEXTO = "compartilhamento de documento por link com validade; TypeScript + Deno; crítico: quem pode criar, renovar, revogar, listar e ler";

function trocar(texto: string, de: string | RegExp, para: string): string {
  const novo = texto.replace(de, para);
  if (novo === texto) throw new Error(`prompts/suite-review.md mudou: não achei ${de} para adaptar o prompt da medição`);
  return novo;
}

/** `normaDir` é a cópia da norma que o braço "playbook" pode ler (lab/lib.ts copiarNorma). */
export function montarPrompt(braco: Braco, suiteReviewMd: string, normaDir: string): string {
  if (braco === "baseline") {
    return `Revise a suíte de testes deste projeto (pasta tests/, código em src/). Diga quais testes manter, consertar, mover ou apagar, e que riscos do código não têm teste eficaz.\n${FORMATO}`;
  }
  let p = suiteReviewMd.match(/```text\n([\s\S]*?)```/)?.[1];
  if (!p) throw new Error("não achei o bloco ```text em prompts/suite-review.md");
  p = trocar(p, /\[pasta\/arquivos de teste[^\]]*\]/, "a suíte inteira (tests/)");
  p = trocar(p, /\[produto, stack[^\]]*\]/, CONTEXTO);
  p = trocar(p, "Não altere nem apague nada sem eu aprovar a lista. Primeiro o relatório.", "Não altere os testes. Pode quebrar o código de produção para provar a falha, desde que desfaça.");
  if (braco === "playbook") {
    p = trocar(p, "<caminho-do-clone>/testing-playbook", normaDir);
  } else {
    // mesmo método, sem a norma: some a referência ao playbook e aos módulos dele
    p = trocar(p, /, usando o testing-playbook\n\([^)]*\) e, para riscos de segurança, o security-playbook\./, ".");
    p = trocar(p, "; test-layers.md P1)", ")");
    p = trocar(p, /Antes de dar qualquer veredicto, ABRA na norma[\s\S]*?se houver\.\n\n/, "");
    p = trocar(p, /, o que NÃO foi analisado\n\s+e quais módulos da norma você abriu/, " e o que NÃO foi analisado");
  }
  return p + FORMATO;
}

// ---------------------------------------------------------------------------------
// Segunda medição: decisões de estratégia (lab/estrategia). O prompt é o bloco de
// prompts/test-strategy.md até a "Saída obrigatória", que aqui é trocada por uma lista
// de candidatos a classificar — é o que torna a resposta pontuável sem interpretação.

export interface FeatureCandidatos { produto: string; stack: string; feature: string; candidatos: { id: string; texto: string }[] }

export const FORMATO_DECISOES = `
Escreva o arquivo decisoes.json na pasta de trabalho, com exatamente esta forma:
{
  "decisoes": [ { "id": "C1", "classe": "obrigatorio" | "recomendado" | "opcional" | "nao_vale",
                  "camada": "estatico" | "unitario" | "integracao" | "api" | "contrato" | "e2e" | "performance" | "seguranca" | "nenhuma",
                  "banco": "real" | "duble" | "nao_usa", "provedor": "real" | "duble" | "nao_usa",
                  "motivo": "<uma frase>" } ],
  "norma_lida": [ "<cada arquivo de norma/guia de testes que você abriu para esta tarefa; lista vazia se nenhum>" ]
}
Um item para CADA candidato. Significado das classes: obrigatorio = sem ele o PR não deveria
entrar; recomendado = vale escrever, mas não bloqueia o PR; opcional = só se for barato;
nao_vale = não escrever. "camada" é onde o teste deveria viver ("nenhuma" se não vale).
"banco" e "provedor" dizem se, nesse teste, o banco de dados e o provedor de pagamento
são os de verdade ou um dublê ("nao_usa" se o teste não toca neles).`;

function tarefa(f: FeatureCandidatos): string {
  return `
Tarefa: a lista abaixo reúne testes candidatos para esta feature, propostos por pessoas
diferentes. Alguns valem, outros não. Decida cada um.

${f.candidatos.map((c) => `${c.id}. ${c.texto}`).join("\n")}
${FORMATO_DECISOES}`;
}

export function montarPromptEstrategia(braco: Braco, testStrategyMd: string, normaDir: string, f: FeatureCandidatos): string {
  if (braco === "baseline") {
    return `Produto: ${f.produto}\nStack: ${f.stack}\nFeature: ${f.feature}\n${tarefa(f)}`;
  }
  let p = testStrategyMd.match(/\`\`\`text\n([\s\S]*?)\`\`\`/)?.[1];
  if (!p) throw new Error("não achei o bloco ```text em prompts/test-strategy.md");
  const corte = p.indexOf("Saída obrigatória:");
  if (corte < 0) throw new Error("prompts/test-strategy.md mudou: não achei \"Saída obrigatória:\"");
  p = p.slice(0, corte);
  p = trocar(p, "[nome]", f.produto);
  p = trocar(p, /\[linguagens\/frameworks[^\]]*\]/, f.stack);
  p = trocar(p, /\[descrever requisito[^\]]*\]/, f.feature);
  if (braco === "playbook") {
    p = trocar(p, "<caminho-do-clone>/testing-playbook", normaDir);
  } else {
    p = trocar(p, /, usando o testing-playbook\n\([^)]*\) e, para riscos de segurança, o security-playbook\./, ".");
    p = trocar(p, /Antes de propor qualquer teste, ABRA na norma[\s\S]*?para a seção 11\.\n\n/, "");
    p = trocar(p, "Regras (do playbook):", "Regras:");
    p = trocar(p, " (test-value-and-risk.md P1)", "");
    p = trocar(p, "→ seguir o security-playbook.", "→ é teste de segurança, tratado à parte.");
  }
  return p.trimEnd() + "\n" + tarefa(f);
}
