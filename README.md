# indicadores-mercado

Pipeline de dados em TypeScript (Node.js) para coletar, armazenar em SQLite local e comparar os principais indicadores do mercado financeiro brasileiro desde janeiro de 2019 — **CDI**, **IPCA**, **IMA-B** e **Ibovespa** (além dos extras **Dólar PTAX** e benchmark **CDI + 2% a.a.**) — respondendo à pergunta central:

> **Entre os indicadores analisados, qual rendeu mais desde 2019, e a que custo de risco?**

---

## Como instalar e rodar

- **Pré-requisito**: **Node.js `>= 20.0.0`** (compatível com Linux, macOS e Windows, sem dependências nativas C++ nem navegador headless).

```bash
git clone https://github.com/Lucalopezz/indicadores-mercado.git
cd indicadores-mercado
npm install
npm run pipeline
```

### Comandos disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm run pipeline` | Executa o pipeline completo em um único comando (`coleta:api` → `coleta:scraping` → `analise`) |
| `npm run coleta:api` | Coleta CDI e IPCA (BCB SGS), Dólar PTAX (BCB Olinda) e Ibovespa (`^BVSP`) com atualização incremental |
| `npm run coleta:scraping` | Coleta o IMA-B baixando e processando a planilha oficial da ANBIMA |
| `npm run analise` | Calcula as métricas financeiras a partir do SQLite e regenera gráficos PNG, tabelas e o dashboard interativo em `output/` |
| `npm run typecheck` | Valida a tipagem TypeScript estrita (`tsc --noEmit`) |
| `npm test` | Executa os 30 testes unitários (`node:test` via `tsx`, 100% offline) |

### Estrutura do repositório

```text
indicadores-mercado/
├── README.md
├── package.json
├── package-lock.json
├── tsconfig.json
├── src/
│   ├── index.ts              # Orquestrador do pipeline completo
│   ├── armazenamento.ts      # Camada SQLite (sql.js), schema e upsert idempotente
│   ├── coleta_api.ts         # Coleta via API (BCB SGS 12/433, BCB Olinda PTAX e Yahoo Finance ^BVSP)
│   ├── coleta_scraping.ts    # Coleta sem API pronta do IMA-B (planilha oficial ANBIMA)
│   ├── analise.ts            # Alinhamento, métricas financeiras e geração de gráficos PNG
│   ├── dashboard.ts          # Montagem e persistência do dashboard HTML interativo
│   ├── dashboard/            # Assets do dashboard (template.html, styles.css, calculos.js, app.js)
│   ├── types.ts              # Contratos TypeScript compartilhados
│   └── utils.ts              # Utilitários compartilhados (datas UTC/ISO, erros, retries e type guards)
├── tests/                    # Testes unitários (armazenamento, parsers e fórmulas financeiras)
├── specs/                    # Especificações de implementação por etapa
├── data/
│   └── indicadores.db        # Banco SQLite local (atualizado incrementalmente pelo pipeline)
└── output/
    ├── retorno_nominal_base100.png
    ├── retorno_real_base100.png
    ├── drawdown_historico.png
    ├── resumo_metricas.json
    └── tabelas.md
```

---

## Fontes de dados e justificativas

| Indicador | Papel | Fonte | Tipo de coleta | Frequência e unidade bruta | Por que esta fonte? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **CDI** | Renda fixa pós-fixada | BCB SGS (série `12`) | API oficial | Diária (`% a.d.`) | API oficial gratuita e sem cadastro; a série `12` é diária (permite compor curva, volatilidade e drawdown diários, ao contrário da série mensal `4391`). |
| **IPCA** | Inflação oficial (deflator) | BCB SGS (série `433`) | API oficial | Mensal (`% a.m.`) | Espelho oficial da variação mensal do IPCA divulgada pelo IBGE, no mesmo endpoint padronizado do SGS. |
| **IMA-B** | Renda fixa IPCA+ (NTN-B) | ANBIMA Data (`IMAB-HISTORICO.xls`) | Coleta sem API pronta (download automático de arquivo publicado) | Diária (número-índice) | Planilha histórica oficial publicada pela ANBIMA (botão *"Histórico (XLS)"*), conferida até a 6ª casa decimal contra o formulário clássico `ima-sh.asp`. Evita sobrecarga no servidor (~2.000 POSTs diários) obtendo toda a série em 1 única requisição. |
| **Ibovespa** | Renda variável (ações) | Yahoo Finance (`^BVSP`) | Endpoint JSON público (`fetch` nativo) | Diária (pontos) | Histórico longo e gratuito do próprio índice oficial de retorno total da B3 (dividendos já reinvestidos na metodologia do índice), sem depender de bibliotecas extras. |
| **Dólar (PTAX)** *(opcional)* | Proteção cambial (spot `R$/US$`) | BCB Olinda (PTAX venda) | API oficial | Diária (`R$/US$`) | API oficial do Banco Central dedicada à PTAX; retorna todo o período em 1 requisição sem limite de 10 anos e sem `HTTP 404` em fins de semana (mais estável que o espelho no SGS série `1`). Mede variação cambial pura (sem juros externos). |

