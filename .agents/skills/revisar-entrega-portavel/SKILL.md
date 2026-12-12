---
name: revisar-entrega-portavel
description: >-
  Checklist de portabilidade, idempotência, qualidade de código e higiene de
  Git antes de commitar ou finalizar a entrega do repositório no GitHub.
---

# Skill: revisar entrega portável

Execute este checklist antes de finalizar marcos importantes ou antes de enviar o link do repositório no GitHub.

## 1. Qualidade e tipagem TypeScript

- [ ] Rodar `npm run typecheck` — deve encerrar com código `0` e zero erros.
- [ ] Verificar se não há `any` desnecessário ou caminhos absolutos hardcoded (como `/home/...` ou `C:\...`).
- [ ] Confirmar uso de `path.resolve`/`path.join` e `fs.mkdirSync(..., { recursive: true })` para `data/` e `output/`.
- [ ] Confirmar manipulação segura de datas (`YYYY-MM-DD` / `Date.UTC`), sem risco de deslocamento por fuso horário local.

## 2. Idempotência e execução de ponta a ponta

- [ ] Rodar `npm run pipeline` uma primeira vez e anotar a contagem de registros por indicador no SQLite.
- [ ] Rodar `npm run pipeline` uma **segunda vez** seguida e confirmar que a contagem total de registros permanece **exatamente igual** (zero duplicação).
- [ ] Confirmar que os gráficos PNG em `output/` foram gerados com fundo branco sólido (`#ffffff`) e tamanho não nulo.

## 3. Portabilidade no `git clone`

- [ ] Verificar `package.json`: `"engines": { "node": ">=20.0.0" }`, scripts claros e ausência de dependências nativas problemáticas (`node-canvas`, `better-sqlite3`, Chromium/Playwright sem justificativa).
- [ ] Confirmar que `package-lock.json` está atualizado e rastreado pelo Git.
- [ ] *(Antes da entrega final)* Recomendar ou executar teste em clone limpo (`/tmp/teste-clone`): `npm install && npm run pipeline`.

## 4. Higiene de Git e privacidade

- [ ] Rodar `git status` e confirmar que arquivos `.pdf`, `.env`, `node_modules/` e credenciais **não** estão rastreados nem staged.
- [ ] Conferir se o `README.md` referencia apenas imagens que existem em `output/` e estão commitadas.
- [ ] Sugerir comandos exatos de `git add <arquivos>` e `git commit -m "<tipo>: <mensagem>"` seguindo Conventional Commits.
