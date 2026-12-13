# Plano opcional 02: indicador adicional Dólar (PTAX)

## Resumo da nota

Esta nota detalha a inclusão do **Dólar (PTAX)** — um dos indicadores opcionais listados na seção 02 do enunciado — utilizando a **API oficial do BCB SGS (série `1`)**, reaproveitando o schema normalizado do SQLite sem `ALTER TABLE`, integrando o câmbio às métricas de risco/retorno (Base 100 nominal, retorno real pela Equação de Fisher, volatilidade anualizada, drawdown máximo e tabela anual) e aos gráficos gerados em `output/`.

---

## 1. Objetivo e requisitos

- Coletar a taxa de câmbio **Dólar comercial PTAX (venda)** desde janeiro de 2019 até a data mais recente disponível pela API oficial do Banco Central (SGS).
- Persistir as cotações brutas (em `R$/USD`, unidade `indice_pontos` / preço em reais) na tabela `cotacoes` existente sob o código `'USD'`, mantendo idempotência e atualização incremental.
- Integrar o Dólar PTAX na camada de análise (`src/analise.ts`):
  - Base 100 nominal diária e Base 100 real mensal (Equação de Fisher);
  - Volatilidade anualizada (`√252`) e drawdown máximo com datas de pico e vale;
  - Linha na tabela de retorno por ano-calendário e no resumo de risco/retorno;
  - Série nos gráficos PNG (`retorno_nominal_base100.png`, `retorno_real_base100.png` e `drawdown_historico.png`).

---

## 2. Fonte de dados: BCB SGS série `1` (PTAX venda)

### Escolha da série no SGS

| Código SGS | Nome oficial no BCB | Frequência | Unidade | Observação |
| :---: | :--- | :--- | :--- | :--- |
| **`1`** | Taxa de câmbio - Livre - Dólar americano (venda) - diário (PTAX) | Diária (dias úteis BCB) | `R$ / US$` (ex.: `3.8595`) | Padrão de referência do mercado brasileiro para contratos, fundos cambiais e fechamentos contábeis. |
| `10813` | Taxa de câmbio - Livre - Dólar americano (compra) - diário (PTAX) | Diária (dias úteis BCB) | `R$ / US$` | Diferença mínima de spread (~0,0006 R$); usar a série `1` (venda) é a convenção mais comum em comparativos. |

### Particularidades técnicas da série `1`
- **Endpoint**: exatamente o mesmo já implementado em `coletarSerieBcb(1, 'Dólar PTAX', inicio, fim)`:
  `https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?formato=json&dataInicial=DD/MM/YYYY&dataFinal=DD/MM/YYYY`
- **Fatiamento em blocos de 5 anos**: já herdado automaticamente de `gerarJanelasBcb`, respeitando o limite de 10 anos do SGS.
- **Calendário**: segue os dias úteis do Banco Central (mesmo calendário do CDI), reduzindo ou eliminando a necessidade de *forward-fill* no alinhamento diário.
- **Interpretação financeira importante**:
  - A variação da PTAX mede apenas a **variação cambial pura (spot)** — não inclui juros americanos (Fed Funds / Treasuries) nem cupom cambial, nem custos de carrego. Isso deve ficar explicitado nas decisões metodológicas do `README.md`.
  - É um ativo clássico de **descorrelação / proteção (*hedge*)**: em eventos de estresse local ou global (como mar/2020 na COVID-19), costuma subir fortemente enquanto Ibovespa e IMA-B caem.

---

## 3. Arquivos impactados e alterações detalhadas

### 3.1 `src/types.ts`
- Estender o tipo literal `CodigoIndicador`:
  ```ts
  export type CodigoIndicador = 'CDI' | 'IPCA' | 'IMA-B' | 'IBOV' | 'USD';
  ```
- *(Opcional)* Se quiser distinguir preço em moeda de pontos de índice, manter `'indice_pontos'` (já tratado como série de nível em `calcularBase100Nivel`) ou adicionar `'reais'` na `UnidadeIndicador` e na constraint `CHECK` da tabela `indicadores`.
  - **Cuidado de migração SQLite**: bancos já existentes em `data/indicadores.db` têm a tabela `indicadores` criada com `CHECK (unidade IN ('taxa_percentual', 'indice_pontos'))`. Manter `'indice_pontos'` (ou documentar recriação do banco caso altere o `CHECK`) evita quebrar bancos pré-existentes sem migração!

### 3.2 `src/armazenamento.ts`
- Incluir `'USD'` em `CODIGOS_INDICADOR_VALIDOS` para que `isCodigoIndicador` aceite o novo código ao ler do SQLite.
- **Nenhuma alteração no schema das tabelas (`indicadores` / `cotacoes`)**: a modelagem normalizada em formato longo absorve o novo indicador diretamente.