### Referências e documentação das fontes

- **BCB Dados Abertos (documentação da API `bcdata.sgs` e catálogo de séries):** https://dadosabertos.bcb.gov.br/
- **BCB SGS Web (consulta de metadados das séries `12` e `433` e ajuda de serviços automatizados):** https://www3.bcb.gov.br/sgspub/localizarseries/localizarSeries.do?method=prepararTelaLocalizarSeries
- **BCB Olinda — API oficial do Dólar PTAX (`CotacaoDolarPeriodo`):** https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/documentacao
- **ANBIMA Data — Resultados e histórico oficial do IMA-B:** https://data.anbima.com.br/indices/IMA-B
- **Yahoo Finance — Histórico do Ibovespa (`^BVSP`):** https://finance.yahoo.com/quote/%5EBVSP/history/
- **Referência técnica comunitária do endpoint `v8/finance/chart` (`yahoo-finance2`):** https://github.com/gadicc/yahoo-finance2/blob/dev/src/modules/chart.ts

---

## Armazenamento local (SQLite)

Os dados coletados são persistidos no banco SQLite local em [`data/indicadores.db`](data/indicadores.db), gerenciado por [`src/armazenamento.ts`](src/armazenamento.ts) com `sql.js` (SQLite oficial em WebAssembly — zero compilação nativa C++ e compatível com Node `>= 20`).

### Schema do banco de dados

Modelagem normalizada em **formato longo** com duas tabelas e integridade referencial ativa (`PRAGMA foreign_keys = ON`).

#### Tabela `indicadores`

| Coluna | Tipo SQLite | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `codigo` | `TEXT` | `PRIMARY KEY` | Identificador único: `'CDI'`, `'IPCA'`, `'IMA-B'`, `'IBOV'` ou `'USD'` |
| `nome` | `TEXT` | `NOT NULL` | Nome descritivo do indicador |
| `frequencia` | `TEXT` | `NOT NULL`, `CHECK (frequencia IN ('diaria', 'mensal'))` | Periodicidade da série |
| `unidade` | `TEXT` | `NOT NULL`, `CHECK (unidade IN ('taxa_percentual', 'indice_pontos'))` | Unidade original dos valores armazenados |
| `fonte` | `TEXT` | `NOT NULL` | Origem oficial dos dados |
| `atualizado_em` | `TEXT` | `NOT NULL` | Timestamp ISO 8601 da última atualização |

#### Tabela `cotacoes`

| Coluna | Tipo SQLite | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `indicador_codigo` | `TEXT` | `NOT NULL`, `FOREIGN KEY -> indicadores(codigo) ON DELETE CASCADE` | Código do indicador |
| `data` | `TEXT` | `NOT NULL` | Data de referência em ISO `YYYY-MM-DD` |
| `valor` | `REAL` | `NOT NULL` | Valor numérico bruto na unidade original |
| — | — | `PRIMARY KEY (indicador_codigo, data)` | Chave composta que impede duplicidade e acelera consultas por indicador/data |

### Garantias de engenharia de dados

- **Idempotência (zero duplicação)**: garantida por `PRIMARY KEY (indicador_codigo, data)` + `INSERT ... ON CONFLICT(indicador_codigo, data) DO UPDATE SET valor = excluded.valor` dentro de transações atômicas (`BEGIN`/`COMMIT`/`ROLLBACK`). Rodar a coleta 2 ou mais vezes mantém a mesma contagem e absorve eventuais revisões da fonte.
- **Atualização incremental (extra)**: antes de consultar as fontes, `buscarUltimaData(codigo)` identifica a última data gravada para baixar apenas o período faltante (pedindo a partir da última data inclusiva para capturar revisões e evitar janelas vazias).
- **Dados crus no banco**: nenhuma cotação bruta é sobrescrita por Base 100 no SQLite; toda normalização e cálculo financeiro ocorre em [`src/analise.ts`](src/analise.ts), permitindo trocar a data inicial da análise sem recoletar nada.

