# Sugestões e aprendizados técnicos com a IA

## Resumo da nota

Esta nota registra sugestões práticas de engenharia de software e boas práticas que surgiram durante a colaboração com a IA neste projeto — incluindo escolha de bibliotecas portáveis/de fácil execução (sem dependências nativas pesadas), critério profissional para comentários no código e detalhes práticos de TypeScript/Node.js. Serve tanto como referência de estudo quanto como insumo para a conversa sobre aprendizado na entrevista (seção 08 do PDF).

---

## 1. Bibliotecas de fácil execução e portabilidade (o que eu não sabia antes)

Ao desenvolver em Node.js/TypeScript para outra pessoa clonar e rodar em qualquer sistema operacional (Linux, macOS, Windows) e versão de Node (`>= 20`), algumas bibliotecas populares escondem **dependências nativas** que quebram o `npm install`:

- **Gráficos: `echarts` (SSR SVG) + `sharp` em vez de `chartjs-node-canvas`**
  - `chartjs-node-canvas` depende de `node-canvas`, que exige bibliotecas gráficas C++ do sistema operacional (Cairo/Pango).
  - `echarts` em modo SSR gera SVG puramente em JavaScript (sem navegador), e `sharp` converte SVG para PNG usando binários pré-compilados por plataforma — 100% local e muito mais portável.
- **SQLite: `sql.js` em vez de `better-sqlite3` (ou `node:sqlite`)**
  - `better-sqlite3` é um addon nativo em C++ que pode exigir `node-gyp`, compilador C++ e Python em versões novas do Node (como Node 26).
  - `node:sqlite` é nativo, mas só existe a partir do Node 22.5+ (quebraria se o avaliador usar Node 20 LTS).
  - `sql.js` roda SQLite em WebAssembly puro: zero compilação nativa, gera arquivos `.db` padrão SQLite e funciona em qualquer versão do Node e qualquer SO.
- **Scraping: `fetch` nativo + `cheerio` em vez de Playwright/Puppeteer (Chromium)**
  - Ferramentas de navegador headless baixam ~300 MB de Chromium e exigem bibliotecas gráficas do SO.
  - Sempre que o site entregar dados via HTML estático, formulário HTTP ou download de arquivo (CSV/XLS), `fetch` + `cheerio` resolve em milissegundos sem navegador.
- **Execução de TypeScript: `tsx` em vez de `ts-node`**
  - `tsx` (baseado em `esbuild`) roda arquivos `.ts` diretamente com `"type": "module"` (ESM) sem erros de configuração comuns no `ts-node`.

---

## 2. Comentários no código: explicar o "por quê", não o "o quê"

- **Evitar** comentários redundantes que apenas repetem o que o código já expressa (ex.: `// multiplica por 100` em cima de `valor * 100`).
- **Usar** comentários curtos e cirúrgicos apenas onde existe uma **decisão não óbvia**, **regra de domínio financeiro** ou **pegadinha externa**, por exemplo:
  - Equação de Fisher para retorno real (por que não usar subtração simples);
  - convenção brasileira de `252` dias úteis para anualizar volatilidade;
  - filtro exato `=== 'IMA-B'` para não misturar com `IMA-B 5` e `IMA-B 5+`;
  - limite de janela temporal da API do BCB SGS (fatiamento em blocos);
  - uso de `Date.UTC` e strings `YYYY-MM-DD` para evitar bugs de fuso horário;
  - uso de `path.resolve` e verificação de `isMain` para portabilidade entre SOs.

---

## 3. Outras práticas de engenharia aprendidas no setup

- **Context engineering (`AGENTS.md` + `.agents/skills/`)**: em vez de repetir regras em todo prompt, documentar invariantes do projeto no `AGENTS.md` e procedimentos sob demanda em skills (usando *progressive disclosure*).
- **Conventional Commits em PT-BR com commits pequenos e incrementais**: manter histórico legível por funcionalidade e nunca usar `git add .` cego.
- **TypeScript 6 e `"types": ["node"]`**: o TypeScript 6 não carrega mais `@types/*` automaticamente sem declarar `"types": ["node"]` no `tsconfig.json` — validado imediatamente pelo `npm run typecheck`.
- **Padrão `isMain` portável em ESM**: comparar `path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)` permite que o mesmo arquivo funcione tanto importado pelo orquestrador (`src/index.ts`) quanto rodado diretamente (`npm run coleta:api`) em Linux, macOS e Windows.
