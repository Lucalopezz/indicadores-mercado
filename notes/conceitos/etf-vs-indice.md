# Diferença entre índice de mercado e ETF

## Resumo da nota

Esta nota explica a diferença prática e conceitual entre um **índice de mercado** (como Ibovespa e IMA-B) e um **ETF** (*Exchange Traded Fund*, como `BOVA11` e `IMAB11`), cobrindo o item 5 dos extras da seção 05 do case. Detalha por que o retorno de um ETF quase nunca é 100% idêntico ao do índice que ele acompanha (taxa de administração, *tracking error*, custos operacionais, tributação e liquidez), por que no nosso pipeline usamos diretamente os índices oficiais e como responder a esse tema na entrevista.

---

## 1. O que é um índice?

Um **índice de mercado** (como **Ibovespa**, **IMA-B**, **IMA-S**, **S&P 500**) é uma **carteira teórica** criada por uma instituição (B3, ANBIMA, S&P) para servir de **termômetro** e **referência (*benchmark*)** de um segmento do mercado.

Características principais:
- **Não é comprável diretamente**: você não consegue ir na corretora e comprar "1 cota de Ibovespa" ou "1 cota de IMA-B".
- **Não tem custos do mundo real**: não cobra taxa de administração, corretagem, custódia, imposto de renda nem sofre com *spread* de compra/venda ou dificuldade de liquidez.
- **Rebalanceamento perfeito**: quando a carteira teórica muda (ex.: a B3 revisa o Ibovespa a cada 4 meses), o índice ajusta os pesos instantaneamente sem custo de transação.

---

## 2. O que é um ETF (*Exchange Traded Fund*)?

Um **ETF** (fundo de índice negociado em bolsa) é um **veículo de investimento real** gerido por uma gestora (como BlackRock, Itaú, XP, Investo, BTG) cujo objetivo é **replicar o desempenho de um índice**.

Exemplos diretos ligados aos indicadores do nosso case:

| Indicador (Índice) | Quem calcula | ETFs populares no Brasil |
| :--- | :--- | :--- |
| **Ibovespa** | B3 | `BOVA11` (BlackRock), `BOVV11` (Itaú), `BOVB11` (Bradesco) |
| **IMA-B** (geral) | ANBIMA | `IMAB11` (Itaú) |
| **IMA-B 5** (até 5 anos) | ANBIMA | `B5P211` (Itaú) |
| **IMA-B 5+** (acima de 5 anos) | ANBIMA | `IB5M11` (Itaú) |
| **IMA-S** (Tesouro Selic) | ANBIMA | `LFTS11` (Investo) |

Características principais:
- **É comprável na bolsa (B3)** como se fosse uma ação, com código (*ticker*) e liquidez intradiária.
- **Compra os ativos reais da carteira**: o gestor do `BOVA11` compra efetivamente as ações do Ibovespa na proporção do índice; o gestor do `IMAB11` compra efetivamente as NTN-Bs (Tesouro IPCA+) que compõem o IMA-B.

---

## 3. Por que o retorno de um ETF difere do índice?

Mesmo quando o ETF faz um excelente trabalho, o retorno dele quase sempre fica um pouco abaixo (ou ligeiramente diferente) do índice por **5 motivos reais de mercado**:

1. **Taxa de administração**: o fundo cobra uma taxa anual (ex.: `0,10%` a `0,30%` a.a. em ETFs amplos) para remunerar gestão, administração e custódia. O índice não tem taxa.
2. **Custos operacionais e de rebalanceamento**: toda vez que entram/saem ativos do índice ou há aportes/resgates no fundo, o ETF paga taxas da B3, corretagem e sofre impacto de mercado.
3. ***Tracking error* (erro de aderência)**: pequenas diferenças entre a carteira real do ETF e a carteira teórica do índice (por exemplo, caixa residual esperando alocação, otimização por amostragem em renda fixa quando algum título específico tem baixa liquidez).
4. **Liquidez e *spread* na bolsa (preço de mercado vs valor patrimonial / NAV)**: o ETF é negociado em bolsa por oferta e demanda. Se o ETF tiver pouca liquidez, o preço negociado na tela pode ficar momentaneamente um pouco acima (ágio) ou abaixo (deságio) do valor real dos ativos dentro dele.
5. **Tributação**:
   - No índice não existe imposto.
   - Em ETFs de ações no Brasil (ex.: `BOVA11`), há **15% de IR sobre o ganho de capital na venda** (sem a isenção de R$ 20 mil/mês que existe para venda de ações individuais).
   - Em ETFs de renda fixa (ex.: `IMAB11`), a alíquota de IR depende do prazo médio da carteira (*Prazo Médio de Repactuação*) — para o `IMAB11` (carteira longa), a alíquota é **15% na fonte**, sem come-cotas, o que inclusive pode ser tributariamente vantajoso frente a fundos tradicionais de renda fixa.

> **Curiosidade que impressiona em entrevista:** alguns ETFs de ações conseguem compensar parte da taxa de administração fazendo **aluguel de ações** (*securities lending*) dos papéis da carteira para outros participantes do mercado, reduzindo a diferença em relação ao índice!

---

## 4. Por que usamos os índices (e não ETFs) neste case?

- **Fidelidade ao enunciado**: a pergunta do case é comparar os próprios indicadores (**CDI, IPCA, IMA-B e Ibovespa**).
- **Histórico mais longo e limpo**: o `IMAB11`, por exemplo, foi lançado na B3 apenas em **maio de 2019** — ou seja, **não cobre janeiro de 2019** (período mínimo obrigatório do case)! Já a série oficial do **IMA-B na ANBIMA** e o **`^BVSP`** cobrem tranquilamente todo o período desde antes de 2019.
- **Comparação sem ruído de produto**: comparar índices isola o comportamento puro de cada classe de ativo, sem distorção pela taxa de administração ou liquidez de um ETF específico.

*(Quando alguém usa um ETF no lugar do índice em um estudo, precisa sempre documentar essa substituição e avisar que o retorno observado já está líquido de taxa de administração e sujeito a tracking error.)*

---

## 5. Resumo pronto para responder em 30 segundos na entrevista

> *"O índice é uma carteira teórica que serve de termômetro — não dá para comprar diretamente e não tem taxa nem custos operacionais. O ETF é um fundo real negociado em bolsa que compra os ativos para replicar aquele índice. Na prática, o ETF tende a render ligeiramente diferente do índice por causa da taxa de administração, custos de rebalanceamento, tracking error, spread de liquidez e tributação. No meu case eu usei diretamente os índices oficiais (Ibovespa e IMA-B) para ter o histórico completo desde janeiro de 2019 e comparar as classes de ativos de forma pura."*