---

## Decisões metodológicas e limitações conhecidas

### Metodologia financeira e alinhamento de séries

1. **Base 100 nominal em frequência diária (`02/01/2019` a `10/12/2026`, 1.995 dias úteis)**:
   - **CDI** e o benchmark extra **CDI + 2% a.a.** são compostos no calendário completo de dias úteis do BCB (`I(t) = I(t-1) * (1 + r(t)/100) * (1 + spread_diario)`), com spread diário equivalente `(1,02)^(1/252) - 1`. Todos os ativos iniciam em `100,00` no fechamento de `02/01/2019`.
   - **IMA-B**, **Ibovespa** e **Dólar (PTAX)** são normalizados diretamente pelo nível (`100 * P(t) / P(0)`). No caso do Dólar PTAX, o índice reflete a variação cambial à vista (`R$/US$`) sem juros americanos ou cupom cambial.
   - **IPCA fora do gráfico nominal**: o IPCA mede inflação e **não é um ativo investível**; ele entra apenas para deflacionar o comparativo real e como linha de referência na tabela anual.
   - **Feriados diferentes entre BCB/ANBIMA e B3**: nos 18 dias úteis bancários em que não houve pregão/cotação do Ibovespa, aplicamos *forward-fill* (repetição do último fechamento conhecido) apenas para plotar as curvas no mesmo eixo X diário.
2. **Volatilidade anualizada e drawdown máximo**:
   - Calculados sobre os dias úteis reais de cada ativo dentro do período comum (sem incluir os 18 dias preenchidos do Ibovespa, evitando distorcer o desvio padrão com retornos artificiais de `0%`).
   - Volatilidade calculada como desvio padrão amostral (`N - 1`) dos retornos diários simples multiplicado por `√252` (convenção brasileira de 252 dias úteis).
3. **Retorno real pela Equação de Fisher em base mensal (`02/01/2019` a `30/11/2026`, 95 meses)**:
   - Fórmula multiplicativa exata: `r_real = (1 + r_nominal) / (1 + IPCA) - 1` (nunca subtração simples).
   - Como o IPCA é divulgado apenas mensalmente pelo IBGE, o comparativo real usa os fechamentos mensais até o último mês com IPCA publicado (`Nov/2026`), evitando inventar uma inflação diária artificial.
4. **Retorno por ano-calendário**:
   - Para 2019, usa como base o ponto inicial `02/01/2019` (`100,00`). Para os anos seguintes (`2020–2026`), usa sempre o fechamento do **último dia útil do ano anterior (`Y - 1`)**, preservando o retorno do primeiro pregão de cada ano.

### Limitações e achados técnicos documentados

- **Coleta na ANBIMA (respeito a `robots.txt` e formatos)**:
  - `www.anbima.com.br/robots.txt` retorna `404` (sem restrições) e `data.anbima.com.br/robots.txt` retorna `200` permitindo `/indices`.
  - O BFF interno do portal (`data-api.prd.anbima.com.br`) retorna `401` exigindo autenticação por token — respeitado sem tentativa de contorno.
  - O formulário clássico (`ima-sh.asp`) funciona via `POST`, mas devolve apenas 1 dia por consulta (~2.000 requisições para 2019–2026). Por isso optamos pelo download automático do arquivo consolidado `IMAB-HISTORICO.xls` em 1 única requisição HTTP.
  - **Pegadinhas de formato tratadas**: apesar da extensão `.xls`, o binário da ANBIMA é internamente um `.xlsx` (OOXML/ZIP); além disso, a coluna `Índice` alterna entre `"IMA-B"` (datas antigas) e `"IMA - B"` (após migração para o ANBIMA Data). O filtro normaliza apenas espaços ao redor do hífen para garantir correspondência estrita e nunca misturar `IMA-B` com `IMA-B 5` ou `IMA-B 5+`.
