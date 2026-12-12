# Stack, bibliotecas e portabilidade (o que usamos e por quê)

## Resumo da nota

Esta nota explica cada tecnologia, biblioteca e escolha de infraestrutura do nosso projeto em TypeScript — o que cada uma faz, por que foi escolhida em vez das alternativas, se precisa de Chromium ou compilação nativa C++, e tudo o que você precisa saber sobre **portabilidade** (`git clone`, `npm install`, execução em Linux/macOS/Windows e versões diferentes de Node.js) para dominar completamente as perguntas técnicas da entrevista.

---

## 1. Visão geral da stack

Nosso objetivo é manter a stack **enxuta, moderna, 100% local e extremamente portável**: quem clonar o repositório deve rodar apenas `npm install && npm run pipeline` e tudo funcionar sem precisar instalar Python, compiladores C++, Cairo/Pango ou baixar navegadores pesados.

| Camada | Ferramenta / Biblioteca | Alternativas descartadas | Motivo principal da escolha |
| :--- | :--- | :--- | :--- |
| **Linguagem / Runtime** | TypeScript + Node.js (`>=20`) | Python, Java | Maior domínio pessoal (70% da nota é explicar e alterar o código ao vivo) + tipagem estática para evitar erros silenciosos em datas/números |
| **Executor TS** | `tsx` | `ts-node`, compilar `tsc` antes | Executa arquivos `.ts` diretamente, super rápido, zero dor de cabeça com ESM (`"type": "module"`) |
| **Requisições HTTP** | `fetch` nativo do Node | `axios`, `got` | Já vem embutido no Node 18+, zero dependência extra no `package.json` |
| **Ibovespa (dados)** | `yahoo-finance2` (ou `fetch` no endpoint público do Yahoo) | `yfinance` (Python) | Gratuito, histórico longo de `^BVSP`, sem API key |
| **Scraping HTML** | `cheerio` (e `xlsx` se a ANBIMA entregar `.xls`) | Playwright, Puppeteer | **Não precisa de Chromium!** Faz parse de HTML em memória em milissegundos |
| **Banco local** | `sql.js` *(ou `node:sqlite`)* | `better-sqlite3`, DuckDB nativo | Zero compilação C++ nativa (`node-gyp`), roda em qualquer SO e versão de Node |
| **Gráficos PNG** | `echarts` (SSR SVG) + `sharp` (SVG → PNG) | `chartjs-node-canvas`, QuickChart | 100% local/offline, qualidade profissional para gráficos financeiros, sem `node-canvas` (Cairo/Pango) |
| **Testes (opcional)** | `vitest` ou `node:test` nativo | Jest | Simples, rápido e compatível com ESM/TypeScript |

---

## 2. Explicação detalhada de cada biblioteca

### 2.1 `typescript` e `tsx`
- **O que fazem**:
  - `typescript` (`tsc`) verifica os tipos do código em tempo de desenvolvimento (`npm run typecheck`), evitando bugs clássicos de pipeline de dados (como somar `string` com `number` ou acessar uma data `undefined`).
  - `tsx` (baseado no `esbuild`) executa arquivos `.ts` diretamente no terminal (`tsx src/index.ts`), sem precisar criar uma pasta `dist/` com arquivos `.js` toda vez que alteramos o código.
- **Por que `tsx` e não `ts-node`?**: `ts-node` costuma dar erros chatos com ES Modules (`"type": "module"`) em versões novas do Node (como Node 22/26). O `tsx` funciona de primeira.

### 2.2 `fetch` nativo do Node.js
- **O que faz**: faz requisições HTTP (`GET`, `POST`, headers, `AbortSignal.timeout`) para a API do Banco Central e para o site da ANBIMA.
- **Por que não usar `axios`?**: desde o Node 18, o `fetch` é padrão nativo (baseado no `undici`). Usar `fetch` reduz dependências externas e mostra conhecimento de Node moderno.

