# Histórico de versões

## v1.8.0 — 2026-12-13 · concorrência

Lacuna achada usando a norma num projeto real (SaaS com Postgres): várias hipóteses de corrida em fluxo de dinheiro — fechar caixa durante um recebimento, estorno durante o fechamento, duas baixas do último saldo — ficaram sem prova, porque o banco de teste embarcado tinha uma conexão só. A norma não dizia nada sobre concorrência, e o motor embarcado passava em R3 ("do mesmo motor") sem conseguir provar esse risco.

### Norma

- **[integration-testing](playbooks/integration-testing.md) R9 (MUST):** bug de concorrência se prova com duas conexões reais ao mesmo motor e intercalação forçada por sincronização explícita — B confirmada bloqueada antes de A confirmar —, nunca por tempo (inegociável 8); o teste afirma o estado final e o destino de B. Motor sem várias conexões simultâneas não prova esse risco: sobe-se o motor real, ou o risco vai para o registro como lacuna ou risco aceito.
- **P5:** esqueleto do teste de corrida em duas sessões, com os sinais do Postgres para confirmar a espera (`pg_blocking_pids`, `pg_stat_activity`, `pg_locks`, `NOWAIT`, `lock_timeout`) e o roteiro de deadlock. Cada comportamento do Postgres citado foi conferido na documentação oficial (versão corrente, 19), lida em 2026-12-13.
- Dois anti-padrões (corrida com sleep; corrida dada por provada em motor de conexão única) e um item no checklist.
- [test-value-and-risk](strategy/test-value-and-risk.md) P3 ganha a linha "risco é corrida", apontando para a regra.

## v1.7.0 — 2026-12-05 · o registro é conferido

O `TESTING-STATUS.md` é a entrada de toda estratégia e de toda revisão, e nada o conferia: um teste renomeado deixava a linha do mapa apontando para um arquivo que não existe, e ninguém ficava sabendo.

### Novo

- **[verify-status.ts](scripts/verify-status.ts)**, que roda no projeto que adota o playbook. Separa duas coisas: **erro** (o registro está errado: arquivo de teste inexistente, data inválida ou futura, risco aceito sem dono, instável sem decisão, performance sem SLO, exemplo do template esquecido) e **dívida** (o registro está certo e mostra algo por fazer: risco alto sem teste, teste nunca visto falhar, teste alterado depois de visto falhar, revisão vencida). Dívida é aviso; com `--strict`, erro. O padrão é avisar porque dívida que vira erro só pela passagem do tempo quebra o CI por motivo alheio ao diff.
- Cada checagem tem um caso que a quebra em [verify-status.test.ts](scripts/verify-status.test.ts), e o teste de mutantes do verificador passa a cobrir os dois verificadores.

### Template

- **Convenção nova: "nenhum — risco aceito"** na coluna "Teste que prova", para o risco que foi para a tabela de riscos aceitos. Antes a linha continuava como lacuna, e um risco aceito conscientemente era indistinguível de um esquecido.
- O template passa a dizer o formato das datas, a mandar apagar as linhas de exemplo e a avisar que títulos e cabeçalhos são lidos pelo verificador.

### Limite declarado

O verificador não prova que o teste citado protege o risco, nem que ele foi visto falhar na data escrita. Prova consistência e que os arquivos existem. O envelhecimento (`--git`) olha só o arquivo de teste: se a regra de produção mudou e o teste não, ele não percebe.

Nenhuma regra da norma mudou nesta versão.

## v1.6.0 — 2026-12-05 · medir a decisão, não só a revisão

A medição existente só olhava a revisão de suíte, sobre uma cobaia sem banco nem provedor. O que a norma mais regula — o que testar, em que camada, real ou dublê — ficava sem medida (pendência da v1.5.0).

### Medição

- **Segunda tarefa: decisões de estratégia** (`deno task eval:estrategia`). Uma feature e 25 testes candidatos em [lab/estrategia/](lab/estrategia/candidatos.json); o avaliado decide classe, camada e real × dublê de cada um, com o prompt de [test-strategy](prompts/test-strategy.md), nos mesmos três braços. O script monta o prompt e pontua; não chama IA.
- **O gabarito cita a regra de cada decisão**, e [decisoes.test.ts](eval/decisoes.test.ts) falha se a regra citada não existir na norma.
- **Limite declarado:** este gabarito é a leitura da norma, não é provado por execução. A medição responde se a IA segue a norma, não se a norma está certa. Está dito no [lab/README.md](lab/README.md) e no README.

Nenhuma regra da norma mudou nesta versão.

## v1.5.0 — 2026-12-05 · a norma é aberta, e a cobaia fica mais difícil

