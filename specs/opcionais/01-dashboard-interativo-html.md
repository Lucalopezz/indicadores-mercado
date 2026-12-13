# Plano opcional 01: dashboard interativo em HTML estático

## Resumo da nota

Esta nota detalha a implementação do extra de **dashboard simples** previsto na seção 05 do enunciado: geração automática de um arquivo `output/dashboard.html` pelo próprio módulo `src/analise.ts`, reutilizando **ECharts** no navegador para exibir gráficos interativos (zoom temporal, tooltip com valores exatos por data, seletor de período com recálculo dinâmico de Base 100, cards de métricas e tabelas) sem exigir Python, Streamlit ou servidor backend.

---

## 1. Objetivo e requisitos

- Gerar um dashboard interativo local em `output/dashboard.html` como parte do `npm run analise` (e, portanto, também no `npm run pipeline`).
- Funcionar offline/localmente apenas abrindo o arquivo no navegador (`file://` ou servidor estático simples), mantendo a portabilidade entre Linux, macOS e Windows.
- Não quebrar nem alterar a geração dos gráficos PNG estáticos exigidos para o `README.md` (`retorno_nominal_base100.png`, `retorno_real_base100.png` e `drawdown_historico.png`).
- Exibir:
  1. Cards de resumo (retorno nominal, retorno real pela Equação de Fisher, volatilidade anualizada e drawdown máximo de cada indicador).
  2. Gráfico interativo de retorno acumulado nominal (Base 100) com `dataZoom` (slider + zoom por arraste) e tooltip comparando todos os ativos na mesma data.
  3. Gráfico interativo de retorno acumulado real (Base 100, base mensal) com linha de referência em `100`.
  4. Gráfico interativo de drawdown histórico (*underwater*).
  5. Tabela interativa de retorno por ano-calendário e tabela de risco/retorno.
  6. Seletor de janela temporal no topo (ex.: `Todo o período`, `2020–2026`, `2022–2026`, `Últimos 12 meses`) que renormaliza todas as curvas para **Base 100** no início do recorte selecionado e recalcula os cards de retorno, volatilidade e drawdown ao vivo.

---

## 2. Arquitetura e arquivos impactados

### Estrutura modular proposta

Para manter `src/analise.ts` enxuto e legível, separar a geração do HTML em um módulo dedicado:

- **`src/dashboard.ts`** *(novo arquivo)* — função pura `gerarHtmlDashboard(dados: DadosDashboard): string` que monta o HTML/CSS/JS a partir das séries já alinhadas e métricas calculadas.
- **`src/analise.ts`** — ao final de `execAnalise()`, monta o objeto `DadosDashboard` (séries diárias Base 100, séries mensais reais Base 100, IPCA mensal e metadados do período), chama `gerarHtmlDashboard(...)` e grava `output/dashboard.html`.
- **`tests/dashboard.test.ts`** *(novo arquivo)* — testes unitários verificando que o HTML gerado contém as séries serializadas com escape seguro, os gráficos esperados e nenhuma interpolação quebrada.

### Estratégia para o ECharts no navegador (100% portável e offline)

Existem duas formas de carregar o ECharts no `dashboard.html`:
1. **Bundle local embutido a partir de `node_modules/echarts/dist/echarts.min.js`** *(recomendado para 100% offline)*:
   - `src/dashboard.ts` lê `echarts/dist/echarts.min.js` (ou copia para `output/echarts.min.js` e referencia `<script src="./echarts.min.js"></script>`).
   - **Vantagem de copiar `output/echarts.min.js`** em vez de injetar inline no HTML: mantém `dashboard.html` pequeno (~120 KB), legível para inspeção e continua funcionando 100% sem internet mesmo abrindo via `file://`.
   - **Atenção ao Git**: decidir se `output/dashboard.html` e `output/echarts.min.js` ficam gerados sob demanda (listados no `.gitignore`) ou versionados. Como `echarts.min.js` tem ~1 MB, o mais limpo é gerar no `npm run analise` ou usar CDN com fallback local, documentando claramente no `README.md`.
2. **Escape seguro do JSON embutido**:
   - Ao serializar os dados dentro de `<script id="dados-dashboard" type="application/json">`, substituir `</script` por `<\/script` (ou escapar `<` como `\u003c`) para evitar quebra sintática do HTML.

---

## 3. Funcionalidades interativas do dashboard

