# Conceitos de mercado financeiro para o case e para a entrevista

## Resumo da nota

Esta nota reúne todos os conceitos financeiros exigidos na seção 07 do case (CDI, IPCA, IMA-B, Ibovespa, retorno real, marcação a mercado em renda fixa, volatilidade e drawdown) e complementa com conceitos extras muito valorizados em entrevistas de gestoras de recursos (juros compostos com base 252, duration, Índice de Sharpe, correlação/diversificação, ETF vs índice, marcação na curva vs marcação a mercado e o que analisar antes de recomendar um ativo a um gestor).

---

## 1. Os 4 indicadores obrigatórios

### 1.1 CDI (Certificado de Depósito Interbancário)
- **O que é**: é a taxa média dos empréstimos curtíssimos (de 1 dia útil — *overnight*) feitos **entre bancos** para fecharem o caixa no fim do dia, lastreados em títulos privados. No mercado brasileiro, o CDI é o principal **benchmark (referência) da renda fixa pós-fixada** e da taxa "livre de risco" no dia a dia.
- **Quem calcula**: **B3** (antiga CETIP), todos os dias úteis.
- **Como se relaciona com a Selic**: anda praticamente colado na **taxa Selic Over** (normalmente cerca de 0,10 ponto percentual abaixo da meta da Selic). Por exemplo, se a meta da Selic está em 15,00% a.a., o CDI fica em torno de 14,90% a.a.
- **O que faz o CDI subir ou cair**: as decisões do **COPOM** (Comitê de Política Monetária do Banco Central), que se reúne a cada ~45 dias para definir a meta da Selic.
  - **Sobe** quando a inflação (ou expectativa de inflação) está alta, risco fiscal aumenta ou economia aquece demais -> BCB sobe juros para conter a inflação.
  - **Cai** quando a inflação está controlada/convergindo para a meta -> BCB corta juros para estimular a atividade econômica.
- **Como funciona o retorno**: rende juros compostos **todo dia útil** (convenção de **252 dias úteis/ano**). Como a taxa diária é sempre positiva, o CDI acumulado **nunca cai em termos nominais** (drawdown nominal = 0% e volatilidade quase zero).
  - *Pegadinha importante*: mesmo sem cair no nominal, o CDI **pode perder poder de compra (retorno real negativo)** se a inflação (IPCA) ficar acima dele — isso aconteceu em 2020–2021!

---

### 1.2 IPCA (Índice Nacional de Preços ao Consumidor Amplo)
- **O que é**: é o índice oficial de **inflação** do Brasil (usado pelo Banco Central no regime de metas de inflação). Mede a variação média de preços de uma cesta de bens e serviços (alimentação, habitação, transporte, saúde, educação etc.) consumida por famílias com renda de 1 a 40 salários mínimos em regiões metropolitanas.
- **Quem calcula**: **IBGE**, com divulgação **mensal** (geralmente por volta do dia 10 do mês seguinte).
- **O que faz o IPCA subir ou cair**:
  - **Sobe**: choques de oferta (clima afetando alimentos, alta do petróleo/combustíveis, bandeira tarifária de energia), dólar mais alto (encarece importados e commodities), excesso de demanda ou gastos públicos pressionando preços.
  - **Cai**: juros altos esfriando o consumo, queda de commodities/dólar, safras agrícolas boas, desonerações.
- **Por que o IPCA NÃO é um investimento?** *(Pergunta explícita da seção 07!)*
  - Porque o IPCA é apenas uma **régua de medição de preços** (inflação), não um ativo financeiro que você compra para gerar rendimento. Você não "compra IPCA" — você compra títulos ou ativos **atrelados** ao IPCA (como Tesouro IPCA+ / NTN-B, que compõem o IMA-B) para proteger e aumentar seu poder de compra acima dele.
- **O que é retorno real (vs retorno nominal)?**
  - **Retorno nominal**: quanto o dinheiro cresceu em reais "brutos" (ex.: R$ 100 virou R$ 115 -> +15%).
  - **Retorno real**: quanto o seu **poder de compra** realmente cresceu **descontando a inflação**.
  - **Fórmula correta (Equação de Fisher)**:
    $$R_{\text{real}} = \frac{1 + R_{\text{nominal}}}{1 + \text{IPCA}} - 1$$
  - *Por que não basta subtrair?* Porque a inflação incide tanto sobre o capital inicial quanto sobre o rendimento. Para números pequenos, `nominal - inflacao` aproxima bem; mas em acumulados de vários anos (ex.: +100% nominal e +50% de IPCA), a subtração daria +50%, quando o ganho real verdadeiro é `2,00 / 1,50 - 1 = +33,33%`.

---

### 1.3 IMA-B (Índice de Mercado ANBIMA — série B)
- **O que é**: é um índice de **renda fixa atrelada à inflação**. Ele mede o desempenho de uma carteira teórica composta por **títulos públicos federais indexados ao IPCA** — as chamadas **NTN-Bs** (conhecidas no Tesouro Direto como **Tesouro IPCA+**).
- **Quem calcula**: **ANBIMA** (Associação Brasileira das Entidades dos Mercados Financeiro e de Capitais), diariamente.
  - Variações existentes: **IMA-B** (geral, todos os vencimentos — o que usamos no case), **IMA-B 5** (vencimentos até 5 anos) e **IMA-B 5+** (vencimentos acima de 5 anos, muito mais sensível a juros).
