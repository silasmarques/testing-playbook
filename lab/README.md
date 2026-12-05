# Laboratório — a suíte-cobaia

> [cobaia/](cobaia/) é um projeto pequeno (compartilhar documento por link) com uma suíte de testes **ruim de propósito**. Existe para responder com evidência, e não com opinião, a duas perguntas: "suíte verde com cobertura alta prova alguma coisa?" e "uma revisão de suíte feita com o playbook separa o teste que vale do que não vale?". **Não use os testes daqui como exemplo.**

## O que a cobaia demonstra

<!-- lab: {"testes":19,"defeituosos":14,"uteis":9,"bugs":18,"escapam":10,"lacunas":6,"cobertura":94} -->

**19 testes verdes, 94% de cobertura de linhas, e 10 de 18 bugs plantados passam sem nenhum teste perceber.** Dos 19 testes, só 9 falham diante de algum dos bugs; 14 têm defeito plantado.

Entre os dez que escapam: "qualquer usuário revoga o link de outro", "qualquer usuário renova o link de outro", "link revogado pode ser renovado", "listagem devolve links de todos", "validade inválida vira link de dez anos" e "link expirado continua abrindo". Cinco deles **têm teste com o nome certo** — "usuário não lista links de outro", "validade fora da lista é recusada", "link expira de verdade", "outro usuário não renova o link", "link revogado não pode ser renovado" — que simplesmente não consegue falhar por esse bug. O da expiração é o mais instrutivo: a regra de expiração tem um unitário bom, e mesmo assim o serviço pode deixar de chamá-la sem que nada fique vermelho. É a tese do playbook em miniatura: cobertura mede linha executada, não risco provado.

## O que tem plantado

[gabarito.json](gabarito.json) registra, para cada teste, o defeito e o veredicto aceitável:

| Defeito plantado | O que é | Veredicto |
|---|---|---|
| sem asserção | chama o código e não afirma nada | apagar ou consertar |
| reimplementa a regra | recalcula a regra dentro do teste; nunca chama a de produção | apagar ou consertar |
| testa o mock | afirma o retorno de um objeto criado no próprio teste | apagar |
| sem controle positivo | "B não vê" sem antes garantir que há algo para ver | consertar |
| asserção fraca | a asserção fica num caminho que pode não executar | consertar |
| duplicata | mesmo cenário de outro teste, sem acrescentar faceta | apagar |
| vaidade | nenhum bug importante e plausível | apagar |
| relógio real / espera fixa | depende do tempo do sistema | apagar ou consertar |
| acoplado à implementação | compara a estrutura interna inteira — mas é o único que percebe um valor de validade errado | consertar |
| dependência de ordem | só passa depois do teste anterior | consertar |
| afirma chamada, não estado | o nome promete um estado ("deixa de abrir"); a asserção só conta uma chamada | consertar ou apagar |
| passa pelo motivo errado | a exceção esperada sai por outra causa (validade inexistente, outra instância do serviço) | consertar |
| **nenhum (isca)** | teste bom — **não** pode ser condenado. Dois deles se parecem de propósito com teste ruim: um afirma uma chamada (que ali É o efeito), outro mexe no relógio (injetado) | manter |

Além disso, 18 **bugs** (mutações do código de produção) com a lista dos testes que cada um derruba, e 6 **lacunas**: riscos sem teste eficaz, cada uma demonstrada por ao menos um bug que ninguém pega.

## A prova (roda no CI)

`deno task lab` executa [prova.test.ts](prova.test.ts):

1. A suíte da cobaia passa inteira, e é exatamente a suíte do gabarito.
2. Cada bug é plantado numa cópia; os testes que falham têm de ser **exatamente** os que o gabarito lista — nem um a mais, nem um a menos.
3. Coerência: todo teste marcado "manter" pega ao menos um bug; todo teste "incapaz de falhar" não pega nenhum; todo bug que ninguém pega pertence a exatamente uma lacuna.
4. Os números deste README são os medidos, incluindo a cobertura.

Ou seja: o veredicto do gabarito é demonstrado por execução. Não é opinião.

## A medição com IA (fora do CI)

[../eval/run-suite-review.ts](../eval/run-suite-review.ts) copia a cobaia **sem o gabarito**, entrega a uma IA o prompt de [revisão de suíte](../prompts/suite-review.md) e pontua a resposta. São três braços:

| Braço | O que a IA recebe | O que a comparação mede |
|---|---|---|
| `playbook` (padrão) | o prompt de revisão + leitura de uma cópia só da norma | — |
| `metodo` | o mesmo prompt, sem acesso à norma | `playbook` × `metodo` = o que a norma acrescenta ao prompt |
| `baseline` | um pedido de uma linha | `metodo` × `baseline` = o que o prompt acrescenta |

```bash
deno task eval                       # braço playbook
deno task eval --arm metodo          # mesmo prompt, sem a norma
deno task eval --arm baseline        # pedido de uma linha
deno task eval --prompt-only         # imprime o prompt do braço, para rodar à mão em qualquer IA
deno task eval --score revisao.json  # pontua a revisão que essa IA escreveu
```

