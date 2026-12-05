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
