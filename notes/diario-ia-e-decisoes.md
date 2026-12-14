# Diário de uso de IA e decisões técnicas

## Resumo da nota

Registro consolidado do uso de IA e das decisões arquiteturais (ADR simplificado) tomadas ao longo do desenvolvimento do case — servindo como histórico técnico que fundamenta as seções **"Decisões metodológicas e limitações conhecidas"** e **"Como usei IA"** do `README.md`.

---

## 1. Ferramentas de IA utilizadas e para quê

| Ferramenta | Para que foi usada | Observações |
| :--- | :--- | :--- |
| Chat de IA na web | Concepção inicial após leitura do enunciado: escolha de linguagem (a IA sugeriu Python, optei por TypeScript por maior domínio) e escolha de bibliotecas portáveis (`sql.js`, ECharts SSR + `sharp`) | Evitou dependências nativas C++ (`better-sqlite3`, `node-canvas`) desde o início |
| Antigravity CLI (agente no terminal) | Especificação por etapas (`specs/`, padrão SDD leve), estudo de conceitos financeiros, implementação assistida em `src/` e criação de testes unitários | Usado também como tutor para explicar decisões e revisar código passo a passo |

---

## 2. Prompts que funcionaram bem

- **Planejamento e estudo antes do código**:
  > *"Quero que antes do passo 1 você crie um arquivo para cada etapa destrinchando ao máximo com resumo no topo, uma pasta `notes/conceitos` com os conceitos financeiros e `notes/aprender` explicando todas as bibliotecas, por que usamos cada uma e questões de portabilidade/clone."*
  - **Por que funcionou bem**: estruturou o entendimento e o contrato de cada etapa antes de escrever código, evoluindo para especificações leves em `specs/`.
- **Revisão crítica de legibilidade e engenharia**:
  - Pedir a refatoração de `src/dashboard.ts` separando HTML/CSS/JS em `src/dashboard/` em vez de manter strings gigantes em ES5 dentro do `.ts`, garantindo código fácil de ler e alterar ao vivo na entrevista.

---

## 3. Erros cometidos pela IA (como foram percebidos e corrigidos)

### Erro #1 — Coleta *fail-fast* travando o pipeline quando uma API falhava
- **O que a IA fez**: implementou `execColetaApi` abortando todo o loop caso qualquer indicador falhasse na carga inicial.
- **Como foi percebido**: ao apagar `data/indicadores.db` manualmente e rodar o pipeline do zero, o BCB SGS (CDI) retornou erro `5xx` e impediu que IPCA, Ibovespa e Dólar PTAX fossem coletados.
- **Como foi corrigido**: isolamento de falhas por indicador em `src/coleta_api.ts` (`falhas.push(codigo)` + `continue` com aviso claro), permitindo salvar o restante e reexecutar o pipeline de forma idempotente quando a fonte voltar.
- **Aprendizado**: em pipelines com múltiplas fontes externas instáveis, falha parcial isolada + idempotência é muito mais resiliente que abortar tudo no primeiro erro.

### Erro #2 — Sobreposição visual nos gráficos PNG (ECharts SSR)
- **O que a IA fez**: na primeira geração de `retorno_real_base100.png` e `retorno_nominal_base100.png`, o código executou sem erros, mas `markLine` colocou `"Poder de compra inicial (100)"` sobreposto às curvas iniciais de 2019 e rotacionou os rótulos dos eventos (*Mar/2020 COVID-19* e *Mar/2021 Ciclo alta Selic*) a 90° na vertical.
- **Como foi percebido**: inspeção visual direta dos PNGs gerados em `output/`.
- **Como foi corrigido**: rótulo movido para `insideEndTop` (área livre na direita) e `rotate: 0` fixado nos marcadores de eventos.
- **Aprendizado**: saída visual nunca pode ser validada só por "o script rodou sem erro".

### Erro #3 — Suposições sobre o scraping da ANBIMA e tipagem estrita
- **O que a IA fez**: inicialmente planejou coletar o IMA-B via `cheerio` no formulário `ima-sh.asp` assumindo `.xls` binário e rótulo fixo `"IMA-B"`; além disso, nos testes do parser de planilha, tipou o parâmetro como `CellValue` sem incluir `null`.
- **Como foi percebido**: testes reais nos endpoints da ANBIMA (que mostraram 1 dia/POST em `ima-sh.asp`, magic bytes OOXML `504b0304` em `IMAB-HISTORICO.xls` e grafia `"IMA - B"` nos dados recentes) e erro `TS2345` no `npm run typecheck`.
- **Como foi corrigido**: download do arquivo histórico oficial `IMAB-HISTORICO.xls` via `read-excel-file`, filtro estrito `ehIndiceImaBExato` normalizando espaços ao redor do hífen e assinatura ampliada para `CellValue | null | undefined`.