- **API do BCB SGS**:
  - Impõe janela máxima de 10 anos para séries diárias → consultas fatiadas automaticamente em blocos de 5 anos com pausa entre fatias.
  - Retorna HTTP `404` (`"Value(s) not found"`) em janelas sem pregão (ex.: fins de semana na atualização incremental) → tratado explicitamente como retorno vazio.
  - Apresenta instabilidades pontuais (`HTTP 503` / lentidão), mitigadas por timeout (`AbortSignal.timeout`) e retry com backoff exponencial.
- **Defasagem de divulgação**: o IPCA de dezembro/2026 só é divulgado em janeiro, razão pela qual o comparativo real vai até `30/11/2026` enquanto o nominal vai até `10/12/2026` (último dia comum publicado para CDI, IMA-B e Ibovespa).

---

## Resultados: gráficos e tabelas

### 1. Retorno acumulado nominal (Base 100 — Jan/2019 a Dez/2026)

![Retorno acumulado nominal Base 100](output/retorno_nominal_base100.png)

### 2. Retorno acumulado real, descontando o IPCA (Base 100 — Jan/2019 a Nov/2026)

![Retorno acumulado real Base 100](output/retorno_real_base100.png)

### 3. Drawdown histórico diário (queda do pico ao vale)

![Drawdown histórico diário](output/drawdown_historico.png)

### 4. Retorno nominal por ano-calendário

| Indicador | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026* | Acumulado nominal |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **CDI** | +5,93% | +2,76% | +4,42% | +12,39% | +13,04% | +10,88% | +14,32% | +13,23% | **+107,28%** |
| **CDI + 2% a.a.** | +8,05% | +4,80% | +6,50% | +14,63% | +15,27% | +13,10% | +16,61% | +15,34% | **+142,44%** |
| **IMA-B** | +22,42% | +6,41% | -1,26% | +6,37% | +16,05% | -2,44% | +13,17% | +12,68% | **+97,51%** |
| **Ibovespa** | +27,42% | +2,88% | -12,14% | +4,97% | +21,95% | -10,36% | +33,95% | +2,76% | **+81,92%** |
| **Dólar (PTAX)** | +4,44% | +28,93% | +7,39% | -6,50% | -7,21% | +27,91% | -11,14% | +4,22% | **+48,58%** |
| **IPCA (inflação)** | +4,31% | +4,52% | +10,06% | +5,78% | +4,62% | +4,83% | +4,26% | +4,47% | **+51,63%*** |

> *\* Período parcial de 2026: investíveis até 10/12/2026; IPCA oficial divulgado até Nov/2026.*

### 5. Resumo de retorno e risco (período completo)

| Indicador | Retorno nominal | Retorno real (Fisher)* | Volatilidade anualizada | Drawdown máximo | Pico → Vale |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **CDI** | +107,28% | +36,14% | 0,26% | 0,00% | Sem queda nominal |
| **CDI + 2% a.a.** | +142,44% | +59,14% | 0,26% | 0,00% | Sem queda nominal |
| **IMA-B** | +97,51% | +29,88% | 7,03% | -12,68% | 14/02/2020 → 23/03/2020 |
| **Ibovespa** | +81,92% | +29,23% | 23,74% | -46,82% | 23/01/2020 → 23/03/2020 |
| **Dólar (PTAX)** | +48,58% | -5,16% | 14,25% | -22,23% | 14/05/2020 → 04/04/2022 |

> *\* Retorno nominal, volatilidade e drawdown cobrem 02/01/2019 a 10/12/2026 (1.995 d.u. BCB/ANBIMA; 18 dias com forward-fill no Ibovespa apenas para alinhamento do gráfico diário). Retorno real pela Equação de Fisher cobre 02/01/2019 a 30/11/2026 (95 meses de IPCA acumulado: +51,63%).*

---

## Conclusões para um gestor