- **Como funciona uma NTN-B**: ela paga **IPCA + uma taxa de juros real prefixada** (ex.: IPCA + 6% a.a.) se levada até o vencimento.
- **Por que um índice de renda fixa (IMA-B) pode ter meses de queda?** *(Pergunta explícita da seção 07 — uma das mais importantes da entrevista!)*
  - Por causa da **marcação a mercado** (*mark-to-market*)!
  - O IMA-B reflete o preço que os títulos valem **hoje** no mercado secundário, e não o preço "na curva" até o vencimento.
  - O preço de um título de renda fixa tem **relação inversa** com a taxa de juros do mercado:
    - Imagine que você tem uma NTN-B pagando `IPCA + 5%` por 10 anos.
    - Se hoje o mercado passa a exigir `IPCA + 7%` (por exemplo, por piora fiscal ou alta de juros), ninguém vai pagar o preço cheio pelo seu título que só paga `IPCA + 5%`. Para que ele fique atrativo a 7%, o **preço dele cai hoje** -> o IMA-B cai naquele mês!
    - O inverso também é verdadeiro: se os juros reais futuros caem de `7%` para `5%`, seu título antigo (que paga `7%`) fica valioso -> o **preço sobe forte** (ganho de capital!).
  - Quanto maior o prazo médio dos títulos (**duration**), maior é essa oscilação de preço para cada 1% de mudança na taxa de juros. Como o IMA-B inclui títulos longos (10, 20, 30 anos), ele tem volatilidade considerável — muito maior que o CDI, embora menor que o Ibovespa.

---

### 1.4 Ibovespa (Índice Bovespa)
- **O que é**: é o principal índice de **renda variável (ações)** do Brasil. Representa uma carteira teórica das ações mais negociadas e representativas da bolsa brasileira (ponderada por valor de mercado em *free float* e liquidez, rebalanceada a cada 4 meses).
- **Quem calcula**: **B3** (Brasil, Bolsa, Balcão), em tempo real durante o pregão.
- **Detalhe importante**: o Ibovespa é um índice de **retorno total** (*total return*) — isso significa que os dividendos e juros sobre capital próprio (JCP) pagos pelas empresas são reinvestidos teoricamente no próprio índice.
- **O que faz o Ibovespa subir ou cair**:
  - **Taxa de juros (Selic / juros futuros)**: juros altos prejudicam a bolsa por dois motivos — aumentam o custo de dívida das empresas e deixam a renda fixa muito atrativa (dinheiro migra de ações para CDI/títulos). Juros em queda tendem a impulsionar ações.
  - **Lucros e resultados das empresas**: especialmente setores de grande peso no índice (bancos, commodities como Petrobras e Vale, energia/utilities).
  - **Cenário macroeconômico e risco fiscal**: confiança na economia brasileira, inflação, câmbio e contas públicas.
  - **Fluxo estrangeiro e cenário global**: juros nos EUA (Fed), preço de minério de ferro e petróleo, apetite a risco em mercados emergentes.

---

## 2. Métricas de risco e retorno do case

### 2.1 Retorno acumulado (Base 100)
- **O que é**: normalizar todos os ativos para começarem valendo **100** na mesma data inicial (ex.: janeiro de 2019).
- **Para que serve**: permite comparar visualmente ativos com escalas completamente diferentes (Ibovespa em ~90.000 pontos, IMA-B em ~6.000 pontos, CDI em % diário). Se uma linha termina em `210`, significa que R$ 100 investidos no início viraram R$ 210 (+110% de retorno acumulado).

### 2.2 Volatilidade anualizada
- **O que é**: o **desvio padrão** dos retornos de um ativo, trazido para a base de 1 ano (multiplicando o desvio padrão diário por $\sqrt{252}$).
- **O que mede**: o quão "nervoso" ou disperso é o caminho do ativo em torno da sua média.
  - Volatilidade baixa (~0%–1% a.a., como o CDI): caminho suave, previsível.
  - Volatilidade moderada (~6%–10% a.a., como o IMA-B): oscilações relevantes conforme juros futuros.
  - Volatilidade alta (~20%–25% a.a., como o Ibovespa): variações fortes para cima e para baixo.
- **Limitação da volatilidade**: ela trata oscilações **para cima** e **para baixo** igualmente como "risco". Por isso ela deve ser analisada junto com o **drawdown**.

### 2.3 Drawdown e drawdown máximo
- **O que é**: a queda percentual de um ativo em relação ao **maior pico que ele já atingiu antes daquela data**.
- **Drawdown máximo (*max drawdown*)**: a **pior queda do pico ao vale** em todo o período analisado.
- **Por que gestores adoram essa métrica?**: porque ela responde à pergunta prática do investidor: *"Se eu tivesse dado o azar de entrar no pior topo e precisasse olhar minha conta no pior fundo, quanto eu teria perdido?"*
  - Exemplo clássico: em março de 2020 (COVID), o Ibovespa teve um drawdown de ~46% em questão de semanas. Mesmo que tenha se recuperado depois, muitos investidores não aguentam psicologicamente (ou financeiramente) ver quase metade do patrimônio evaporar e vendem no fundo!