A primeira medição depois da v1.4.0 mostrou um avaliado "com a norma" que leu só o começo do TESTING.md e nenhum módulo: o prompt citava a norma, mas não mandava abri-la. Esta versão trata disso.

### Norma

- **Os prompts mandam abrir módulos nomeados.** [suite-review](prompts/suite-review.md) e [test-strategy](prompts/test-strategy.md) listam os módulos e as regras a abrir antes de responder, e pedem que a resposta diga quais foram abertos. O TESTING.md (Bloco 4) ganha a mesma instrução: ele é o índice; a regra que decide o caso difícil está no módulo.

### Laboratório

- **Cinco testes novos na cobaia**, sobre uma função nova (renovar link) e um aviso ao dono na revogação. Três defeituosos que parecem bons — um cujo nome promete estado e só conta uma chamada, dois que passam pelo motivo errado — e duas iscas que parecem defeito: uma afirma uma chamada que ali é o efeito (`integration-testing` R4), outra mexe num relógio injetado.
- **Seis bugs novos (M13 a M18)**, quatro sem teste que perceba. O último (renovar não aplica a validade nova) não estava no gabarito: foi achado e provado por quebra pelos próprios avaliados da medição, e entrou.
- **Pistas das lacunas ampliadas** com vocabulário visto em revisões reais ("revoga o link de outro", "fora da tabela"); o pontuador perdia lacunas apontadas corretamente.

### Medição

- A revisão traz `norma_lida`: o que o avaliado declara ter aberto. É relato, não entra na nota.
- O braço `metodo` perde também a instrução de abrir a norma, para continuar sendo "o mesmo método, sem a norma".

### Pendências conhecidas

- A isca "dono renova link vencido e ele volta a abrir" não confere a validade nova. Condená-la por isso é defensável; o gabarito a mantém porque a falta é uma lacuna (L6), não um defeito do teste.
- Só a revisão de suíte é medida. Falta uma tarefa em que a norma decida mais: estratégia de feature, escolha de camada, real × dublê.

## v1.4.0 — 2026-12-05 · auditoria independente

Uma auditoria leu o repositório inteiro, testou o verificador por mutação, plantou bugs fora do gabarito e conferiu as afirmações contra o git, o GitHub e as fontes. O que ela achou, e o que mudou.

### Garantias que o repositório anunciava e não cumpria

| Onde | O defeito | Como foi constatado | Correção |
|---|---|---|---|
| `eval/` | O braço "com playbook" recebia a raiz do repositório, que contém `lab/gabarito.json` | leitura do código | O avaliado recebe uma cópia só da norma; [prompt.test.ts](eval/prompt.test.ts) falha se o gabarito entrar |
| `eval/` | "Com × sem playbook" comparava um método de 40 linhas com um pedido de uma linha: media o prompt, não a norma | leitura | Terceiro braço, `--arm metodo`: o mesmo prompt, sem a norma |
| `eval/` | As adaptações do prompt eram `replace` silencioso: se o prompt publicado mudasse, a medição rodaria outro texto | leitura | [prompt.ts](eval/prompt.ts) lança quando uma adaptação não casa |
| README | "A verificação quebra cada uma dessas garantias": 5 de 19 checagens podiam ser removidas sem nenhum teste perceber | mutação do verificador | Mutações acrescentadas; [verify-docs.mutants.test.ts](scripts/verify-docs.mutants.test.ts) neutraliza cada checagem no CI |
| README | "Toda referência a regra" é verificada: referência em forma de link ("quality-gates" linkado, seguido de P1), `inegociável N`, âncoras e contagem de exemplos não eram | 9 de 17 quebras plantadas passaram | Verificadas, cada uma com mutação |
| README | "A cadência é cobrada": o GitHub desativa workflow agendado após 60 dias sem atividade em repositório público, antes do primeiro vencimento trimestral | documentação do GitHub, lida em 2026-12-05 | O CI de push anota a revisão vencida; o README passa a dizer o limite |
| strategy/ | Os três módulos foram alterados na v1.1.0 e mantiveram `last-review: 2026-07-02` | `git log` | Fontes reabertas, data atualizada; o CI passa a recusar módulo com commit mais novo que o `last-review` |
| api-testing, test-value-and-risk, README | A URL da OWASP citada como fonte devolve 404 | requisição em 2026-12-05 | Trocada pela página do Top 10 da mesma edição; `deno task links` confere as fontes toda semana |
| CI | Os 7 links ao security-playbook não eram conferidos no GitHub (repo irmão ausente no runner) | log do CI | O CI clona os dois lado a lado |

### Laboratório