Entre janeiro de 2019 e dezembro de 2026, o **CDI foi o indicador obrigatório com maior retorno acumulado e melhor relação risco-retorno**: entregou **+107,28% nominal** (**+36,14% real** até nov/2026, descontando **+51,63%** de IPCA), com **volatilidade de apenas 0,26% a.a.** e **drawdown nominal zero**. Na sequência veio o **IMA-B** (**+97,51% nominal** / **+29,88% real**), com risco intermediário (**7,03% a.a.** de volatilidade e drawdown máximo de **-12,68%**), e o **Ibovespa** (**+81,92% nominal** / **+29,23% real**), que exigiu suportar **23,74% a.a.** de volatilidade e queda de **-46,82%** no pico da pandemia. Como contraponto cambial, o **Dólar (PTAX)** acumulou **+48,58% nominal** (**-5,16% real**, perdendo da inflação por não pagar juros), com **14,25% a.a.** de volatilidade e drawdown de **-22,23%**, mas cumpriu papel clássico de proteção em estresse — subindo **+28,93%** em 2020 (COVID-19) e **+27,91%** em 2024 (quando Ibovespa caiu `-10,36%` e IMA-B `-2,44%`). O benchmark **CDI + 2% a.a.** ilustra o peso dos juros compostos sobre spreads consistentes: chegou a **+142,44% nominal** (**+59,14% real**), superando todos os ativos de risco no recorte completo.

Os resultados, porém, mudam drasticamente conforme o **regime macroeconômico**:

- **2019 (juros em queda)**: ativos de *duration* longa e risco brilharam — **Ibovespa (+27,42%)** e **IMA-B (+22,42%)** deixaram o **CDI (+5,93%)** muito para trás, beneficiados pelo fechamento das curvas de juros.
- **2020–2021 (choque COVID-19, Selic a 2% e repique inflacionário)**: em março de 2020, o Ibovespa caiu quase pela metade em dois meses (`23/01/2020 → 23/03/2020`) e o IMA-B recuou `-12,68%` por abertura abrupta de juros reais. Na sequência, com Selic na mínima histórica e IPCA em `+4,52%` (2020) e `+10,06%` (2021), o **CDI perdeu poder de compra por quase dois anos** (ficou abaixo de 100 no gráfico real entre o fim de 2020 e meados de 2022), enquanto o IMA-B permaneceu acima de 100 em termos reais durante todo o período.
- **2022–2026 (juros reais estruturalmente elevados)**: o aperto monetário elevou o CDI para a faixa de `10,9%` a `14,3% a.a.`, permitindo que ele ultrapassasse o IMA-B e o Ibovespa em acumulado com oscilação mínima. O Ibovespa alternou anos muito fortes (`+21,95%` em 2023 e `+33,95%` em 2025) com quedas expressivas (`-10,36%` em 2024 e realização forte no início de dezembro de 2026, quando caiu de `178.348` pts em `30/11` para `165.566` pts em `10/12`, explicando por que seu retorno real até nov/2026 ficou quase empatado com o IMA-B enquanto o nominal até 10/12 abriu diferença).

### O que olhar além do retorno passado antes de recomendar

1. **Horizonte e liquidez**: a marcação a mercado do IMA-B (que gerou anos negativos como `-1,26%` em 2021 e `-2,44%` em 2024) e os longos períodos *underwater* do Ibovespa punem quem precisa resgatar no curto prazo.
2. **Tolerância a drawdown e comportamento do investidor**: suportar `-46,82%` sem capitular no fundo exige mandato e perfil adequados; na prática, o risco de cauda determina se o cliente permanece investido até a recuperação.
3. **Regime prospectivo de juros**: o domínio do CDI entre 2022 e 2026 ocorreu sob juros reais excepcionalmente altos no Brasil. Em um cenário futuro de queda sustentada da Selic ou surpresa inflacionária, **IMA-B** (fechamento de juro real + proteção ao IPCA) e **Ibovespa** tendem a capturar valorização que o pós-fixado não entrega.
4. **Diversificação, custos e tributação**: em carteira real, combinar pós-fixado (caixa/liquidez), inflação longa (proteção de poder de compra) e renda variável (crescimento) reduz volatilidade via descorrelação — sempre considerando alíquotas de IR, taxas de administração/custódia e spreads de execução.

---

## Como usei IA

### 1. Ferramentas utilizadas e para quê

- **Chat de IA na web**: após a leitura do enunciado, usado na fase inicial de concepção para discutir a arquitetura do case, escolher a stack (a IA inicialmente sugeriu Python, mas optei por **TypeScript/Node.js** por ter maior domínio prático da linguagem) e selecionar bibliotecas leves e portáveis sem compilação nativa C++ (como `sql.js` em vez de `better-sqlite3`, e `echarts` SSR + `sharp` em vez de `node-canvas`).
- **Antigravity CLI (agente no terminal)**: usado como copiloto e tutor durante o desenvolvimento passo a passo — estruturando especificações em `specs/` (abordagem de *SDD leve*, com 1 arquivo detalhado por etapa antes do código), revisando conceitos financeiros (Equação de Fisher, marcação a mercado no IMA-B, convenção de 252 dias úteis), implementando os módulos em `src/` e escrevendo testes unitários com `node:test`.

