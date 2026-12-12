# Plano 05: análise financeira e geração de gráficos

## Resumo da nota

Esta nota detalha o módulo `src/analise.ts`, que lê os dados do SQLite, resolve o alinhamento entre séries de frequências diferentes (CDI/IMA-B/Ibovespa diários vs IPCA mensal), calcula todas as métricas obrigatórias da seção 3.4 (Base 100 nominal, Base 100 real, tabela de retorno por ano-calendário, volatilidade anualizada e drawdown máximo) e gera os gráficos PNG localmente com **ECharts (SSR) + `sharp`** na pasta `output/`.

---

## 1. Requisitos do enunciado (seção 3.4)

No mínimo, precisamos entregar:
1. **Gráfico de retorno acumulado (Base 100)** de todos os indicadores **investíveis** (CDI, IMA-B, Ibovespa — e opcionalmente um benchmark `CDI + 2% a.a.`), começando na mesma data.
   - *Atenção*: IPCA **não** é um indicador investível (seção 07 pergunta inclusive "por que o IPCA não é um investimento"), por isso ele não entra como "ativo" no gráfico nominal, mas entra para deflacionar o gráfico real (ou pode aparecer apenas como linha de referência tracejada se explicado claramente — o mais limpo e fiel ao enunciado é mostrar apenas os investíveis no nominal e descontar o IPCA no real).
2. **Gráfico do mesmo comparativo em termos reais** (descontando a inflação — IPCA).
3. **Tabela com o retorno de cada indicador por ano-calendário** (2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026 até a data mais recente + retorno acumulado total).
4. **Volatilidade anualizada** e **drawdown máximo** (maior queda do pico ao vale) de cada indicador.
5. **Explicação clara das escolhas metodológicas** para colocar séries de frequências e formatos diferentes na mesma base.

---

## 2. O problema central: frequências e formatos diferentes

Cada indicador chega no banco em um formato e frequência diferente:

| Indicador | Frequência | Formato original | Como vira índice acumulado (Base 100)? |
| :--- | :--- | :--- | :--- |
| **CDI** | Diária (dias úteis BCB) | Taxa diária `% a.d.` (ex.: `0.043739`) | Acumulação composta: `indice[t] = indice[t-1] * (1 + taxa[t] / 100)` |
| **IMA-B** | Diária (dias úteis ANBIMA) | Número-índice (ex.: `6842.15`) | Normalização direta: `base100[t] = (valor[t] / valor[0]) * 100` |
| **Ibovespa** | Diária (pregões B3) | Pontos (ex.: `125430.5`) | Normalização direta: `base100[t] = (valor[t] / valor[0]) * 100` |
| **IPCA** | **Mensal** (IBGE) | Variação mensal `% a.m.` (ex.: `0.32`) | Acumulação mensal: `ipca_idx[m] = ipca_idx[m-1] * (1 + ipca[m] / 100)` |

### Como alinhar todas as séries na mesma base? (Decisão metodológica crucial!)

Existem **duas abordagens clássicas** — precisamos escolher uma, implementá-la de forma consistente e saber defendê-la na entrevista:

#### Abordagem recomendada (híbrida e muito limpa):
1. **Para retorno nominal, volatilidade anualizada e drawdown máximo -> Base Diária**:
   - Pegamos o **calendário de dias úteis comuns** (ou a união com *forward-fill* do último preço conhecido nos raríssimos dias em que uma bolsa fechou e o BCB abriu, ex.: feriado municipal de SP antes de virar nacional — documentando quantos dias precisaram de forward-fill!).
   - A data inicial `t0` é o primeiro dia útil comum de janeiro de 2019 (ex.: `2019-01-02`), onde todos os investíveis começam em **100,00**.
   - **Por que diária?** Porque volatilidade e drawdown calculados em dados mensais escondem quedas fortes que aconteceram dentro do mesmo mês (ex.: o crash da COVID em março de 2020 teve queda intrames muito maior que a queda de fechamento de mês!).

