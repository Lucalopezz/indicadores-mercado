---
name: typescript-best-practices
description: >-
  Boas práticas de TypeScript moderno para este pipeline de dados financeiros:
  tipagem estrita sem any, validação de dados externos com unknown e type
  guards, funções puras para cálculos financeiros e tratamento explícito de
  erros e datas.
---

# Skill: boas práticas de TypeScript moderno

Aplique estas diretrizes ao escrever ou revisar qualquer código em `src/`.

## 1. Tipagem estrita e fronteiras externas

- **Nunca usar `any`** em código de produção. Para payloads vindos de API (`response.json()`), HTML/CSV de scraping ou SQLite, receba como `unknown` e valide explicitamente com **type guards** ou funções de parsing dedicadas.
- Aproveitar `strict: true` e `noUncheckedIndexedAccess: true`: ao acessar `array[i]`, sempre tratar a possibilidade de `undefined` (nunca silenciar com `!` sem justificativa clara).
- Declarar explicitamente tipos de retorno das funções exportadas para manter contratos claros entre módulos.

## 2. Funções puras para lógica financeira

- Separar **I/O** (rede, SQLite, escrita de arquivos) de **lógica pura** (alinhamento de séries, Base 100, Equação de Fisher, volatilidade anualizada, drawdown).
- Funções de cálculo não devem mutar os arrays recebidos como entrada (`readonly Cotacao[]` -> retornar novos arrays/objetos).
- Manter funções pequenas e com nomes descritivos em português de domínio (`calcularBase100`, `calcularDrawdownMaximo`, `calcularRetornoRealFisher`) para facilitar a explicação e alteração ao vivo na entrevista.

## 3. Tratamento explícito de erros e rede

- Em blocos `catch (erro: unknown)`, extrair mensagem com segurança (`erro instanceof Error ? erro.message : String(erro)`).
- Sempre verificar `response.ok` ao usar `fetch` e incluir `AbortSignal.timeout(...)` para não travar o pipeline indefinidamente.
- Lançar erros com contexto útil (ex.: indicador, URL/período e status HTTP).

## 4. Datas e números sem armadilhas

- Datas são sempre strings ISO `YYYY-MM-DD`. Para aritmética de datas, usar `Date.UTC(...)` — nunca `new Date('YYYY-MM-DD')` seguido de `.getDate()` local.
- Ao converter strings numéricas brasileiras (ex.: `"6.842,15"`), remover pontos de milhar, trocar vírgula por ponto, converter com `Number(...)` e validar `Number.isFinite(valor)`.