### 3.3 `src/coleta_api.ts`
- Adicionar constante `CODIGO_SGS_PTAX = 1`.
- Adicionar entrada em `INDICADORES_API`:
  ```ts
  {
    metaBase: {
      codigo: 'USD',
      nome: 'Dólar Comercial PTAX (venda, fechamento diário)',
      frequencia: 'diaria',
      unidade: 'indice_pontos',
      fonte: 'BCB SGS (série 1)',
    },
    coletar: (inicio, fim) => coletarSerieBcb(CODIGO_SGS_PTAX, 'Dólar PTAX', inicio, fim),
  }
  ```
- Ganha automaticamente fatiamento de 5 anos, retry com backoff, tratamento de HTTP `404` em janelas sem pregão, atualização incremental (`buscarUltimaData('USD')`) e idempotência.

### 3.4 `src/analise.ts`
- Buscar `usdBruto = banco.buscarCotacoes('USD', dataInicioFiltro)`.
- Incluir `usdBruto` no cálculo de `dataInicioComum` e `dataFimComum`.
- Calcular:
  - `usdBase100 = calcularBase100Nivel(usdJanela)` (no calendário real do BCB);
  - `usdAlinhado = alinharComForwardFill(datasCalendario, usdBase100)` (contabilizando eventuais dias preenchidos em `resumo`);
  - `usdRealMensal = construirBase100RealMensal(usdAlinhado.alinhada, ipcaBruto)` (retorno do dólar em reais descontando a inflação brasileira pelo IPCA — Equação de Fisher);
  - Métricas (`montarMetrica('Dólar (PTAX)', usdBase100, usdRealMensal)`) e retornos anuais (`calcularRetornosAnuaisIndice(usdBase100)`).
- **Visualização (`CORES` e gráficos PNG)**:
  - Adicionar cor distinta e acessível na paleta Okabe-Ito: **Dólar (PTAX)** em roxo/magenta institucional (`#7c3aed` ou `#CC79A7`) para manter alto contraste com azul (CDI), verde (IMA-B), laranja (Ibovespa) e cinza tracejado (`CDI + 2% a.a.`).
  - Conferir visualmente os 3 PNGs gerados para garantir que a legenda com 5 itens não estoure a largura (`1280px`) nem sobreponha o título/grid (se necessário, configurar `legend` em duas linhas ou ajustar `grid.top`).
- **Sanidade financeira esperada para o Dólar PTAX (2019–2026)**:
  - Valores brutos na faixa aproximada de `R$ 3,60` a `R$ 6,50` (sem negativos, sem nulos, sem saltos de 10x).
  - Volatilidade anualizada intermediária/alta (~`14%–18% a.a.`), menor que o Ibovespa e maior que o IMA-B.
  - Em `2020`, forte alta nominal (enquanto o Ibovespa sofria drawdown de `-46,82%`), evidenciando correlação negativa em crises.

### 3.5 Testes e documentação
- Atualizar/adicionar casos em `tests/armazenamento.test.ts` (validação do código `'USD'`) e `tests/coleta_api.test.ts` (parse de cotação PTAX com 4 casas decimais).
- Atualizar `README.md` com a fonte BCB SGS série `1`, nota metodológica (variação cambial pura sem juros externos), gráficos regenerados, tabelas atualizadas e menção à descorrelação cambial nas conclusões.

---

## 4. Critérios de pronto

- [x] `npm run coleta:api` coleta e persiste `USD` (PTAX venda via API oficial BCB Olinda, escolhida sobre o espelho SGS série `1` pela maior estabilidade e resposta em chamada única) desde janeiro de 2019 até o último dia útil disponível sem duplicar em reexecução.
- [x] Auditoria no SQLite confirma `0` duplicatas, `0` nulos, `0` valores `<= 0` e escala coerente em reais (`3,6519` a `6,2086`).
- [x] `npm run analise` regenera os 3 PNGs, tabelas e dashboard HTML com `Dólar (PTAX)` sem sobreposição visual na legenda ou rótulos.
- [x] `npm run typecheck` e `npm test` passam sem erros.
- [ ] Commit limpo sugerido:
  - `feat: adiciona indicador opcional Dólar PTAX (BCB Olinda) na coleta e análise`

---

## 5. Dúvidas frequentes sobre esta etapa

- *"Por que não precisou alterar a tabela `cotacoes` no SQLite para adicionar o Dólar?"*
  - Porque o banco foi modelado em formato longo (`indicador_codigo, data, valor`). Adicionar uma nova série exige apenas incluir o novo código no domínio e inserir novas linhas, sem `ALTER TABLE`.
- *"O retorno do Dólar PTAX aqui representa investir em renda fixa americana?"*
  - Não: a PTAX mede apenas a variação cambial à vista (`R$/US$`), como segurar dólar em espécie sem remuneração. Um fundo cambial ou título do Tesouro americano (Treasury) somaria ainda os juros em dólar ao longo do período.
- *"Por que calcular o retorno real do Dólar descontando o IPCA brasileiro?"*
  - Porque o investidor analisado consome e mede poder de compra em reais no Brasil: descontar o IPCA pela Equação de Fisher mostra quanto a valorização do dólar realmente ganhou acima da inflação doméstica.