### 3.1 Seletor de período com recálculo dinâmico no cliente
Ao escolher uma janela (ex.: `2022-01-01` até o fim):
1. Filtra as séries diárias nominais a partir da primeira data `>= dataCorte`.
2. **Renormaliza cada série para Base 100** dividindo todos os pontos pelo valor do primeiro dia do recorte (`100 * valor[t] / valor[0]`).
3. Recalcula no próprio JS da página:
   - Retorno nominal acumulado no recorte (`ultimo / 100 - 1`);
   - Retorno real pela Equação de Fisher no recorte mensal;
   - Volatilidade anualizada (`desvio padrão amostral * Math.sqrt(252)`);
   - Drawdown máximo e curva *underwater* da janela selecionada.
4. Atualiza simultaneamente os cards e os 3 gráficos ECharts (`chart.setOption(...)`).

### 3.2 Identidade visual alinhada aos PNGs
- Reutilizar exatamente a mesma paleta acessível (`CORES` de `src/analise.ts`: CDI `#0072B2`, IMA-B `#009E73`, Ibovespa `#D55E00`, `CDI + 2% a.a.` `#64748b` tracejado).
- Layout responsivo em CSS Grid limpo (sem frameworks externos de CSS): cabeçalho com período e fontes, barra de filtros de janela, linha de cards KPI, gráficos em largura total com `tooltip: { trigger: 'axis' }` e `dataZoom`, e tabelas no rodapé.

---

## 4. Fluxo de implementação passo a passo

1. Definir a interface `DadosDashboard` (séries nominais diárias, séries reais mensais, IPCA mensal, `resumo: ResumoAnalise`).
2. Criar `src/dashboard.ts` com:
   - `serializarJsonSeguro(dados: unknown): string`;
   - `gerarHtmlDashboard(dados: DadosDashboard, caminhoScriptEcharts?: string): string`;
   - `salvarDashboard(pastaOutput: string, dados: DadosDashboard): string` (copia `echarts.min.js` ou embute conforme estratégia escolhida e grava `output/dashboard.html`).
3. Integrar `salvarDashboard(...)` ao final de `execAnalise()` em `src/analise.ts`.
4. Criar `tests/dashboard.test.ts` validando estrutura do HTML, escape de `<`, presença dos indicadores e execução de `salvarDashboard` em diretório temporário (`os.tmpdir()`).
5. Rodar `npm run typecheck`, `npm test` e `npm run analise`, abrir `output/dashboard.html` no navegador e testar todos os filtros, tooltips e zoom.
6. Documentar no `README.md` como abrir o dashboard após executar o pipeline.

---

## 5. Critérios de pronto

- [ ] `npm run analise` gera `output/dashboard.html` sem erro e sem afetar os 3 PNGs existentes.
- [ ] Dashboard abre localmente no navegador com os 3 gráficos interativos (`dataZoom` + tooltip sincronizado por data), cards e tabelas.
- [ ] Trocar o filtro de período renormaliza as curvas para Base 100 e atualiza corretamente retorno, volatilidade e drawdown.
- [ ] `npm run typecheck` e `npm test` passam sem erros.
- [ ] Commit limpo sugerido:
  - `feat: adiciona geração de dashboard HTML interativo com ECharts em output`

---

## 6. Dúvidas frequentes sobre esta etapa

- *"Por que gerar um HTML estático com ECharts em vez de usar Streamlit/Dash?"*
  - Mantém o projeto 100% em TypeScript/Node.js (sem exigir ambiente Python nem instalar outro ecossistema), funciona offline com um único comando (`npm run pipeline`) e reutiliza exatamente a mesma biblioteca de gráficos (`echarts`) dos PNGs.
- *"Como o filtro de período recalcula a Base 100 sem consultar o SQLite de novo?"*
  - Como todas as séries diárias já são índices acumulados proporcionais (fator multiplicativo), dividir qualquer subintervalo pelo seu primeiro ponto (`100 * I(t) / I(t0)`) produz exatamente a mesma curva Base 100 que recalcular desde os dados crus.
- *"Os cálculos feitos no navegador batem com os cálculos do backend (`src/analise.ts`)?"*
  - Sim: usam as mesmas fórmulas (Equação de Fisher, desvio padrão amostral × `√252` e drawdown pico-a-vale). Para o período completo, os valores nos cards coincidem com `output/resumo_metricas.json`.
