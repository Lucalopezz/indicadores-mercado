# Plano 01: setup do projeto TypeScript

## Resumo da nota

Esta nota detalha a configuração inicial do repositório em TypeScript: estrutura de pastas alinhada ao enunciado do case, configuração do `package.json` e `tsconfig.json`, escolha do executor (`tsx`), scripts de comando único (`npm run pipeline`), controle de versão com Git (commits incrementais e `.gitignore`) e boas práticas de portabilidade para que o avaliador consiga clonar e rodar o projeto sem atritos em qualquer sistema operacional.

---

## 1. Objetivo deste passo

Montar a fundação do projeto antes de escrever qualquer lógica de coleta ou análise. Uma boa fundação garante:
- código organizado exatamente como uma pessoa avaliadora espera encontrar;
- execução simples com **um único comando** (requisito explícito da seção 04 do PDF);
- compatibilidade entre Linux, macOS e Windows;
- histórico de Git limpo desde o primeiro commit.

---

## 2. Estrutura de pastas planejada

O PDF sugere uma estrutura de referência. Adaptando para TypeScript, ficamos com:

```text
Projeto_Multiplica/
├── .gitignore
├── package.json
├── package-lock.json        # (ou pnpm-lock.yaml) garante mesmas versões no clone
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts             # orquestrador: roda coleta API -> scraping -> análise
│   ├── armazenamento.ts     # conexão SQLite, criação de tabelas e upsert idempotente
│   ├── coleta_api.ts        # coleta de CDI e IPCA (BCB SGS) + Ibovespa
│   ├── coleta_scraping.ts   # coleta do IMA-B (ANBIMA) sem API pronta
│   ├── analise.ts           # alinhamento de séries, métricas de risco/retorno e gráficos
│   └── types.ts             # tipos TypeScript compartilhados (Cotacao, Serie, Metricas)
├── data/
│   └── indicadores.db       # banco SQLite local (gerado pelo pipeline)
├── output/
│   ├── retorno_nominal_base100.png
│   ├── retorno_real_base100.png
│   ├── tabela_retorno_anual.md   # ou .json / impresso no terminal e colado no README
│   └── resumo_metricas.json      # volatilidade, drawdown e retornos calculados
└── notes/                   # IGNORADA pelo Git (PDF da empresa, estudos e planos)
```

### Por que separar `src/index.ts` dos módulos?
- Permite rodar o **pipeline completo** com `npm run pipeline`.
- Permite também rodar **etapas isoladas** durante o desenvolvimento e na entrevista (por exemplo, `npm run coleta:api`, `npm run coleta:scraping`, `npm run analise`), o que é excelente se o entrevistador pedir uma alteração só na análise sem precisar baixar tudo de novo.

---

## 3. Configuração do `package.json`

Principais pontos que vamos configurar:

- **`"type": "module"`**: usa ES Modules (`import`/`export`), padrão moderno do TypeScript e Node.js.
- **`"engines": { "node": ">=20.0.0" }`**: documenta claramente qual versão mínima do Node o projeto suporta.
- **Scripts previstos**:
  - `pipeline`: executa `tsx src/index.ts` (comando único exigido no README).
  - `coleta:api`: executa `tsx src/coleta_api.ts`.
  - `coleta:scraping`: executa `tsx src/coleta_scraping.ts`.
  - `analise`: executa `tsx src/analise.ts`.
  - `typecheck`: executa `tsc --noEmit` para garantir zero erros de tipagem.
  - `test` (opcional/extra): executa testes automatizados das funções matemáticas.

---

## 4. Configuração do `tsconfig.json`

Configurações importantes e o porquê de cada uma:

- `"target": "ES2022"` e `"module": "NodeNext"` / `"moduleResolution": "NodeNext"`: alinhado com Node moderno e `tsx`.
- `"strict": true`: liga todas as checagens rigorosas do TypeScript (evita bugs silenciosos com `undefined` ou `null`, muito comuns ao lidar com datas faltantes em séries financeiras).
- `"noUncheckedIndexedAccess": true` (opcional, mas muito útil): obriga a tratar quando um índice de array pode não existir (ex.: `serie[i - 1]`).
- `"noEmit": true`: como vamos rodar via `tsx`, o `tsc` serve como verificador de tipos sem poluir o repositório com arquivos `.js` compilados.

---

## 5. Decisões em aberto para fechar antes de codar

1. **Gerenciador de pacotes**: `npm` (vem com todo Node, zero instalação extra para o avaliador) vs `pnpm` (mais rápido localmente, mas exige `pnpm` instalado na máquina de quem clona). **Recomendação:** `npm`, pela universalidade na máquina do avaliador.
2. **Driver de SQLite**: `sql.js` (WebAssembly puro, zero compilação nativa, roda em Node 20/22/24/26 em qualquer SO) vs `node:sqlite` (nativo do Node 22.5+, zero dependência no `package.json`). **Recomendação:** `sql.js` se quisermos garantir compatibilidade com Node 20 LTS.
3. **Versionar `data/indicadores.db` no Git ou não?**
   - Se o banco for pequeno (alguns centenas de KB), deixar o pipeline recriá-lo do zero no `npm run pipeline` é mais limpo, mas também podemos avaliar se vale manter um snapshot ou só gerar ao rodar. O importante é que `output/*.png` **precisa** estar commitado porque o README exibe as imagens diretamente no GitHub.

---

## 6. Critérios de pronto (como saber que o passo 1 terminou)

- [ ] `package.json` e `tsconfig.json` criados e válidos.
- [ ] Dependências base instaladas sem erro.
- [ ] `npm run typecheck` passa sem erros.
- [ ] `npm run pipeline` roda um "hello world" / skeleton dos módulos.
- [ ] `git status` confirma que `notes/` e `node_modules/` estão ignorados.
- [ ] Primeiro commit limpo feito: ex. `chore: initial TypeScript project setup and folder structure`.

---

## 7. Possíveis perguntas na entrevista sobre esta etapa

- *"Por que você escolheu TypeScript em vez de Python para um case de dados?"*
  - Porque o enunciado prioriza domínio total do código e capacidade de alterá-lo ao vivo; TypeScript é a linguagem em que tenho mais fluência, oferece tipagem estática para evitar erros em cálculos financeiros e o ecossistema Node resolve perfeitamente coleta, SQLite e geração de gráficos locais.
- *"O que acontece se eu clonar seu repositório no meu Windows/Mac agora?"*
  - Basta ter Node instalado e rodar `npm install && npm run pipeline`. Não usamos bibliotecas com compilação C++ nativa pesada (como `node-canvas`), usamos `path.join`/`path.resolve` para caminhos portáveis e travamos versões no `package-lock.json`.