### 2.3 `cheerio` (e a grande pergunta: precisa de Chromium?)
- **O que é o `cheerio`?**: é uma biblioteca JavaScript leve que lê uma string HTML e permite consultar elementos com seletores CSS (tipo jQuery: `$('table tr')`, `$('a[href]')`).
- **Precisa de Chromium / navegador headless (Playwright ou Puppeteer)?**
  - **Não, se o site entrega os dados no HTML ou em arquivo baixável (CSV/XLS/TXT) via HTTP!**
  - **Quando precisaria de Chromium?** Apenas quando o site é uma *Single Page Application* (SPA) que carrega os dados exclusivamente executando JavaScript complexo no navegador e não expõe nenhum formulário/arquivo/endpoint HTTP direto.
  - **Por que evitar Chromium sempre que possível?**
    1. O download do Chromium pesa **~250–350 MB** e demora no `npm install` ou exige um passo extra (`npx playwright install`).
    2. Em Linux (especialmente ambientes mínimos ou Docker), o Chromium exige várias bibliotecas gráficas do sistema operacional (`libnss3`, `libgbm1`, etc.) — o que quebra facilmente na máquina do avaliador!
    3. `fetch + cheerio` roda em **menos de 1 segundo**, consome quase zero memória e funciona em qualquer máquina.
  - **Plano de verificação**: no Passo 4, vamos inspecionar a página da ANBIMA primeiro. Se ela responder com HTML ou download de arquivo via HTTP (como a página clássica do IMA), resolvemos 100% sem Chromium!

### 2.4 Banco de dados local: `sql.js` vs `better-sqlite3` vs `node:sqlite`
Esta é uma decisão importante de portabilidade:

- **`better-sqlite3`**: é o driver mais famoso, super rápido, mas usa um **addon nativo em C++**. Se a pessoa que clonar o repo estiver numa versão muito nova do Node (como você no Node 26!) ou numa arquitetura sem binário pré-compilado, o `npm install` tenta rodar `node-gyp` + compilador C++ (`gcc`/`MSVC`) + Python — e pode falhar na máquina do avaliador.
- **`sql.js`**: é o próprio motor oficial do **SQLite compilado para WebAssembly (WASM)**.
  - **Prós**: zero compilação C++, zero dependência de SO, gera arquivos `.db` 100% padrão SQLite (que qualquer ferramenta como DBeaver ou `sqlite3` abre normalmente!), funciona igual no Node 20, 22, 24 e 26 em Linux/Mac/Windows.
  - **Contras**: carrega o banco em memória e precisa gravar o buffer em disco (`fs.writeFileSync`) ao salvar. Para o nosso volume (alguns milhares de linhas, ~150 KB), isso leva poucos milissegundos — impacto zero!
- **`node:sqlite`**: módulo nativo embutido no próprio Node.js a partir da versão `22.5+` (marcado como experimental em versões 22 e estável/disponível em 24/26).
  - **Prós**: zero pacote no `package.json`, síncrono e muito limpo.
  - **Contras**: quebra se o avaliador ainda estiver no **Node 20 LTS** (muito comum em empresas!).
- **Veredito**: **`sql.js`** é a escolha mais segura para garantir que o projeto rode no computador de qualquer avaliador (Node 20, 22, 24 ou 26).

### 2.5 Gráficos: `echarts` (SSR) + `sharp`
- **O que é o `echarts`?**: biblioteca open-source da Apache para visualização de dados (muito usada em dashboards financeiros). Ela possui um modo **SSR (Server-Side Rendering)** que gera o gráfico inteiro como uma string **SVG** puramente em JavaScript, sem navegador e sem DOM!
- **O que é o `sharp`?**: biblioteca super rápida de processamento de imagens em Node. Usamos ela apenas para converter o SVG gerado pelo ECharts em **PNG** de alta qualidade (`sharp(Buffer.from(svg)).png().toFile(...)`).
- **Por que `sharp` é mais seguro que `node-canvas` (`chartjs-node-canvas`)?**
  - O `sharp` distribui binários pré-compilados (via pacotes opcionais por plataforma no npm, como `@img/sharp-linux-x64`, `@img/sharp-darwin-arm64`, `@img/sharp-win32-x64`). Na prática, no `npm install` ele só baixa o binário pronto para o SO do avaliador, sem precisar compilar C++ nem instalar Cairo/Pango no sistema.
