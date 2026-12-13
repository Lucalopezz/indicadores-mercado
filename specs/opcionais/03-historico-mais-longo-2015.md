# Plano opcional 03: histórico mais longo (desde 2015) com recorte configurável

## Resumo da nota

Esta nota detalha a extensão da janela histórica do pipeline para começar em **janeiro de 2015** (atendendo à observação da seção 02 do enunciado: *"Um histórico mais longo, com dados confiáveis, conta pontos"*), separando a **data inicial de coleta** (`2015-01-01` no SQLite) da **data inicial de análise** via parâmetro de CLI (`--desde=YYYY-MM-DD`), com suporte a preenchimento retroativo idempotente para bancos que já contêm dados a partir de 2019.

---

## 1. Objetivo e requisitos

- Ampliar a coleta histórica no SQLite para **desde `2015-01-01`** em todos os indicadores obrigatórios (CDI, IPCA, IMA-B e Ibovespa), mantendo 100% de idempotência.
- Confirmar cobertura contínua e confiável desde janeiro de 2015 nas três fontes:
  - **BCB SGS (CDI série `12` e IPCA série `433`)**: histórico oficial disponível desde décadas anteriores; já suporta janelas > 10 anos graças ao fatiamento em blocos de 5 anos (`gerarJanelasBcb`).
  - **ANBIMA Data (`IMAB-HISTORICO.xls`)**: planilha oficial inicia em `2003-09-16` (`5.838` linhas totais), cobrindo 2015–2026 integralmente em 1 única requisição.
  - **Yahoo Finance (`^BVSP`)**: histórico diário disponível desde 1993.
- Permitir escolher a data inicial da análise sem recoletar dados do banco:
  - Ex.: `npm run analise` (usando a janela configurada como padrão) e `npm run analise -- --desde=2015-01-01` ou `npm run analise -- --desde=2019-01-01`.
- Preservar a resposta direta à pergunta principal do enunciado (*"desde 2019"*), além de oferecer o comparativo expandido desde 2015 (capturando o ciclo completo de recessão 2015–2016, Selic a 14,25% e ciclo de cortes até 2019).

---

## 2. Ponto crítico de engenharia: coleta retroativa em banco já populado

Atualmente, `determinarDataInicialColeta(ultimaDataBanco, dataInicialPadrao)` olha apenas para `MAX(data)` (`buscarUltimaData`):
- Se o banco `data/indicadores.db` já possui registros de `2019-01-02` a `2026-12-10`, mudar `DATA_INICIAL_PADRAO` para `'2015-01-01'` **não** baixaria automaticamente `2015–2018`, porque `ultimaDataBanco` (`2026-12-10`) é maior que `'2015-01-01'`!

### Solução limpa em `src/armazenamento.ts` e nas coletas

1. **Adicionar `buscarPrimeiraData(codigo: CodigoIndicador): string | null`** em `src/armazenamento.ts`:
   ```sql
   SELECT MIN(data) AS primeira_data
   FROM cotacoes
   WHERE indicador_codigo = ?
   ```
2. **Criar função pura `determinarJanelasFaltantes(primeiraDataBanco, ultimaDataBanco, dataInicialAlvo, dataFinalAlvo)`**:
   - **Caso 1 — Banco vazio** (`primeiraDataBanco === null` ou `ultimaDataBanco === null`):
     - Retorna uma única janela: `[{ inicio: dataInicialAlvo, fim: dataFinalAlvo }]`.
   - **Caso 2 — Falta histórico anterior (*backfill* retroativo)** (`dataInicialAlvo < primeiraDataBanco` com tolerância para feriado inicial, ex.: diferença > 7 dias ou mês anterior):
     - Adiciona janela retroativa `[{ inicio: dataInicialAlvo, fim: primeiraDataBanco }]` (inclusiva para idempotência) **mais** a janela incremental `[{ inicio: ultimaDataBanco, fim: dataFinalAlvo }]`.
   - **Caso 3 — Histórico inicial já coberto**:
     - Retorna apenas a janela incremental `[{ inicio: ultimaDataBanco, fim: dataFinalAlvo }]`.
   - **Atenção ao feriado de 1º de janeiro**: se `dataInicialAlvo` é `'2015-01-01'` e `primeiraDataBanco` é `'2015-01-02'` (primeiro dia útil de 2015!), não se deve disparar backfill toda vez! Para evitar isso:
     - Comparar o mês (`dataInicialAlvo.slice(0, 7) < primeiraDataBanco.slice(0, 7)`) ou tolerar até 5 dias corridos de diferença entre `dataInicialAlvo` e `primeiraDataBanco` (já que o maior intervalo sem dia útil no início de janeiro é de 3–4 dias: feriado + fim de semana).

---

## 3. Arquivos impactados e alterações detalhadas

### 3.1 `src/armazenamento.ts`
- Adicionar método público `buscarPrimeiraData(codigo: CodigoIndicador): string | null` com TSDoc enxuto.

