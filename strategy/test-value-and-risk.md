---
last-review: 2026-12-13
sources:
  - https://martinfowler.com/articles/practical-test-pyramid.html
  - https://owasp.org/API-Security/editions/2023/en/0x11-t10/
  - https://stryker-mutator.io/docs/
  - https://pitest.org/
---

# Valor e Risco: decidir SE o teste vale

> O módulo que impede a suíte de virar teatro. Antes de "como testar", a pergunta é "vale testar?". A resposta não é um número mágico — é risco nomeado + gate binário.

## Por que NÃO um score numérico

A tentação é somar `criticidade + risco + frequência + impacto − manutenção` e cortar por faixa. **Evite.** Somar grandezas incomensuráveis (impacto de segurança "3" não é intercambiável com custo de manutenção "3") fabrica falsa precisão, e assim que o número vira meta, o agente aprende a maximizar pontos em vez de reduzir risco (Lei de Goodhart: "quando a medida vira alvo, deixa de ser boa medida"). Use risco de verdade + um gate de sim/não.

## Regras

- **R1 — MUST** nomear o bug antes do teste: uma frase concreta do defeito que este teste pegaria ("usuário B lê o documento de A via API"). Não conseguiu nomear → o teste é candidato a não existir.
- **R2 — MUST** posicionar o risco em **probabilidade × impacto** (P1) e deixar o quadrante decidir a profundidade: alto×alto cobre **cada faceta** do risco na camada que a prova — o que pode dar uma camada ou várias, nunca o mesmo cenário repetido; baixo×baixo talvez nem automatize.
- **R3 — MUST** passar pelo **gate de valor** (P2), que é binário: ao menos um "sim" **crítico** → candidato a automatizar; só "sim" de apoio → opcional, não automatizar por padrão; tudo "não" → descarte.
- **R4 — MUST** subtrair o custo de manutenção do valor de forma qualitativa: teste que quebra a cada refactor legítimo e protege pouco é passivo — não escreva, ou apague.
- **R5 — NEVER** usar cobertura de código como critério de decisão. Cobertura mede linhas executadas, não risco coberto; 100% de linhas triviais some risco algum.
- **R6 — MUST** classificar cada teste proposto como **obrigatório**, **recomendado** ou **opcional** (P4) — e listar à parte os que **não valem**, com o porquê. Dizer o que não fazer é entrega, não omissão. A classe tem consequência: obrigatório bloqueia o PR; se um teste está no gate, ele é obrigatório.

## Padrões prontos

### P1 — Matriz de risco (probabilidade × impacto)

Não é score somado: é posição. **Impacto** = o que se perde se quebrar (dinheiro, dado, permissão, confiança, receita). **Probabilidade** = quão provável quebrar (complexidade, histórico de bugs, nº de integrações, taxa de mudança).

```
IMPACTO
  alto  │  AUTOMATIZAR         │  AUTOMATIZAR CADA FACETA
        │  (a camada mais      │  na camada que a prova
        │   barata que prova)  │  (pode dar mais de uma)
  ──────┼──────────────────────┼───────────────────────
  baixo │  NÃO AUTOMATIZAR     │  AUTOMATIZAR SE
        │  (talvez exploratório│  recorrente/barato
        │   ou nada)           │  (1 camada leve)
  ──────┴──────────────────────┴───────────────────────
           baixa                  alta      PROBABILIDADE
```

> A diagonal importa mais que a célula exata: alto impacto **ou** alta probabilidade
> já puxa para automação. Regra de bolso: **impacto alto nunca depende só de teste
> manual** — automatize ao menos a camada mais barata que prova o risco.
>
> No quadrante alto×alto, conte **facetas**, não camadas: a regra de tempo é uma faceta
> (unitário), a gravação da revogação é outra (integração), a jornada é outra (E2E).
> Risco de uma faceta só — "B cria link para o documento de A" — fica numa camada só,
> mesmo sendo alto×alto. O mesmo cenário repetido em cada camada continua sendo
> duplicação (`test-layers.md` R3).

### P2 — Gate de valor (o teste agrega se responde "sim" a ≥1 crítica)

