# Plano 03: coleta por API (CDI, IPCA e Ibovespa)

## Resumo da nota

Esta nota detalha o módulo `src/coleta_api.ts`, responsável por coletar **CDI** e **IPCA** diretamente da API oficial do SGS do Banco Central (cumprindo o requisito 3.1) e o **Ibovespa** via fonte pública de mercado (Yahoo Finance `^BVSP`). Inclui os códigos exatos das séries, formato das respostas, pegadinhas comuns da API do BCB (como limite de janela temporal e formato de data/decimal brasileiro), tratamento de erros e estratégia de atualização incremental.

---

## 1. Requisitos do enunciado

- **Obrigatório**: pelo menos uma série deve vir de uma **API oficial** (sugestão do PDF: SGS do Banco Central, aberta e sem cadastro).
- **Indicadores que vamos coletar aqui**:
  1. **CDI** (obrigatório) — renda fixa pós-fixada.
  2. **IPCA** (obrigatório) — inflação mensal para cálculo do retorno real.
  3. **Ibovespa** (obrigatório) — renda variável (ações).
  4. *(Opcional futuro)*: Selic (série 11 ou 432) ou Dólar PTAX (série 1).
- **Período mínimo**: janeiro de 2019 até o dado mais recente disponível (coletar desde **2019-01-01** ou até antes, ex. 2015, se todas as fontes tiverem histórico confiável — vamos verificar primeiro qual é o histórico disponível do IMA-B na ANBIMA!).

---

## 2. API do SGS (Banco Central do Brasil)

### Documentação oficial e consulta de séries
- **Portal de Dados Abertos do BCB** (catálogo de datasets e especificações das APIs `bcdata.sgs`): https://dadosabertos.bcb.gov.br/
- **Sistema SGS Web (localizar séries, metadados, unidade e menu *Ajuda → Serviços automatizados*)**: https://www3.bcb.gov.br/sgspub/localizarseries/localizarSeries.do?method=prepararTelaLocalizarSeries

### Endpoint oficial
```text
https://api.bcb.gov.br/dados/serie/bcdata.sgs.{CODIGO}/dados?formato=json&dataInicial=DD/MM/YYYY&dataFinal=DD/MM/YYYY
```

Exemplos clicáveis para inspeção do retorno JSON:
- **CDI (série `12`)**: https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=01/01/2025&dataFinal=15/01/2025
- **IPCA (série `433`)**: https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/01/2025&dataFinal=31/12/2025

### Séries escolhidas e por quê

| Indicador | Código SGS | Frequência | Unidade retornada | Por que esta série? |
| :--- | :---: | :--- | :--- | :--- |
| **CDI** | `12` | Diária (dias úteis) | `% ao dia` (ex.: `0.043739`) | Permite calcular curva diária precisa, volatilidade anualizada e drawdown diário. (A série `4391` é mensal e esconderia oscilações intrames.) |
| **IPCA** | `433` | Mensal | `% ao mês` (ex.: `0.32`) | É a variação mensal oficial do IPCA publicada pelo IBGE e espelhada no BCB. |

### Formato do JSON retornado pelo BCB
```json
[
  { "data": "02/01/2019", "valor": "0.024620" },
  { "data": "03/01/2019", "valor": "0.024620" }
]
```

### Pontos de atenção da API do BCB
1. **Limite de janela de 10 anos para séries diárias**: recentemente o BCB passou a limitar requisições de séries diárias a janelas de no máximo **10 anos** por chamada (e exige `dataInicial` e `dataFinal`).
   - **Solução**: quebrar a consulta em fatias (ex.: de 5 em 5 anos) ou respeitar sempre `dataInicial` e `dataFinal` explícitos. De 2019 a 2026 dá ~7-8 anos, então cabe em uma chamada, mas fatiar em blocos de 5 anos deixa o código à prova de futuro (e permite puxar desde 2015 se quisermos).
2. **Formato da data**: o BCB usa `DD/MM/YYYY` tanto na query string quanto na resposta. Precisamos converter para `YYYY-MM-DD` antes de salvar no SQLite.
3. **Valores como string**: `"valor"` vem como string (às vezes pode vir vazio ou com vírgula em algumas séries). Precisamos sanitizar (`replace(',', '.')`), converter com `Number()` e validar `!Number.isNaN(v)`.
4. **IPCA vem com data no dia 01 do mês**: ex. `"01/01/2019"` representa a inflação acumulada de janeiro/2019 (divulgada em fevereiro). Vamos documentar isso claramente para o alinhamento na etapa de análise!
5. **Cabeçalhos e estabilidade**: enviar `User-Agent` identificável e `Accept: application/json`, além de timeout e retry simples (ex.: 3 tentativas com backoff de 1s) porque a API do BCB ocasionalmente dá timeout ou retorna 503.

