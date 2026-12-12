# Plano 02: armazenamento local em SQLite

## Resumo da nota

Esta nota detalha a camada de persistência (`src/armazenamento.ts`) exigida na seção 3.3 do case: uso de banco SQLite local em `data/indicadores.db`, modelagem das tabelas, colunas e tipos, estratégia de **idempotência** (rodar a coleta duas ou mais vezes nunca pode duplicar dados), suporte opcional a **atualização incremental** (extra da seção 05) e como documentar o schema no README.

---

## 1. Requisitos do enunciado

- Guardar os dados em **banco local** (SQLite, DuckDB ou similar) ou arquivos Parquet — **proibido** usar CSVs soltos como armazenamento principal.
- **Documentar a estrutura**: tabelas, colunas e tipos no README.
- **Idempotência obrigatória**: rodar a coleta duas vezes **não pode duplicar dados**.
- **Extra opcional (seção 05)**: atualização incremental — ao rodar de novo, consultar a última data salva de cada indicador e baixar apenas o que falta.

---

## 2. Modelagem do banco de dados

Uma modelagem limpa, normalizada e muito fácil de explicar na entrevista usa **duas tabelas**:

### Tabela 1: `indicadores` (metadados de cada série)
Guarda informações descritivas sobre cada indicador coletado.

| Coluna | Tipo SQLite | Restrição | Descrição |
| :--- | :--- | :--- | :--- |
| `codigo` | `TEXT` | `PRIMARY KEY` | Identificador único: `'CDI'`, `'IPCA'`, `'IMA-B'`, `'IBOV'` |
| `nome` | `TEXT` | `NOT NULL` | Nome legível (ex.: `'Certificado de Depósito Interbancário'`) |
| `frequencia` | `TEXT` | `NOT NULL` | `'diaria'` ou `'mensal'` |
| `unidade` | `TEXT` | `NOT NULL` | `'taxa_percentual'` (CDI, IPCA) ou `'indice_pontos'` (IMA-B, IBOV) |
| `fonte` | `TEXT` | `NOT NULL` | Ex.: `'BCB SGS (série 12)'`, `'ANBIMA'`, `'Yahoo Finance (^BVSP)'` |
| `atualizado_em` | `TEXT` | `NOT NULL` | Timestamp ISO 8601 da última coleta (`2026-12-11T21:00:00Z`) |

### Tabela 2: `cotacoes` (série histórica de valores)
Guarda cada observação (data + valor) de cada indicador.

| Coluna | Tipo SQLite | Restrição | Descrição |
| :--- | :--- | :--- | :--- |
| `indicador_codigo` | `TEXT` | `NOT NULL, FOREIGN KEY` | Referência para `indicadores(codigo)` |
| `data` | `TEXT` | `NOT NULL` | Data no padrão ISO `YYYY-MM-DD` (facilita ordenação e filtro por string!) |
| `valor` | `REAL` | `NOT NULL` | Valor numérico na unidade original do indicador |
| — | — | `PRIMARY KEY (indicador_codigo, data)` | **Chave primária composta** que impede duplicidade no nível do banco |

### Por que esse formato ("longo" / normalizado) em vez de uma coluna por indicador?
- **Frequências diferentes**: CDI, IMA-B e Ibovespa têm datas diárias (e às vezes feriados diferentes ou dias faltantes), enquanto o IPCA é mensal. Se fosse uma tabela "larga" (`data, cdi, ipca, imab, ibov`), a coluna `ipca` ficaria cheia de `NULL`.
- **Escalabilidade**: adicionar um indicador opcional (Selic, Dólar PTAX, IMA-S) não exige `ALTER TABLE` — basta inserir novas linhas com outro `indicador_codigo`.
- **Simplicidade para consultas**: `SELECT data, valor FROM cotacoes WHERE indicador_codigo = 'CDI' ORDER BY data ASC`.

---

## 3. Como garantir idempotência (sem duplicar dados)

