# AGENTS.md

Instruções de engenharia e contexto deste repositório para agentes de IA.

## Objetivo do projeto

Pipeline de dados em TypeScript (Node.js) para coletar, armazenar em SQLite local e comparar indicadores do mercado financeiro brasileiro desde janeiro de 2019: **CDI**, **IPCA**, **IMA-B** e **Ibovespa**.

## Arquitetura e diretórios

- `src/index.ts` — orquestrador do pipeline completo (`coleta API -> coleta scraping -> análise`).
- `src/armazenamento.ts` — conexão SQLite local (`data/indicadores.db`), criação de schema e `UPSERT` idempotente.
- `src/coleta_api.ts` — coleta via API oficial (BCB SGS: CDI série 12, IPCA série 433) e Ibovespa (`^BVSP`).
- `src/coleta_scraping.ts` — coleta sem API pronta do IMA-B na ANBIMA (respeitando `robots.txt` e pausas).
- `src/analise.ts` — alinhamento das séries, métricas de risco/retorno e geração de gráficos PNG em `output/`.
- `src/dashboard.ts` e `src/dashboard/` — montagem e assets (`template.html`, `styles.css`, `calculos.js`, `app.js`) do dashboard HTML interativo (`output/dashboard.html`) com ECharts offline.
- `src/types.ts` — tipos TypeScript compartilhados.
- `specs/` — especificações de implementação em formato SDD leve (`specs/inicial/` e `specs/opcionais/`).
- `tests/` — testes unitários (`node:test` via `tsx`).
- `data/` — banco SQLite local (`indicadores.db`).
- `output/` — gráficos PNG e tabelas geradas para o `README.md`.

## Comandos

- `npm run pipeline` — executa o pipeline completo (coleta + análise + gráficos).
- `npm run coleta:api` — executa apenas a coleta via API.
- `npm run coleta:scraping` — executa apenas o scraping do IMA-B.
- `npm run analise` — executa apenas os cálculos e regenera gráficos/tabelas a partir do SQLite.
- `npm run typecheck` — valida tipos com `tsc --noEmit`.
- `npm test` — executa os testes unitários (`tsx --test tests`).

## Invariantes e regras de domínio (não violar)

1. **Idempotência obrigatória**: rodar qualquer coleta 2 ou mais vezes nunca pode duplicar registros (`PRIMARY KEY (indicador_codigo, data)` + `ON CONFLICT DO UPDATE`).
2. **Dados crus no banco**: armazenar os valores na unidade original (CDI em `% a.d.`, IPCA em `% a.m.`, IMA-B e Ibovespa em pontos/índice) com datas em ISO `YYYY-MM-DD`. Nunca sobrescrever cotações brutas com Base 100.
3. **Filtro exato do IMA-B**: garantir correspondência exata (`=== 'IMA-B'`) para não misturar com `IMA-B 5` ou `IMA-B 5+`.
4. **Retorno real pela Equação de Fisher**: usar `(1 + r_nominal) / (1 + ipca) - 1`, nunca subtração simples `r_nominal - ipca`.
5. **Convenção de calendário**: anualizar volatilidade diária com `sqrt(252)` (dias úteis). Alinhar séries explicitamente e documentar qualquer *forward-fill* ou recorte mensal.
6. **IPCA não é ativo investível**: usar o IPCA apenas para deflacionar retornos (gráfico real), nunca como série investível no gráfico nominal.

## Scraping ético

- Verificar `robots.txt` e termos de uso antes de acessar novas rotas.
- Usar pausas explícitas entre requisições múltiplas e enviar `User-Agent` identificável.
- Nunca burlar CAPTCHA, autenticação ou bloqueios anti-bot; documentar limitações encontradas.

## Portabilidade e qualidade de código

- Compatibilidade alvo: **Node.js >= 20** em Linux, macOS e Windows.
- Evitar dependências que exijam compilação nativa C++ (`node-canvas`, `better-sqlite3`) ou download de navegador headless (Chromium/Playwright), salvo necessidade comprovada e documentada.
- Usar `path.resolve`/`path.join` para caminhos de arquivo e `fs.mkdirSync(..., { recursive: true })` antes de gravar em `data/` ou `output/`.
- Evitar bugs de fuso horário: manipular datas como strings `YYYY-MM-DD` e usar `Date.UTC` quando precisar de aritmética de datas.
- Manter o código simples, modular, bem tipado (`strict: true`) e fácil de explicar ou alterar ao vivo.
- **Comentários no código**: não comentar o óbvio ("o quê" o código já diz); adicionar comentários curtos apenas para explicar o **"por quê"** de regras financeiras, pegadinhas de fontes externas ou decisões não óbvias (ex.: Equação de Fisher, 252 dias úteis, filtro exato `IMA-B`, fatiamento do BCB, `Date.UTC`, compatibilidade entre SOs).
- **Docblocks (TSDoc enxuto)**: usar `/** ... */` curtos (1–3 linhas) em funções e métodos **públicos/exportados** para documentar o que o tipo não expressa — contrato, unidades financeiras (ex.: `% a.d.` vs decimal), efeitos colaterais (ex.: gravação em disco, chamadas HTTP) e casos de borda. Não repetir tipos (`@param {tipo}` / `@returns {tipo}`) nem adicionar docblocks em helpers privados óbvios.

## Fluxo de trabalho com IA e Git

- **Especificação antes do código (SDD leve)**: planejar e documentar funcionalidades em `specs/` usando **1 arquivo Markdown detalhado por etapa/funcionalidade** reunindo tudo (resumo no topo, requisitos, arquitetura/decisões técnicas, critérios de pronto e dúvidas frequentes), sem dividir cada feature em múltiplos arquivos burocráticos (`spec.md` + `plan.md` + `tasks.md`).
- Antes de implementar mudanças não triviais, explicar brevemente a abordagem e o porquê das escolhas técnicas.
- Ao concluir uma funcionalidade ou alteração relevante, apresentar sempre um resumo claro explicando **o que foi alterado em cada arquivo e o porquê** (em ordem útil para revisão e aprendizado).
- Fazer commits pequenos e incrementais por funcionalidade usando **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`), sempre com mensagens curtas, claras e em **português (PT-BR)**.
- Ao concluir qualquer funcionalidade ou mudança relevante, se o usuário não tiver pedido para commitar diretamente, sugerir ao final os comandos exatos de `git add <arquivos>` e `git commit -m "<tipo>: <descrição em PT-BR>"` (evitando `git add .` cego). Se o usuário pedir para o agente commitar, seguir o mesmo padrão de Conventional Commits em PT-BR.
- Nunca commitar credenciais, `.env` ou arquivos `.pdf` do enunciado (ignorados no `.gitignore`).
- Após alterar código TypeScript, rodar `npm run typecheck` e verificar a execução real do módulo alterado antes de concluir.
- Ao gerar ou ajustar gráficos PNG, usar fundo branco sólido (`#ffffff`) para legibilidade nos temas claro e escuro do GitHub.