### 2. Exemplo de prompt que funcionou bem

> *"Antes do passo 1, crie um planejamento separado por etapa destrinchando requisitos e decisões técnicas, uma nota explicando os conceitos financeiros do case e outra explicando todas as bibliotecas escolhidas, por que usamos cada uma e possíveis problemas de portabilidade no `git clone`."*

Pedir o mapeamento completo das decisões e conceitos **antes** de gerar código evitou escolhas frágeis de portabilidade logo na largada e permitiu acompanhar e questionar cada etapa com clareza.

### 3. Erros cometidos pela IA (como foram percebidos e corrigidos)

1. **Coleta rígida (*fail-fast*) travando todo o pipeline quando uma única API falhava**: a IA implementou `execColetaApi` assumindo que todas as APIs estariam no ar na carga inicial — qualquer falha em um indicador lançava exceção e abortava o loop antes de coletar os demais. Percebi o problema na prática ao **apagar `data/indicadores.db` e testar o pipeline do zero**: a API do CDI no BCB SGS retornou erro de servidor (`5xx`), impedindo a coleta de IPCA, Ibovespa e Dólar PTAX mesmo com suas fontes disponíveis. Corrigimos tratando falhas por indicador em [`src/coleta_api.ts`](src/coleta_api.ts) (registrando o aviso em `falhas` e seguindo com os demais indicadores), de modo que basta reexecutar o pipeline quando a fonte voltar — aproveitando a idempotência do SQLite para completar o que faltou sem duplicar nada.
2. **Sobreposição e legibilidade nos gráficos PNG (ECharts SSR)**: na primeira renderização de `retorno_real_base100.png` e `retorno_nominal_base100.png`, o código gerado executou sem nenhum erro, mas a configuração de `markLine` colocou o texto `"Poder de compra inicial (100)"` por cima das curvas iniciais de 2019 e rotacionou os rótulos dos eventos (*Mar/2020 COVID-19* e *Mar/2021 Ciclo alta Selic*) a 90° na vertical. O problema só apareceu ao **abrir e inspecionar visualmente os PNGs gerados** e foi corrigido reposicionando o rótulo para `insideEndTop` (área livre na direita) e fixando `rotate: 0` nos eventos.
3. **Suposições iniciais sobre o scraping da ANBIMA e tipagem estrita**: no planejamento inicial, a IA assumiu que o IMA-B seria extraído via `cheerio` no formulário `ima-sh.asp` e que a coluna viria sempre como `"IMA-B"` em `.xls` binário. Ao testar as respostas reais da ANBIMA, verificou-se que o formulário limita a consulta a 1 dia por `POST`, que o arquivo `IMAB-HISTORICO.xls` é internamente OOXML (`.xlsx`) e que a ANBIMA alterou a grafia para `"IMA - B"` nos dados recentes — o que exigiu adaptar o parser e o filtro estrito (`ehIndiceImaBExato`). Além disso, nos testes do parser de planilha, a IA tipou a função aceitando apenas `CellValue` sem `null`, erro capturado imediatamente pelo `npm run typecheck` (`TS2345`) e corrigido para `CellValue | null | undefined`.
3. **Duplicação de utilitários entre módulos (`DRY`)**: ao implementar cada etapa de forma isolada, a IA recriou funções utilitárias idênticas em três arquivos diferentes (`extrairMensagemErro` e `REGEX_DATA_ISO` repetidos em `armazenamento.ts`, `coleta_api.ts` e `coleta_scraping.ts`; `aguardar` e formatação/validação de data ISO em UTC duplicados entre os coletores e o banco). O problema foi identificado na revisão manual linha a linha do código e corrigido extraindo os helpers genéricos para um módulo dedicado (`src/utils.ts`), validado com `npm run typecheck` e os 29 testes unitários.
4. **Quebra silenciosa do template do dashboard após formatação/lint**: ao aplicar formatação automática (Prettier) em `src/dashboard/template.html`, os placeholders `{{SCRIPT_CALCULOS}}` e `{{SCRIPT_INTERFACE}}` dentro de `<script>` foram reescritos como blocos JavaScript (`{ { SCRIPT_CALCULOS; } }`), fazendo o `.replace()` falhar silenciosamente e gerar `output/dashboard.html` em branco. O teste original não conferia se os scripts inline tinham sido injetados e a pasta local ainda tinha o HTML antigo em disco — o bug só apareceu ao **clonar o repositório em outra pasta e rodar do zero**. Corrigido usando placeholders em comentários válidos de CSS/JS (`/* {{SCRIPT_CALCULOS}} */`), adicionando falha explícita em `src/dashboard.ts` se algum placeholder não for encontrado e reforçando `tests/dashboard.test.ts` para compilar os scripts inline via `vm.Script`.