### 3.2 `src/coleta_api.ts` e `src/coleta_scraping.ts`
- Alterar `DATA_INICIAL_PADRAO` para `'2015-01-01'` (ou aceitar `--desde=YYYY-MM-DD` via `process.argv`).
- Substituir a checagem simples de `ultimaDataBanco` por `determinarJanelasFaltantes(primeiraDataBanco, ultimaDataBanco, dataInicialPadrao, dataFinal)`:
  - Em `coleta_api.ts`: iterar sobre as janelas faltantes (1 ou 2) e fazer `UPSERT` idempotente; o fatiamento de 5 anos (`gerarJanelasBcb`) dividirá `2015-01-01..2026-12-12` em 3 blocos limpos (`2015–2019`, `2020–2024`, `2025–2026`).
  - Em `coleta_scraping.ts`: como `IMAB-HISTORICO.xls` traz toda a série desde 2003 em 1 único download, basta baixar 1 vez quando houver qualquer janela faltante e filtrar pelos intervalos necessários.

### 3.3 `src/analise.ts`
- Adicionar parser simples de argumento CLI:
  - `lerDataInicioCli(argv: readonly string[]): string` suportando `--desde=YYYY-MM-DD` (validando formato ISO com erro amigável).
- Definir estratégia de saída em `output/`:
  - **Visão principal (`2015–2026` ou `2019–2026`)**:
    - Se a análise principal passar a ser `2015–2026`, `DATA_INICIO_ANALISE_PADRAO = '2015-01-01'` gera `retorno_nominal_base100.png`, `retorno_real_base100.png`, `drawdown_historico.png`, `tabelas.md` e `resumo_metricas.json` com 12 anos-calendário (`2015` a `2026*`).
    - Se preferir manter os arquivos padrão em `2019–2026` (alinhado à pergunta da página 1) e gerar a visão longa em paralelo, `execAnalise` pode receber um prefixo opcional (ex.: `--desde=2015-01-01 --prefixo=2015_`) ou gerar ambos os recortes (`2019–2026` e `2015–2026`) para comparação direta no `README.md`.
- **Ajustes visuais no ECharts para 12 anos (2015–2026)**:
  - Verificar espaçamento do eixo X (`interval: Math.max(1, Math.floor(datas.length / 10))`) para não amontoar rótulos.
  - Adicionar anotação macro opcional em `2016` (ex.: *Out/2016 Início cortes Selic*) junto às de *Mar/2020 COVID-19* e *Mar/2021 Ciclo alta Selic*.
  - Verificar legibilidade da tabela anual no `README.md` com 12 colunas de anos (`2015` a `2026*`).

### 3.4 Testes e validação de dados
- Em `tests/armazenamento.test.ts`: testar `buscarPrimeiraData` (banco vazio → `null`; banco populado → menor data ISO).
- Em `tests/coleta_api.test.ts`: testar `determinarJanelasFaltantes` para os 4 cenários:
  1. Banco vazio;
  2. Banco começando em `2019-01-02` com alvo `2015-01-01` (dispara backfill `2015-01-01..2019-01-02` + incremental);
  3. Banco começando em `2015-01-02` com alvo `2015-01-01` (tolerância de feriado de ano-novo → **não** dispara backfill);
  4. Reexecução idempotente sem novos dados.
- Rodar auditoria SQLite confirmando:
  - `MIN(data)` em `2015-01-02` (CDI, IMA-B, IBOV) e `2015-01-01` (IPCA);
  - `IPCA` com 143 meses (`2015-01` a `2026-11`), zero duplicatas e zero nulos;
  - Quantidade de dias com *forward-fill* no Ibovespa no período 2015–2026 documentada explicitamente.

---

## 4. Critérios de pronto

- [ ] `buscarPrimeiraData` e `determinarJanelasFaltantes` implementados e cobertos por testes unitários.
- [ ] `npm run coleta:api` e `npm run coleta:scraping` completam o backfill `2015–2018` sobre o banco existente sem duplicar `2019–2026`.
- [ ] Rodar `npm run pipeline` duas vezes seguidas mantém exatamente a mesma contagem de registros para os 4 indicadores e não refaz backfill na 2ª execução.
- [ ] `npm run analise -- --desde=2015-01-01` e `npm run analise -- --desde=2019-01-01` funcionam corretamente apenas lendo o SQLite (sem nova coleta).
- [ ] `npm run typecheck` e `npm test` passam sem erros.
- [ ] Commit limpo sugerido:
  - `feat: estende coleta histórica desde 2015 com backfill idempotente e filtro --desde`

---

## 5. Dúvidas frequentes sobre esta etapa

- *"Por que não precisamos recoletar nada ao trocar a análise de 2015 para 2019?"*
  - Porque o SQLite armazena sempre as cotações brutas na unidade original (nunca Base 100 pré-calculada). Assim, qualquer janela `[dataInicio, dataFim]` dentro do histórico coletado é recalculada sob demanda em milissegundos por `src/analise.ts`.
- *"Por que tolerar diferença de alguns dias entre `2015-01-01` e `primeiraDataBanco` (`2015-01-02`)?"*
  - Porque `1º de janeiro` é feriado nacional: a primeira cotação útil do ano sempre cai entre os dias 2 e 4 de janeiro. Sem essa tolerância, toda execução acharia que faltou `2015-01-01` e dispararia um backfill desnecessário.
- *"O que muda nos resultados financeiros ao puxar desde 2015 em vez de 2019?"*
  - O recorte passa a incluir o final da recessão de 2015–2016 (juros altos e bolsa deprimida) seguido pelo forte rali de 2016–2019 no Ibovespa e no IMA-B durante a queda da Selic de 14,25% para 4,5% — ilustrando na prática como o ponto de entrada altera significativamente o retorno acumulado de ativos de risco.