- **Por que não salvar só `.svg`?**
  - O GitHub até renderiza SVG, mas PNG é universal, nunca sofre problema de fonte faltante na máquina de quem está vendo o README, e funciona perfeitamente em qualquer apresentador ou relatório.

### 2.6 `yahoo-finance2` (ou `fetch` direto) para o Ibovespa
- **O que faz**: consulta o histórico diário do símbolo `^BVSP` (Ibovespa) no Yahoo Finance.
- **Observação do enunciado**: bibliotecas prontas como `yfinance` / `yahoo-finance2` são permitidas para outras séries, mas **não contam como scraping** — por isso o IMA-B na ANBIMA é o nosso scraping oficial.

---

## 3. Portabilidade: tudo o que pode quebrar no `git clone` e como evitar

Quando um entrevistador clona seu repositório no computador dele, estes são os **7 problemas mais comuns** — e como vamos blindar nosso projeto contra todos eles:

1. **Caminhos de arquivo com `/` ou `\` hardcoded** (ex.: `'data\\indicadores.db'` ou caminhos absolutos `/home/lucaslopes/...`):
   - **Solução**: usar sempre `path.resolve(process.cwd(), 'data', 'indicadores.db')` ou `new URL(..., import.meta.url)`. Funciona igual em Windows, macOS e Linux.
2. **Pastas vazias não existem no Git** (`data/` ou `output/` não criadas ainda):
   - **Solução**: o próprio código cria as pastas automaticamente com `fs.mkdirSync(dir, { recursive: true })` antes de gravar banco ou gráficos.
3. **Diferença de versão do Node.js**:
   - Você usa Node `26.13.1`, mas o entrevistador pode usar Node `20` ou `22`.
   - **Solução**: declarar `"engines": { "node": ">=20.0.0" }` no `package.json`, evitar APIs exclusivas de Node 24/26 e usar `sql.js` em vez de `node:sqlite`.
4. **Versões de pacotes diferentes instaladas depois**:
   - **Solução**: commitar o `package-lock.json` no Git para que `npm install` (ou `npm ci`) instale exatamente as mesmas versões testadas por você.
5. **Dependências nativas pesadas (C++ / Chromium)**:
   - **Solução**: nada de `node-canvas`, nada de `better-sqlite3`, nada de Playwright/Puppeteer (se a ANBIMA permitir HTTP direto).
6. **Fuso horário (Timezone) quebrando datas**:
   - Pegadinha clássica em JS! Fazer `new Date('2019-01-02')` interpreta como UTC `00:00`, que no fuso do Brasil (`UTC-3`) vira `2019-01-01 21:00` — mudando o dia da cotação!
   - **Solução**: manipular datas como **strings ISO `YYYY-MM-DD`** sempre que possível, e quando precisar de `Date`, usar UTC explicitamente (`new Date(Date.UTC(ano, mes - 1, dia))`).
7. **Fontes de sistema ao renderizar SVG → PNG com `sharp`**:
   - Se o gráfico pedir uma fonte que só existe no seu Linux/Mac, em outro SO pode renderizar com fonte estranha ou caracteres quebrados.
   - **Solução**: usar fontes genéricas seguras (`sans-serif`, `Arial, Helvetica, sans-serif`) no ECharts e testar o PNG gerado.

---

## 4. Como testar a portabilidade antes de entregar

Antes de enviar o link do GitHub para a Multiplica Capital, faça este teste rápido:
```bash
git clone <link-do-seu-repo> /tmp/teste-multiplica
cd /tmp/teste-multiplica
npm install
npm run pipeline
```
Se rodar limpo do zero, criar o banco, gerar todos os gráficos e não reclamar de nada faltando, você sabe com 100% de segurança que vai funcionar na máquina do avaliador!