---

## 3. Conceitos extras muito valorizados em uma gestora

Estes não são todos obrigatórios, mas saber explicar quando surgirem na conversa mostra interesse real pela área:

### 3.1 Retorno ajustado ao risco (Índice de Sharpe)
- Mede **quanto de retorno excedente sobre a taxa livre de risco (CDI)** um ativo entregou **por unidade de volatilidade**:
  $$\text{Sharpe} = \frac{R_{\text{ativo}} - R_{\text{CDI}}}{\sigma_{\text{ativo}}}$$
- Um ativo que rendeu 2% a mais que o CDI, mas com 25% de volatilidade, teve uma relação risco-retorno muito pior do que um ativo que rendeu 2% a mais com 5% de volatilidade.

### 3.2 Duration (em renda fixa)
- É o prazo médio ponderado dos fluxos de pagamento de um título. Na prática, indica a **sensibilidade do preço do título a variações na taxa de juros**: uma duration de 7 anos significa que, aproximadamente, se os juros reais subirem 1 ponto percentual, o preço do título cai ~7% (e vice-versa). Explica por que o IMA-B oscila tanto mais que o IMA-S (Tesouro Selic).

### 3.3 Marcação a mercado vs marcação na curva
- **Marcação na curva**: atualiza o valor do título todo dia pela taxa contratada na compra (dá sensação de "escadinha" sem queda, mas esconde quanto o título realmente vale se você precisar vender hoje).
- **Marcação a mercado**: atualiza pelo preço real de negociação hoje. Fundos de investimento e o IMA-B usam marcação a mercado para garantir justiça entre cotistas que entram e saem em dias diferentes.

### 3.4 Correlação e diversificação
- Ativos não andam sempre juntos. Combinar ativos com baixa correlação (ou correlação negativa em certos cenários) pode **reduzir a volatilidade total da carteira** sem sacrificar proporcionalmente o retorno.

### 3.5 Índice vs ETF (mencionado na seção 05 do PDF)
- **Índice** (ex.: Ibovespa, IMA-B): é uma carteira **teórica** — não dá para comprar diretamente, não tem taxa de administração nem custo operacional.
- **ETF** (ex.: `BOVA11` para Ibovespa, `IMAB11` para IMA-B): é um **fundo negociado em bolsa** que tenta replicar o índice. Na prática, o retorno do ETF difere levemente do índice por causa de: **taxa de administração**, **custos de corretagem/rebalanceamento**, **tracking error** (erro de aderência) e questões tributárias.

### 3.6 Outros indicadores opcionais citados no PDF
- **Selic**: taxa básica de juros da economia (definida pelo COPOM).
- **Dólar (PTAX)**: taxa de câmbio oficial de referência calculada pelo Banco Central (média de 4 janelas ao longo do dia). Funciona muitas vezes como proteção (*hedge*) em crises locais.
- **IMA-S**: índice da ANBIMA para títulos públicos pós-fixados (LFT / Tesouro Selic) — volatilidade quase nula, parecido com CDI.
- **IRF-M**: índice da ANBIMA para títulos públicos **prefixados** (LTN e NTN-F) — também sofre marcação a mercado, mas atrelado a juros nominais (não tem proteção direta contra inflação como o IMA-B).

---

## 4. O que um gestor olha além do retorno antes de recomendar um ativo

Se perguntarem na entrevista *"Qual você recomendaria para um cliente?"*, a resposta madura é **"depende do perfil e do objetivo — retorno histórico isolado nunca basta"**, citando:
1. **Risco (volatilidade e drawdown)**: o investidor aguenta uma queda de 45% (Ibovespa) ou 10–15% (IMA-B) sem resgatar no pânico?
2. **Horizonte de investimento**: dinheiro para 6 meses não pode ir para Ibovespa nem IMA-B longo; vai para CDI/liquidez. Dinheiro para 10+ anos tolera volatilidade para buscar retorno real maior.
3. **Liquidez**: em quantos dias o dinheiro volta para a conta (`D+0`, `D+1`, `D+2`, `D+30`)?
4. **Correlação com a carteira atual**: esse ativo diversifica ou concentra ainda mais o mesmo risco?
5. **Tributação e custos**: IR regressivo na renda fixa (22,5% a 15%), IOF abaixo de 30 dias, come-cotas em fundos abertos, IR em ações/ETFs, taxas de administração.
6. **Cenário prospectivo (olhar para frente, não só retrovisor)**: o período 2019–2026 teve juros reais historicamente muito altos no Brasil, o que favoreceu enormemente o CDI. Em um ciclo futuro de queda de juros, ativos de duration longa (IMA-B) e bolsa (Ibovespa) tendem a se comportar de forma muito diferente do passado recente.