- **O gabarito estava incompleto.** Quatro bugs acrescentados (M9 a M12), três deles sem nenhum teste que perceba: link expirado continua abrindo, validade de 1h com valor errado, listagem que não devolve nada. O placar anunciado passa de "3 de 8" para "6 de 12" — e o README passa a dizer que esse número depende da lista de bugs, escolhida por quem escreveu a suíte.
- **Um veredicto aceito removia proteção.** O teste "acoplado à implementação" é o único que percebe a validade de 24h com valor errado (M11); o gabarito aceitava "apagar". Agora aceita só "consertar".
- Lacuna passa a agrupar os bugs que a demonstram (`mutacoes`), e a função é casada por expressão regular.

### Norma — contradições resolvidas

| Onde | O que era | O que ficou |
|---|---|---|
| test-value-and-risk R6 | Obrigatório, recomendado e opcional nunca eram definidos; no exemplo, testes "recomendados" apareciam no gate que bloqueia o PR | P4 define critério e consequência de cada classe: o que está no gate é obrigatório. Exemplo corrigido |
| test-value-and-risk R2, P1 | "Alto×alto → múltiplas camadas (unit+API+E2E+segurança)", contra o "uma camada por risco" do exemplo | Conta-se faceta, não camada |
| performance-testing P2 | "p95 < 2s, IA < 8s" como referência, sem fonte — o número inventado que a R2 do próprio módulo proíbe | Sai a tabela; entra de onde tirar o número |
| api-testing R7 | Cinco casos de borda em todo campo: cota, contra o "cardápio, não cota" da R1 | No limite e logo além, onde a validação protege algo |
| test-layers (introdução) | "Integração é onde a maioria dos bugs mora" — a fonte citada não diz isso | O argumento que a fonte faz: equilíbrio entre confiança e custo |
| quality-gates P1 | "Fidelidade ao contexto (sem alucinar)" como item de gate: não é sim/não, contra a R1 do módulo | Formato validado + conjunto fixo de casos com critério escrito antes |
| contract-testing R4 | "Dois lados" sem ressalva, contra o P3 (provedor de terceiro) | "Quando os dois lados são seus" |
| prompts | `<caminho-do-clone>` era a pasta-pai no README e o próprio clone nos prompts | A pasta-pai, nos três |

### Novo na norma

- **test-layers R6 e a camada estática** — a base da Trophy, que o playbook citava e omitia.
- **test-value-and-risk P5 — teste de mutação** — a inegociável 13 dependia de um ritual manual feito uma vez; a prova envelhece.
- **Desfazer a quebra é parte do ritual** — o prompt de revisão, o TESTING.md e o guia pedem o diff limpo depois de quebrar a produção de propósito.

### Pendências conhecidas

- A cobaia continua fácil para um modelo atual; para discriminar revisões boas, precisa de defeitos mais sutis.
- Não há playbook para testar feature com IA/LLM, nem para componente de frontend.
- `scripts/` e `lab/` são código sob CC BY-ND, licença pensada para texto.

## v1.3.0 — 2026-11-17 · registro por projeto

- **[templates/TESTING-STATUS.md](templates/TESTING-STATUS.md)** — o registro que fica no projeto: mapa de riscos com o teste que prova cada um e a data em que foi visto falhar, última revisão de suíte, riscos aceitos, testes instáveis. O guia do README e as instruções para a IA passam a usá-lo.
- **Medição — resultados não são publicados.** O repositório traz o método e o pontuador; número de execução vale para um modelo, num dia, e fica com quem rodou. [lab/README.md](lab/README.md) registra também que a cobaia atual discrimina pouco entre revisões boas.
- **`deno task eval --prompt-only`** — imprime o prompt para rodar a medição à mão, sem o CLI.

## v1.2.0 — 2026-11-17 · a tese demonstrada

A v1.1 verificava a documentação. Faltava evidência do que o playbook afirma sobre testes. Esta versão acrescenta um laboratório em que isso é executado.

### Novo

- **[lab/](lab/README.md)** — suíte-cobaia com 14 testes (11 com defeito plantado, 3 bons como isca), 8 bugs plantáveis e gabarito. Resultado medido: 96% de cobertura de linhas e 3 de 8 bugs críticos sem nenhum teste que perceba.
- **[lab/prova.test.ts](lab/prova.test.ts)** — no CI: planta cada bug e exige que caiam exatamente os testes do gabarito; confere a coerência do gabarito e os números anunciados.
- **[eval/](eval/run-suite-review.ts)** — medição de revisão de suíte por IA, com e sem playbook, usando o próprio bloco de `prompts/suite-review.md`. Pontuador determinístico e testado. **A medição em si ainda não foi executada** (o CLI `claude` não estava disponível); nenhum resultado é anunciado.
- **Verificação de links** passa a cobrir `lab/`.