### Erro #3 — Quebra silenciosa da geração do dashboard após formatação/lint
- **O que a IA fez**: ao formatar os arquivos do projeto (lint/Prettier), `src/dashboard/template.html` teve `{{SCRIPT_CALCULOS}}` e `{{SCRIPT_INTERFACE}}` dentro de `<script>` reformatados como blocos JS (`{ { SCRIPT_CALCULOS; } }`), quebrando a substituição de placeholders em `src/dashboard.ts` sem lançar erro.
- **Como foi percebido**: ao clonar o repositório em outra pasta e rodar o projeto do zero, `output/dashboard.html` abriu em branco (sem filtros, cards ou gráficos), pois na pasta original o HTML antigo em `output/` (ignorado no Git) ainda mascarava o problema e o teste unitário não validava os scripts inline gerados.
- **Como foi corrigido**: placeholders protegidos dentro de comentários válidos de CSS/JS (`/* {{CSS}} */`, `/* {{SCRIPT_CALCULOS}} */`, `/* {{SCRIPT_INTERFACE}} */`), validação explícita em `gerarHtmlDashboard` para lançar erro caso algum placeholder não seja encontrado e novo assert em `tests/dashboard.test.ts` compilando os `<script>` inline com `vm.Script`.
- **Aprendizado**: sempre testar a entrega em um clone limpo e nunca deixar substituições de template falharem silenciosamente.

---

## 4. O que foi feito sem IA (e por quê)

- **Validação manual da lógica, dos testes e dos dados**: revisão linha a linha das regras de negócio e dos testes unitários, além de consultas SQL diretas em `data/indicadores.db` via `sqlite3` para confirmar datas (`2019`–`2026`), escalas e ausência de duplicatas.
- **Decisões de engenharia e organização**: escolha do TypeScript, adoção de TSDoc enxuto nos métodos públicos (`AGENTS.md`), padrão de SDD leve em `specs/`, separação manual de commits incrementais e revisão final das conclusões para a entrevista.

---

## 5. Links das conversas

- O desenvolvimento principal ocorreu via CLI local (que não gera links públicos compartilháveis) e as conversas iniciais na web não foram publicadas por link aberto.

---

## 6. Registro de decisões técnicas (ADR simplificado)

| Data | Decisão | Alternativas consideradas | Motivo |
| :--- | :--- | :--- | :--- |
| 2026-12-11 | Usar TypeScript + Node.js (`>= 20`) | Python | Maior domínio pessoal da linguagem e tipagem estática (`strict: true`) |
| 2026-12-11 | Gráficos PNG com ECharts (SSR SVG) + `sharp` | `chartjs-node-canvas`, QuickChart | 100% local/offline e evita compilação nativa de Cairo/Pango (`node-canvas`) |
| 2026-12-12 | Banco SQLite com `sql.js` (WASM) | `better-sqlite3`, `node:sqlite` | Zero compilação C++ nativa e compatibilidade garantida com Node `>= 20` |
| 2026-12-12 | IMA-B via arquivo oficial `IMAB-HISTORICO.xls` (`read-excel-file`) | `ima-sh.asp` (~2.000 POSTs), Playwright/Chromium | 1 única requisição HTTP sem sobrecarregar a ANBIMA e sem baixar Chromium |
| 2026-12-13 | Dashboard em HTML estático + ECharts offline (`src/dashboard/`) | Streamlit, Dash, Power BI | Mantém 100% da stack em TypeScript/Node.js, roda offline e mantém código separado/legível |
| 2026-12-13 | Dólar PTAX via API oficial BCB Olinda | BCB SGS série `1` | Resposta em 1 chamada (~350 ms), sem limite de 10 anos e mais estável em fins de semana |
| 2026-12-13 | Especificações em `specs/` (SDD leve, 1 arquivo por etapa) | Multi-arquivo (`spec.md` + `plan.md` + `tasks.md`) | Mantém rigor de especificação antes do código sem burocracia excessiva |