---

## 3. Coleta do Ibovespa (`^BVSP`)

### Referências da fonte
- **Página histórica oficial no Yahoo Finance (`^BVSP`)**: https://finance.yahoo.com/quote/%5EBVSP/history/
- **Documentação comunitária do endpoint `v8/finance/chart`** *(o Yahoo Finance não publica documentação oficial própria para essa rota; o schema e os parâmetros são documentados pela comunidade em projetos como `yahoo-finance2`)*: https://github.com/gadicc/yahoo-finance2/blob/dev/src/modules/chart.ts

### Opções de fonte pública gratuita
1. **Yahoo Finance (`^BVSP`)** via biblioteca `yahoo-finance2` ou endpoint JSON público (`query1.finance.yahoo.com/v8/finance/chart/%5EBVSP`).
   - **Prós**: histórico longo (desde 1993), dados diários de fechamento (`close` / `adjClose`), gratuito, sem API key.
   - **Atenção**: o enunciado diz explicitamente que bibliotecas como `yfinance` (e equivalentes como `yahoo-finance2`) **podem ser usadas em outras séries, mas não contam como scraping**. Isso é perfeito porque o **IMA-B na ANBIMA** será nosso scraping!
   - **Detalhe técnico do Ibovespa**: o Ibovespa já é um **índice de retorno total** (a metodologia da B3 reinveste dividendos no próprio índice), então `close` e `adjClose` coincidem para `^BVSP`.
   - **Cuidado com `null`**: o Yahoo Finance ocasionalmente retorna dias com `close: null` (feriados brasileiros em que a bolsa estava fechada ou falhas de feed). Precisamos filtrar `valor !== null && !Number.isNaN(valor)` antes de salvar.

2. **Alternativa**: BOVA11 (ETF que replica o Ibovespa).
   - Se usássemos um ETF no lugar do índice, o PDF (seção 05) pede para explicar a diferença (taxa de administração, tracking error, liquidez). Usar diretamente `^BVSP` é mais fiel ao índice oficial.

---

## 4. Atualização incremental (extra da seção 05)

Como funciona de forma simples e limpa:
1. Antes de chamar a API de um indicador, chamamos `buscarUltimaData(codigo)` no SQLite.
2. Se o banco está vazio, `dataInicial = '2019-01-01'` (ou data inicial configurada).
3. Se já existem dados, `dataInicial = ultimaData` (ou `ultimaData + 1 dia` — pedir a partir da `ultimaData` com upsert garante que não perdemos nada e ainda atualizamos o último dia se houver revisão).
4. Se `dataInicial > hoje`, nem faz a requisição!

---

## 5. Critérios de pronto

- [ ] CDI (`série 12`) coletado de 2019 até o último dia útil disponível e salvo no SQLite.
- [ ] IPCA (`série 433`) coletado de 2019 até o último mês divulgado e salvo no SQLite.
- [ ] Ibovespa (`^BVSP`) coletado de 2019 até o último pregão disponível e salvo no SQLite.
- [ ] Log claro no terminal mostrando quantos registros foram coletados/atualizados e o período (`min(data)` a `max(data)`).
- [ ] Rodar `npm run coleta:api` duas vezes seguidas mantém exatamente a mesma contagem no banco.
- [ ] Commit limpo: `feat: implement API collection for CDI, IPCA and Ibovespa`.

---

## 6. Dúvidas frequentes sobre esta etapa

- *"Por que você usou a série 12 do BCB para o CDI e não a 4389 ou 4391?"*
  - A série 12 é a taxa diária (% a.d.), que permite compor o retorno dia a dia e calcular volatilidade/drawdown diários. A 4389 é anualizada e a 4391 é mensal.
- *"O IPCA de janeiro/2019 na série 433 aparece como `01/01/2019`. O que essa data significa?"*
  - Representa o mês de referência (inflação ocorrida durante todo o mês de janeiro/2019), não o dia 1º isoladamente.
- *"O que você fez para lidar com possíveis falhas da API do Banco Central?"*
  - Timeout, retry com pausa entre tentativas, validação de campos numéricos/nulos e fatiamento de período para respeitar o limite de janela do SGS.