```text
CRÍTICAS (sim a qualquer uma → forte candidato a automatizar):
[ ] Pegaria um bug real e plausível?
[ ] Protege dinheiro, dado, permissão ou fluxo de receita?
[ ] Evita regressão em funcionalidade importante?
[ ] Cobre uma integração que costuma quebrar?
[ ] Protege contra uso indevido / abuso?

DE APOIO (reforçam, mas sozinhas não bastam):
[ ] Aumenta a confiança de deploy de forma perceptível?
[ ] Substitui trabalho manual repetitivo e caro?
[ ] Gera evidência útil para a decisão de release?

Nenhuma crítica, só apoio → OPCIONAL: não automatizar por padrão; justifique se fizer.
"Não" para TODAS                → descartar (ou exploratório/manual pontual).
```

### P3 — Da decisão para a camada

```text
Risco é de LÓGICA pura (cálculo, parser, validação, formatação)   → unitário
Risco está na INTERAÇÃO real (serviço+banco, auth+perfil, fila)   → integração
Risco é CORRIDA (duas transações no mesmo dado ao mesmo tempo)  → integração com duas conexões reais (integration-testing R9)
Risco é o CONTRATO de um endpoint (status/schema/campos/vazamento)→ API + contract
Risco é uma JORNADA de usuário de ponta a ponta                   → E2E (1, não 10)
Risco é ABUSO/permissão/injeção                                   → segurança (security-playbook)
Risco é CARGA/latência/estabilidade                               → performance (com threshold)
```

### P4 — O que cada classe obriga

| Classe | Critério | Consequência |
|---|---|---|
| **OBRIGATÓRIO** | Impacto alto (P1), ou item que o gate de PR ativa para este diff (`quality-gates.md` P1) | Sem ele o PR não entra — ou vira risco aceito por escrito, com dono (`quality-gates.md` R5) |
| **RECOMENDADO** | Passa no gate de valor com "sim" crítico (P2), mas o impacto não é alto | Não bloqueia este PR; se ficar de fora, entra como pendência no registro do projeto |
| **OPCIONAL** | Só "sim" de apoio (P2) | Não se escreve por padrão; quem escrever justifica |
| **NÃO VALE** | Nenhum "sim" (P2), ou duplica risco já provado em outra camada | Não se escreve; fica listado com o motivo |

### P5 — Ver falhar em escala (teste de mutação)

Ver o teste falhar à mão (TESTING.md, inegociável 13) prova o teste novo, no dia em que ele nasce. Não prova a suíte que envelhece: o teste continua verde depois de um refactor que o deixou incapaz de falhar. Ferramentas de **teste de mutação** repetem o mesmo ritual de forma automática — inserem bugs (mutantes) no código de produção, rodam os testes para cada um e listam os mutantes que **sobreviveram**, isto é, que nenhum teste percebeu ([Stryker](https://stryker-mutator.io/docs/); para a JVM, [PIT](https://pitest.org/)).

```text
Onde rodar   → no código de risco alto do mapa (regra de dinheiro, permissão), não no
               repositório inteiro: a suíte roda uma vez por mutante.
Como ler     → mutante sobrevivente em regra crítica é um achado: ou o teste é fraco
               (conserte a asserção), ou o risco não tem teste (lacuna).
O que NÃO é  → meta. "% de mutantes mortos" vira alvo tão rápido quanto cobertura (R5);
               use a lista de sobreviventes, não o percentual.
Sem ferramenta na sua stack → o ritual manual continua valendo, refeito quando a regra
               ou o teste mudam.
```

## Anti-padrões

```text
❌ "Vamos subir a cobertura para 80%." [viola R5]
   Meta de cobertura gera testes de getter e de mock — número sobe, risco fica.

❌ Score 7,5 → automatiza; 7,4 → não. [viola R2, R3]
   A fronteira é ruído. Use o quadrante + o gate; decida pelo risco nomeado.

❌ Testar que "o botão existe na tela". [viola R1]
   Nenhum bug importante e plausível. Vaidade.

❌ O mesmo "usuário sem permissão" em unitário, API e E2E, igual. [viola test-layers R3]
   Um teste de autorização na camada que impõe a regra (API/servidor) basta;
   E2E cobre a jornada, não re-testa a regra.
```

## Checklist

- [ ] Cada teste proposto tem um bug nomeado (R1)?
- [ ] O risco foi posicionado em probabilidade × impacto (P1)?
- [ ] Passou pelo gate de valor com ≥1 "sim" crítico (P2)?
- [ ] A camada escolhida é a mais barata que prova o risco (P3)?
- [ ] Cada teste tem classe (obrigatório/recomendado/opcional), e os que NÃO valem foram listados com o porquê (R6, P4)?
- [ ] Nenhuma decisão foi tomada por cobertura (R5)?
