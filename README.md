# indicadores-mercado

Pipeline de dados em TypeScript (Node.js) para coletar, armazenar em SQLite local e comparar indicadores do mercado financeiro brasileiro desde janeiro de 2019: **CDI**, **IPCA**, **IMA-B** e **Ibovespa**.

## Pré-requisitos e execução

- **Node.js `>= 20.0.0`** (Linux, macOS ou Windows)

```bash
npm install
npm run pipeline
```

### Comandos disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm run pipeline` | Executa o pipeline completo (`coleta:api` -> `coleta:scraping` -> `analise`) |
| `npm run coleta:api` | Executa apenas a coleta via API (CDI, IPCA e Ibovespa) |
| `npm run coleta:scraping` | Executa apenas o scraping do IMA-B (ANBIMA) |
| `npm run analise` | Executa apenas os cálculos financeiros e regenera gráficos/tabelas |
| `npm run typecheck` | Valida a tipagem TypeScript (`tsc --noEmit`) |
| `npm test` | Executa os testes unitários (`node:test` via `tsx`) |

---

## Armazenamento local (SQLite)

Os dados coletados são persistidos em um banco SQLite local em `data/indicadores.db`, gerenciado pelo módulo [`src/armazenamento.ts`](src/armazenamento.ts) com `sql.js` (SQLite oficial em WebAssembly, sem compilação nativa C++ e compatível com Node `>= 20`).

### Schema do banco de dados

O banco adota uma modelagem normalizada em **formato longo** com duas tabelas e chaves estrangeiras habilitadas (`PRAGMA foreign_keys = ON`).

#### Tabela `indicadores`

Armazena os metadados descritivos de cada série histórica coletada.

| Coluna | Tipo SQLite | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `codigo` | `TEXT` | `PRIMARY KEY` | Identificador único: `'CDI'`, `'IPCA'`, `'IMA-B'` ou `'IBOV'` |
| `nome` | `TEXT` | `NOT NULL` | Nome descritivo do indicador |
| `frequencia` | `TEXT` | `NOT NULL`, `CHECK (frequencia IN ('diaria', 'mensal'))` | Periodicidade da série |
| `unidade` | `TEXT` | `NOT NULL`, `CHECK (unidade IN ('taxa_percentual', 'indice_pontos'))` | Unidade original dos valores armazenados |
| `fonte` | `TEXT` | `NOT NULL` | Origem oficial dos dados (ex.: `BCB SGS (série 12)`, `ANBIMA`) |
| `atualizado_em` | `TEXT` | `NOT NULL` | Timestamp ISO 8601 da última atualização |

#### Tabela `cotacoes`

Armazena as observações históricas brutas (uma linha por indicador e data).

| Coluna | Tipo SQLite | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `indicador_codigo` | `TEXT` | `NOT NULL`, `FOREIGN KEY -> indicadores(codigo) ON DELETE CASCADE` | Código do indicador ao qual a cotação pertence |
| `data` | `TEXT` | `NOT NULL` | Data de referência no padrão ISO `YYYY-MM-DD` |
| `valor` | `REAL` | `NOT NULL` | Valor numérico na unidade original do indicador |
| — | — | `PRIMARY KEY (indicador_codigo, data)` | Chave primária composta que impede duplicidade e indexa consultas por indicador/data |

### Decisões de modelagem e garantias

- **Por que formato longo em vez de uma coluna por indicador?**
  - Os indicadores possuem frequências e calendários diferentes (CDI, IMA-B e Ibovespa são diários com eventuais feriados distintos; IPCA é mensal). O formato longo evita colunas esparsas cheias de `NULL` e permite incluir novos indicadores sem `ALTER TABLE`.
- **Idempotência (zero duplicação)**:
  - Protegida em duas camadas: a restrição `PRIMARY KEY (indicador_codigo, data)` no schema e a escrita via `INSERT ... ON CONFLICT(indicador_codigo, data) DO UPDATE SET valor = excluded.valor`. Executar a coleta 2 ou mais vezes mantém exatamente a mesma contagem de registros e atualiza eventuais valores revisados pela fonte.
- **Atomicidade e desempenho**:
  - Cada lote de cotações é validado previamente (formato/existência da data ISO via `Date.UTC` e `Number.isFinite`) e gravado dentro de uma transação (`BEGIN TRANSACTION` / `COMMIT` / `ROLLBACK`).
- **Dados crus no banco**:
  - As séries são gravadas na unidade original (CDI em `% a.d.`, IPCA em `% a.m.`, IMA-B e Ibovespa em pontos/índice). Normalizações (Base 100), retorno real (Equação de Fisher), volatilidade e drawdown ficam exclusivamente na camada de análise (`src/analise.ts`).
- **Suporte a atualização incremental**:
  - A consulta `buscarUltimaData(codigo)` (`SELECT MAX(data) FROM cotacoes WHERE indicador_codigo = ?`) permite que as etapas de coleta baixem apenas o período faltante em execuções subsequentes.