### 4. O que preferi fazer sem IA (e por quê)

- **Validação manual da lógica, dos testes e dos dados**: em vez de confiar apenas na IA ou nos testes gerados por ela, revisei as regras linha a linha, verifiquei se os testes realmente validam o que importa e fiz consultas SQL diretas em `data/indicadores.db` via `sqlite3` para confirmar datas de 2019 a 2026, escalas e ausência de duplicatas.
- **Decisões de engenharia e organização**: definição de padrões do repositório (como usar TypeScript, adotar TSDoc enxuto nos métodos públicos no `AGENTS.md`, e separar commits pequenos e incrementais sem misturar etapas), além da revisão final das conclusões com entendimento próprio para a apresentação.

### 5. Links das conversas

- O desenvolvimento principal foi conduzido em ambiente local via CLI (que não gera links públicos compartilháveis) e as conversas iniciais na web não foram publicadas por link aberto.

---

## Dashboard interativo (extra)

Como complemento aos gráficos PNG estáticos embutidos neste `README`, o comando `npm run analise` (e `npm run pipeline`) gera automaticamente um **dashboard interativo local** em `output/dashboard.html`.

### Como abrir

```bash
npm run analise
# Linux: xdg-open output/dashboard.html
# macOS: open output/dashboard.html
# Windows: start output\dashboard.html
```

### O que ele mostra

- **Seletor de janela temporal** (*Todo o período*, *2020–2026*, *2022–2026* e *Últimos 12 meses*): ao trocar o recorte, todas as curvas são renormalizadas para **Base 100** no fechamento imediatamente anterior à data de corte, e os cards/tabelas recalculam retorno nominal, retorno real (Equação de Fisher), volatilidade anualizada (`√252` apenas sobre dias com cotação real) e drawdown máximo com datas de pico e vale.
- **Cards KPI** por indicador (CDI, `CDI + 2% a.a.`, IMA-B, Ibovespa e Dólar PTAX).
- **Três gráficos ECharts interativos** com zoom temporal (`dataZoom` por barra deslizante e scroll do mouse) e tooltips sincronizados por data:
  1. Retorno acumulado nominal (Base 100 diária).
  2. Retorno acumulado real descontando IPCA (Base 100 mensal pela Equação de Fisher, com linha de poder de compra inicial em `100`).
  3. Drawdown histórico (*underwater*).
- **Tabelas** de retorno/risco da janela selecionada e retorno nominal por ano-calendário.

### Por que foi feito assim e o que utiliza

- **HTML estático + ECharts offline em vez de Streamlit/Dash/Power BI**: mantém 100% do projeto em TypeScript/Node.js (sem exigir ambiente Python, servidor rodando em paralelo ou ferramentas proprietárias), reaproveita a própria dependência `echarts` já instalada para os PNGs e funciona totalmente offline a partir do arquivo local `output/echarts.min.js` copiado de `node_modules`.
- **Código-fonte separado e testável**: em vez de misturar HTML/CSS/JS em strings dentro do TypeScript, os arquivos ficam organizados em `src/dashboard/` (`template.html`, `styles.css`, `calculos.js` e `app.js`), montados por [`src/dashboard.ts`](src/dashboard.ts) com serialização segura do JSON embutido. O módulo de cálculos (`src/dashboard/calculos.js`) é independente do DOM e validado em [`tests/dashboard.test.ts`](tests/dashboard.test.ts) via `node:vm`, garantindo paridade numérica exata (`< 1e-12`) com o backend em `src/analise.ts`.
- **Higiene do repositório**: `output/dashboard.html` e `output/echarts.min.js` (~1,1 MB) ficam listados no `.gitignore` para serem gerados sob demanda no `npm run pipeline` / `npm run analise` sem versionar bibliotecas minificadas no Git.