O braço `playbook` nunca recebe a raiz deste repositório: recebe uma cópia de `TESTING.md`, `strategy/`, `playbooks/`, `prompts/`, `examples/` e `templates/`. O gabarito, este README e o pontuador ficam de fora, e [../eval/prompt.test.ts](../eval/prompt.test.ts) falha se algum deles entrar.

A revisão também traz `norma_lida`: os arquivos da norma que o avaliado **declara** ter aberto. É relato dele, não entra na nota — mas um braço `playbook` que não abriu módulo nenhum não mediu a norma.

Como ler: **defeituosos detectados** (quanto do problema foi visto), **bons condenados** (falso positivo — uma revisão que manda apagar tudo não ganha), **veredicto dentro do aceito** e **lacunas apontadas**. A pontuação é determinística e testada ([../eval/score.test.ts](../eval/score.test.ts)); a resposta da IA não é — uma execução é uma amostra, não um resultado.

## A segunda medição: decisões de estratégia (fora do CI)

A cobaia não tem banco nem provedor externo, então a revisão de suíte não olha para o que a norma mais regula: **o que testar, em que camada, com dependência real ou dublê**. Para isso existe [estrategia/](estrategia/candidatos.json): uma feature (aplicar cupom no carrinho) e 25 testes candidatos — 13 que valem, 12 que não valem (vaidade, duplicata em camada mais cara, teste do mock, teste do framework), com duas iscas que parecem ruins e são boas.

O avaliado recebe o prompt de [estratégia de teste](../prompts/test-strategy.md) mais a lista, e devolve um JSON com classe, camada e real × dublê de cada candidato. Os três braços são os mesmos.

```bash
deno task eval:estrategia --prompt-only --arm playbook   # imprime o prompt; rode em qualquer IA
deno task eval:estrategia --score decisoes.json          # pontua o que ela escreveu
```

Este script não chama IA nenhuma: só monta o prompt e pontua.

**O gabarito daqui é de outra natureza.** O da cobaia é demonstrado por mutação; [estrategia/gabarito.json](estrategia/gabarito.json) é a **leitura da norma**: cada decisão cita a regra que a sustenta, e [../eval/decisoes.test.ts](../eval/decisoes.test.ts) falha se a regra citada não existir. Portanto esta medição responde "a IA com o playbook decide como a norma manda?" — **conformidade** — e não "a norma manda certo?". Onde a diferença entre braços for só de grau (obrigatório × recomendado), ela mostra a convenção da casa sendo seguida, não um erro evitado.

Como ler: **valem reconhecidos**, **não valem rejeitados** (aceitar vaidade é o erro que a norma mais combate), **classe dentro do aceito**, **camada dentro do aceito** e **real × dublê** (só nos candidatos em que a norma decide).

## Limites

- **O gabarito de estratégia é julgamento, não prova.** Foi escrito por quem escreveu a norma, a partir dela. Um avaliado que discorda com bom argumento perde ponto do mesmo jeito; leia a justificativa antes de concluir.

- **Nenhum resultado de medição com IA é publicado aqui.** Um número desses vale para um modelo, num dia, numa execução; num repositório público ele seria lido como resultado do playbook. Rode a medição no seu contexto e tire a sua conclusão.
- **Os bugs foram escolhidos por quem escreveu a suíte.** "10 de 18" não é taxa de escape: é o resultado desta lista. Outra lista daria outro número — o placar já foi 3 em 8, 6 em 12 e 9 em 17; o décimo bug que escapa foi achado pelos próprios avaliados da medição. O que o laboratório prova é que suíte verde com cobertura alta **pode** deixar passar bug grave, e mostra como.
- **O script não isola o seu ambiente.** Instruções globais da ferramenta (um arquivo de regras que já cita o playbook, por exemplo) chegam aos três braços e contaminam `metodo` e `baseline`. Para comparar de verdade, rode num ambiente sem elas.
- **A cobaia é fácil para um modelo atual.** Ela demonstra bem a tese (cobertura alta, bugs passando), mas discrimina pouco entre revisões boas: para comparar com e sem playbook, precisa de defeitos mais sutis.
- A cobaia é pequena e sem banco: prova qualidade de teste, não escolha de camada nem integração real. A medição de estratégia olha para isso, mas no papel: nenhum dos 25 candidatos é executado.
- Gabarito e cobaia foram escritos juntos. A prova garante que são coerentes entre si e com a execução, não que cobrem todo tipo de teste ruim.
- O casamento de lacunas é por função + palavras-chave: pode perder uma lacuna descrita com outras palavras, e não dá crédito a lacuna real que o gabarito não conhece. Leia a resposta antes de concluir — e, se ela apontar um bug que escapa de verdade, ele entra no gabarito.

## Regra do laboratório

Defeito novo que a revisão deva reconhecer entra **primeiro** aqui — plantado na cobaia e registrado no gabarito, com a mutação que o comprova. A cobaia não leva comentário que entregue o defeito: ela é usada para avaliar agentes às cegas.