2. **Para o comparativo em termos reais (descontando IPCA) -> Base Mensal (fechamento de mês)**:
   - O IPCA só existe em frequência **mensal** (um número por mês fechado).
   - Para descontar o IPCA sem inventar inflação diária artificial (ou explicar se interpolar), pegamos o **último dia útil de cada mês** de CDI, IMA-B e Ibovespa — até o último mês em que o IPCA já foi divulgado!
   - Em cada mês `m`, calculamos o fator acumulado do ativo e o fator acumulado do IPCA desde o início:
     $$\text{Base 100 Real}(m) = 100 \times \frac{\text{Fator Nominal}(m)}{\text{Fator IPCA}(m)}$$
   - **Alternativa (IPCA pro-rata diário)**: distribuir o IPCA do mês igualmente pelos dias úteis do mês `(1 + ipca_m)^(1 / n_dias_uteis) - 1`. Funciona, mas cria uma "inflação diária sintética". A abordagem **mensal** para o gráfico real é a mais honesta metodologicamente e a mais fácil de defender para um gestor!

---

## 3. Fórmulas matemáticas exatas (em TypeScript puro)

### 3.1 Retorno acumulado (Base 100)
- Para séries em **nível/pontos** (IMA-B, Ibovespa):
  $$I_t = 100 \times \frac{P_t}{P_0}$$
- Para séries em **taxa percentual** (CDI):
  $$I_0 = 100, \quad I_t = I_{t-1} \times \left(1 + \frac{r_t}{100}\right)$$
- Retorno percentual total no período:
  $$R_{\text{total}} = \left(\frac{I_{\text{final}}}{100} - 1\right) \times 100\%$$

### 3.2 Retorno real (Equação de Fisher)
Nunca é `retorno_nominal - inflacao`! A fórmula correta é multiplicativa:
$$R_{\text{real}} = \frac{1 + R_{\text{nominal}}}{1 + \text{IPCA}} - 1$$
*Exemplo intuitivo para a entrevista*: se um ativo rendeu +10% e a inflação foi +10%, seu ganho real é `1.10 / 1.10 - 1 = 0%`. Mas se rendeu +100% e a inflação foi +50%, a subtração errada daria +50%, enquanto o ganho real verdadeiro de poder de compra é `2.00 / 1.50 - 1 = +33,33%`.

### 3.3 Retorno por ano-calendário
Para cada ano `Y` (2019, 2020, ..., 2026):
- Para 2019 (primeiro ano): compara o último dia útil de 2019 com o primeiro dia útil de 2019 (`base = 100`).
- Para os anos seguintes (`Y >= 2020`): compara o **último dia útil do ano `Y`** com o **último dia útil do ano `Y - 1`**!
  $$R_Y = \frac{I_{\text{fim de } Y}}{I_{\text{fim de } Y-1}} - 1$$
  *(Cuidado clássico! Usar o primeiro dia de `Y` em vez do último dia de `Y-1` perde o retorno do primeiro pregão do ano!)*

### 3.4 Volatilidade anualizada
1. Calcula os retornos diários simples: $r_t = \frac{I_t}{I_{t-1}} - 1$.
2. Calcula a média $\bar{r}$ dos retornos diários.
3. Calcula o **desvio padrão amostral** ($N - 1$ no denominador):
   $$\sigma_{\text{diária}} = \sqrt{\frac{1}{N - 1} \sum_{t=1}^{N} (r_t - \bar{r})^2}$$
4. Anualiza multiplicando por $\sqrt{252}$ (convenção do mercado brasileiro: **252 dias úteis por ano**):
   $$\sigma_{\text{anual}} = \sigma_{\text{diária}} \times \sqrt{252}$$

### 3.5 Drawdown máximo (maior queda)
Percorre a série dia a dia mantendo o **maior pico visto até o momento** (`pico`):
```ts
let pico = serie[0].valor;
let maxDrawdown = 0; // valor negativo ou 0, ex: -0.4682 (-46.82%)
for (const ponto of serie) {
  if (ponto.valor > pico) pico = ponto.valor;
  const dd = (ponto.valor - pico) / pico;
  if (dd < maxDrawdown) maxDrawdown = dd;
}
```
- Além do percentual do drawdown máximo, vale guardar também a **data do pico** e a **data do vale** (e opcionalmente quantos dias levou para recuperar) — isso enriquece muito as conclusões para o gestor!

