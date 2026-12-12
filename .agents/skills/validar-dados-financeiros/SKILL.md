---
name: validar-dados-financeiros
description: >-
  Executa checklist de sanidade nos dados coletados no SQLite e nas métricas
  financeiras calculadas (CDI, IPCA, IMA-B e Ibovespa). Use após rodar coleta
  por API, coleta por scraping ou o módulo de análise financeira.
---

# Skill: validar dados financeiros

Use este procedimento sempre que houver alteração ou nova execução de coleta (`src/coleta_api.ts`, `src/coleta_scraping.ts`) ou análise (`src/analise.ts`).

## 1. Integridade do banco SQLite (`data/indicadores.db`)

Verifique via consulta SQL ou script rápido:
- [ ] **Presença dos 4 indicadores obrigatórios**: `CDI`, `IPCA`, `IMA-B` e `IBOV` existem em `indicadores` e `cotacoes`.
- [ ] **Zero duplicatas**: `SELECT indicador_codigo, data, COUNT(*) FROM cotacoes GROUP BY 1, 2 HAVING COUNT(*) > 1` retorna 0 linhas.
- [ ] **Zero valores inválidos**: nenhum `valor IS NULL`, `NaN` ou negativo indevido (CDI diário >= 0, IMA-B > 0, IBOV > 0; apenas IPCA pode ter meses pontuais de deflação negativa).
- [ ] **Cobertura temporal**: todas as séries começam no máximo em janeiro de 2019 (`<= '2019-01-31'`) e vão até o dado mais recente disponível.
- [ ] **Formato de data**: todas as datas seguem estritamente `YYYY-MM-DD`.
- [ ] **Escala coerente (detecção de erro de parse BR `,` vs `.`)**:
  - CDI diário em `% a.d.`: tipicamente entre `0.005` e `0.07` (nunca `50` ou `0.00001`).
  - IPCA mensal em `% a.m.`: tipicamente entre `-1.0` e `2.0`.
  - IMA-B em pontos/índice: tipicamente na casa de milhares (ex.: `6000`–`12000`, sem saltos de 10x entre dias consecutivos).
  - Ibovespa em pontos: tipicamente entre `60000` e `200000` no período 2019–2026.

## 2. Sanidade das métricas calculadas

Confira os outputs gerados por `src/analise.ts`:
- [ ] **Base 100 inicial**: todas as séries investíveis começam exatamente em `100.00` na mesma data inicial.
- [ ] **IPCA fora do gráfico nominal**: IPCA não aparece como ativo investível no comparativo nominal; entra apenas na deflação do retorno real.
- [ ] **Retorno real (Fisher)**: validar em pelo menos 1 ponto que `1 + r_real == (1 + r_nominal) / (1 + ipca_acumulado)` (nunca subtração simples).
- [ ] **Faixas esperadas de risco (sanidade financeira)**:
  - **CDI**: volatilidade anualizada muito baixa (`< 1%`) e drawdown nominal igual a `0%`.
  - **IMA-B**: volatilidade moderada (tipicamente `~5%–10% a.a.`) e drawdown máximo relevante (ex.: `~-10% a -15%`).
  - **Ibovespa**: maior volatilidade (`~20%–28% a.a.`) e maior drawdown máximo (pico pré-COVID para vale em mar/2020 em torno de `-45% a -47%`).
- [ ] **Ano-calendário**: confirmar que o retorno do ano `Y` usa o fechamento do último dia útil de `Y-1` como base (exceto o primeiro ano da série).

## 3. Saída esperada

Reporte ao usuário uma tabela resumida com: indicador, `min(data)`, `max(data)`, quantidade de registros, retorno acumulado nominal, volatilidade anualizada, drawdown máximo e qualquer anomalia encontrada.