A proteção acontece em **duas camadas**:

1. **Restrição no schema**: `PRIMARY KEY (indicador_codigo, data)`. O próprio SQLite impede fisicamente que existam duas linhas para o mesmo indicador na mesma data.
2. **Query de `UPSERT`**:
   ```sql
   INSERT INTO cotacoes (indicador_codigo, data, valor)
   VALUES (?, ?, ?)
   ON CONFLICT(indicador_codigo, data)
   DO UPDATE SET valor = excluded.valor;
   ```
   - Se a data ainda não existe: insere.
   - Se a data já existe: atualiza o valor (útil inclusive se uma fonte revisar um dado preliminar!).
   - Rodar o pipeline 1, 2 ou 10 vezes gera exatamente o mesmo número de registros.

---

## 4. Armazenamento dos dados "crus" vs "processados"

Boa prática de engenharia de dados (muito bem vista em entrevistas):
- **Salvar o dado na unidade original** (ex.: CDI diário em `% a.d.`, IPCA mensal em `% a.m.`, IMA-B e Ibovespa em número-índice/pontos), sempre com data padronizada em `YYYY-MM-DD` e número já convertido para ponto decimal (`REAL`).
- **Não** sobrescrever os dados originais com Base 100 dentro da tabela `cotacoes`: o cálculo de Base 100, retorno real, volatilidade e drawdown fica na camada de análise (`src/analise.ts`). Assim, se mudarmos a data inicial da análise (ex.: de 2019 para 2020 numa alteração ao vivo na entrevista!), não precisamos coletar nada de novo.

---

## 5. Funções que `src/armazenamento.ts` vai expor

- `abrirBanco(caminho?)`: garante que a pasta `data/` existe, abre ou cria `data/indicadores.db` e executa `CREATE TABLE IF NOT EXISTS ...`.
- `salvarIndicador(meta)`: faz upsert na tabela `indicadores`.
- `salvarCotacoes(codigo, registros[])`: envolve todas as inserções em uma **transação (`BEGIN ... COMMIT`)** — no SQLite, inserir 2.000 linhas em transação leva milissegundos, enquanto sem transação levaria vários segundos!
- `buscarCotacoes(codigo, dataInicio?, dataFim?)`: retorna `Array<{ data: string; valor: number }>` ordenado por `data ASC`.
- `buscarUltimaData(codigo)`: retorna `string | null` — permite implementar a **atualização incremental** facilmente.
- `fecharBanco()` / `persistirBanco()`: salva o arquivo em disco (especialmente importante se usarmos `sql.js`, que trabalha em memória e grava o arquivo `.db` ao finalizar).

---

## 6. Critérios de pronto

- [ ] Schema criado com `indicadores` e `cotacoes`.
- [ ] Teste prático: inserir 3 registros, rodar novamente os mesmos 3 registros e verificar que `COUNT(*)` continua sendo 3 (não 6).
- [ ] Transação funcionando e persistindo corretamente em `data/indicadores.db`.
- [ ] Commit limpo: `feat: add SQLite storage layer with idempotent upsert`.

---

## 7. Possíveis perguntas na entrevista sobre esta etapa

- *"Por que você salvou a data como `TEXT` no formato `YYYY-MM-DD`?"*
  - O SQLite não tem tipo `DATE` nativo; o formato ISO `YYYY-MM-DD` permite ordenação cronológica correta (`ORDER BY data`), comparações diretas (`data >= '2019-01-01'`) e evita ambiguidade entre `DD/MM/YYYY` e `MM/DD/YYYY`.
- *"O que garante que rodar o script duas vezes não duplica nada?"*
  - A chave primária composta `(indicador_codigo, data)` combinada com `ON CONFLICT ... DO UPDATE`.
- *"Por que usar transação ao inserir os dados?"*
  - Para atomicidade (ou salva o lote todo ou não corrompe no meio) e performance (evita um `fsync` em disco a cada linha).