### Revisão trimestral

- contract-testing, e2e-testing e performance-testing: fontes reabertas em 2026-11-17, `last-review` atualizado.
- e2e-testing R3: removido "a causa nº 1 de flakiness" — nenhuma fonte citada sustenta o superlativo.
- performance-testing: acrescentada a fonte dos tipos de teste; "Load" anotado com o nome que o k6 usa (average-load).

## v1.1.0 — 2026-11-17 · a norma aplicada a si mesma

Revisão independente. A v1 pregava "todo teste prova um risco" e "a norma é verificada como código", mas a própria verificação deixava passar 9 de 10 quebras plantadas. Esta versão corrige isso e resolve contradições entre módulos.

### Novo

- **Inegociável 13 — teste que nunca falhou não prova nada.** Ver o teste falhar, exercitar o artefato real (não uma cópia da regra) e ter controle positivo em teste negativo. Refletida no gate de PR e nas instruções para a IA.
- **[playbooks/integration-testing.md](playbooks/integration-testing.md)** — a camada de maior peso da Trophy não tinha playbook: o que é real, o que é dublê, isolamento de dado, tempo injetado. Fontes abertas em 2026-11-17.
- **[examples/test-strategy-share-link.md](examples/test-strategy-share-link.md)** — exemplo resolvido de estratégia e de resposta curta.
- **Gate de PR** ganhou os itens "visto falhar", "teste removido tem justificativa" e "persistência → integração no motor real".
- **[prompts/suite-review.md](prompts/suite-review.md)** — revisão de suíte existente, que o README prometia e não entregava.
- **[scripts/verify-docs.test.ts](scripts/verify-docs.test.ts)** — 22 mutações: cada garantia do CI é quebrada de propósito e tem de ser acusada.
- **Verificação ampliada** — links para pastas e arquivos não-`.md`; links ao security-playbook quando ele está ao lado; frontmatter de verdade; referências a regras; contagens anunciadas; módulo fora do roteamento.
- **Cadência cobrada** — workflow semanal `review-cadence`. Actions fixadas por SHA.
- **AGENTS.md em duas partes** — usar o playbook / alterar este repositório.
- **Resposta proporcional ao pedido** — pergunta pontual não recebe o relatório completo.

### Erros da v1 corrigidos

| Onde | O erro | Como foi constatado |
|---|---|---|
| api-testing (introdução) | "BOLA, sozinha ~40% dos ataques a APIs", atribuído à OWASP. A página não traz percentual | fonte oficial, lida em 2026-11-17 |
| README (árvore) | Listava `docs/specs/`, que é gitignored e não existe no repositório | `ls` + `.gitignore` |
| README, TESTING.md | Caminho de exemplo `D:\Projetos\` | leitura |
| README (setup do Cursor) | Indicava `.cursorrules`; a documentação atual descreve `.cursor/rules/*.mdc` e `AGENTS.md` | fonte oficial, lida em 2026-11-17 |
| e2e-testing R6 × test-layers R3 | Uma obrigava E2E de permissão negada; a outra proibia re-testar autorização em E2E | leitura |
| test-value-and-risk P1 × inegociável 4 | "Múltiplas camadas" sem dizer que são facetas diferentes, não o mesmo cenário | leitura |
| test-value-and-risk R3 × P2 | Caso "só perguntas de apoio" ficava indefinido | leitura |
| api-testing R1/R7 | "Cada endpoint" nos três eixos, sem proporção ao risco — induzia a inflação que o playbook condena | leitura |
| api-testing R2/P1/P2, test-layers P1 | 403, 404 e "403/404" para o mesmo caso | leitura |
| api-testing (checklist) | Atribuía rate limit à R6, que não o mencionava | leitura |
| quality-gates (anti-padrão) | "[viola R1]" num item que o próprio texto admitia ser objetivo | leitura |
| test-value-and-risk (anti-padrões) | `[viola camada]`, `[falsa precisão]` — não eram regras | verificação nova |
| CI | Aprovava regra inexistente, contagem errada, link quebrado para pasta, `last-review` fora do frontmatter | teste de mutação |

### Pendências conhecidas

- `last-review` de contract-testing, e2e-testing e performance-testing seguia vencido — resolvido na v1.2.0.
- Não há medição de adoção por IA: o exemplo resolvido calibra a expectativa, mas não mede se uma IA com o playbook propõe testes melhores.

## v1.0.0 — 2026-07-03

Primeira versão pública: doze inegociáveis, três módulos de estratégia, quatro playbooks, um prompt.
