# Resumo intuitivo de conceitos de mercado financeiro

## Resumo da nota

Esta nota sintetiza, sem jargões pesados ou fórmulas, os principais indicadores e conceitos de mercado financeiro estudados em [conceitos-mercado-financeiro.md](./conceitos-mercado-financeiro.md) e [etf-vs-indice.md](./etf-vs-indice.md), mostrando como eles se conectam no mundo real com exemplos práticos.

---

## 1. Os 4 personagens principais (quem é quem)

Imagine que você tem um dinheiro guardado e quer saber o que fazer com ele:

- **IPCA (a inflação — o "custo de vida"):** não é um investimento, é a **régua**. Mede o quanto o supermercado, o aluguel, a gasolina e o plano de saúde ficaram mais caros. Se o seu dinheiro não crescer pelo menos acima do IPCA, você está perdendo poder de compra na prática.
- **CDI (a "caixinha segura"):** é a referência da renda fixa mais segura do dia a dia (CDB 100% CDI, caixinha de banco, Tesouro Selic). Anda praticamente colado na **Selic** (taxa oficial de juros do Banco Central). Rende um pouquinho todo dia útil e nunca aparece negativo na tela.
- **IMA-B (o meio-termo "anti-inflação"):** é um índice que reúne títulos do governo que pagam **inflação + juros extras** (o famoso *Tesouro IPCA+*). A ideia é proteger o poder de compra no longo prazo. É renda fixa, mas o preço dele balança no meio do caminho.
- **Ibovespa (a "montanha-russa" das empresas):** é o termômetro das maiores empresas da bolsa brasileira (bancos, Petrobras, Vale, etc.). No longo prazo pode multiplicar bem o dinheiro, mas no curto prazo dá sustos grandes.

---

## 2. Como eles se relacionam na vida real (a engrenagem)

Esses 4 indicadores não vivem isolados — eles reagem uns aos outros como um efeito dominó:

1. **Os preços começam a subir (IPCA sobe):** tudo fica mais caro.
2. **O Banco Central freia a economia (sobe a Selic → CDI sobe junto):** para segurar os preços, os juros sobem. Deixar o dinheiro parado na "caixinha segura" (CDI) passa a pagar muito bem sem risco.
3. **Os outros ativos sentem o golpe (Ibovespa e IMA-B sofrem no curto prazo):** se o investimento seguro está pagando muito bem, menos gente quer arriscar na bolsa (Ibovespa cai) e os títulos antigos que pagavam juros menores perdem valor (IMA-B cai).
4. **Quando a inflação acalma e os juros caem:** acontece o inverso — o CDI perde atratividade e o dinheiro volta para a bolsa (Ibovespa) e para os títulos longos (IMA-B), fazendo ambos subirem forte.

---

## 3. Por que a renda fixa (IMA-B) cai se é "fixa"?

Aqui entram três conceitos que andam juntos: **marcação a mercado**, **marcação na curva** e **duration**.

Exemplo prático:
- Hoje você compra um título do governo que promete pagar **IPCA + 5% ao ano** pelos próximos 10 anos.
- No mês seguinte, a economia piora e o governo passa a oferecer títulos novos pagando **IPCA + 7% ao ano**.
- Se você precisar vender o seu título *hoje* para outra pessoa, ninguém vai pagar o preço cheio por um papel de 5% podendo comprar um novo de 7%. Para conseguir vender, você precisa dar um **desconto**.

Os três conceitos na prática:
- **Marcação a mercado:** mostra no extrato quanto o seu título vale **se você vendesse hoje** (com esse desconto ou lucro). É por isso que o IMA-B sobe e desce todo mês.
- **Marcação na curva:** ignora o preço de hoje e apenas atualiza o valor pela promessa original até o vencimento. Dá paz visual, mas esconde quanto você receberia de verdade se precisasse resgatar antes.
- **Duration:** é o "tamanho do balanço". Um título que vence em 1 ano quase não muda de preço quando os juros variam; um título de 20 anos precisa de um ajuste muito maior. Quanto maior o prazo médio (duration), mais o preço oscila.

---

## 4. Como comparamos quem foi melhor? (As métricas)

Olhar apenas "quanto rendeu" engana. Por isso os gestores usam estas réguas:

- **Base 100:** coloca todo mundo na mesma linha de largada — *"e se eu tivesse colocado R$ 100 em cada um lá no começo?"*. Permite comparar no mesmo gráfico ativos com escalas totalmente diferentes (pontos da bolsa vs taxa diária do CDI).
- **Retorno nominal vs retorno real:**
  - *Nominal* é o número que aparece na conta (R$ 100 virou R$ 110).
  - *Real* é o que esse dinheiro **compra de verdade** depois de descontar o IPCA. Se a conta subiu 10% e o custo de vida também subiu 10%, o ganho real foi zero.
- **Volatilidade:** o quão "sacolejante" é a viagem.
  - CDI = asfalto liso.
  - IMA-B = estrada de terra.
  - Ibovespa = trilha off-road.
- **Drawdown máximo:** o **maior susto da viagem** — quanto você teria perdido se tivesse dado o azar de entrar no ponto mais alto e olhado a conta no pior momento da queda (como o tombo da bolsa no início da pandemia em 2020).
- **Índice de Sharpe:** o **custo-benefício do estresse**. Responde: *"todo esse sacolejo valeu a pena para ganhar o que ganhou acima do CDI seguro?"*
- **Correlação e diversificação:** não depender de uma única aposta. Misturar ativos que não caem todos ao mesmo tempo (ex.: CDI, IMA-B, ações, dólar) deixa a carteira mais equilibrada.

---

## 5. Índice vs ETF (a receita vs o prato pronto)

- **Índice (`Ibovespa`, `IMA-B`):** é a **receita do bolo** (ou o termômetro). É uma lista teórica para acompanhar o mercado. Não dá para comprar diretamente na corretora e, por ser teórico, não tem taxa nem imposto.
- **ETF (`BOVA11`, `IMAB11`):** é o **bolo pronto na padaria**, feito seguindo aquela receita. É um fundo real negociado na bolsa como uma ação. Como existe no mundo real, cobra taxa de administração, paga custos operacionais e tem imposto — por isso o retorno dele quase sempre fica um pouco diferente do índice puro.

---

## Mapa mental rápido

> **IPCA** (inflação) manda nos juros → juros mandam no **CDI** (seguro) → juros também sacodem o preço do **IMA-B** (marcação a mercado/duration) e da bolsa (**Ibovespa**) → para comparar de forma justa, colocamos na **Base 100**, descontamos a inflação (**retorno real**) e medimos o sacolejo (**volatilidade**), o maior susto (**drawdown**) e se o estresse valeu a pena (**Sharpe**). Para investir de verdade em um índice, usa-se um **ETF**.