### 3.6 Extra opcional fácil de incluir: Benchmark "CDI + 2% a.a."
Na seção 05 do PDF há o extra *"Um benchmark 'CDI + 2% ao ano' no comparativo"*.
É super fácil e didático de calcular na base diária (252 dias úteis):
$$\text{taxa\_spread\_diaria} = (1 + 0{,}02)^{1/252} - 1$$
$$\text{fator\_dia} = \left(1 + \frac{\text{CDI}_t}{100}\right) \times (1 + \text{taxa\_spread\_diaria})$$

---

## 4. Geração dos gráficos com ECharts (SSR) + `sharp`

Como funciona na prática:
1. Criamos uma instância do ECharts sem DOM:
   ```ts
   const chart = echarts.init(null, null, {
     renderer: 'svg',
     ssr: true,
     width: 1200,
     height: 650,
   });
   ```
2. Passamos o `option` com:
   - fundo branco sólido (`backgroundColor: '#ffffff'`) — essencial para ficar legível tanto no tema claro quanto no tema escuro do GitHub!
   - título e subtítulo claros (ex.: *"Retorno Acumulado Nominal (Base 100 = Jan/2019)"*, com fonte e período no rodapé);
   - cores distintas e acessíveis para cada indicador (ex.: azul escuro para CDI, verde para IMA-B, laranja/vermelho para Ibovespa, cinza tracejado para CDI+2%);
   - legenda bem posicionada, grid limpo, eixo Y formatado, marcação opcional do valor final de cada linha.
3. Extraímos o SVG com `chart.renderToSVGString()` e chamamos `chart.dispose()`.
4. Convertemos o SVG para PNG de alta resolução com `sharp(Buffer.from(svg)).png().toFile(...)`.

### Gráficos planejados em `output/`
1. `retorno_nominal_base100.png` — obrigatório (item 1).
2. `retorno_real_base100.png` — obrigatório (item 2).
3. *(Opcional muito valorizado)* `drawdown_historico.png` — gráfico "underwater" mostrando as quedas ao longo do tempo (visualiza instantaneamente o risco de cada classe de ativo!).

---

## 5. Critérios de pronto

- [ ] Séries alinhadas sem `NaN`, sem buracos silenciosos e com decisão metodológica documentada.
- [ ] Cálculos validados manualmente (conferência de sanidade: CDI tem volatilidade baixíssima e drawdown 0%; Ibovespa tem volatilidade ~20-25% e drawdown ~-45% em mar/2020; IMA-B fica no meio termo).
- [ ] Imagens PNG geradas em `output/`, legíveis no tema claro e escuro.
- [ ] Tabela de retorno por ano-calendário e tabela de risco/retorno geradas automaticamente (ex.: `output/resumo_metricas.json` e `output/tabelas.md`).
- [ ] Commit limpo: `feat: implement financial analysis and ECharts PNG chart generation`.

---

## 6. Possíveis perguntas na entrevista sobre esta etapa

- *"Por que você multiplicou a volatilidade diária por `sqrt(252)`?"*
  - Porque o mercado brasileiro adota a convenção de 252 dias úteis por ano, e assumindo retornos aproximadamente independentes, a variância cresce linearmente com o tempo (`252 * var`), logo o desvio padrão cresce com a raiz quadrada do tempo (`sqrt(252)`).
- *"Por que no gráfico real você usou base mensal em vez de diária?"*
  - Porque o IPCA é divulgado apenas mensalmente; usar fechamento mensal evita inventar uma inflação diária artificial e mantém a comparação fiel à divulgação oficial do IBGE.
- *"Se eu te pedir agora ao vivo para mudar a data inicial da análise de 2019 para 2021, onde você mexeria?"*
  - Como guardamos os dados crus no SQLite e a data inicial é um parâmetro na camada de análise (`src/analise.ts`), basta alterar o filtro `dataInicio` e rodar `npm run analise`!
