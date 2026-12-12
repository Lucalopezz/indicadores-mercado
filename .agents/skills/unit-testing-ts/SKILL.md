---
name: unit-testing-ts
description: >-
  Guia para escrever testes unitários enxutos e confiáveis das funções
  financeiras e utilitários em TypeScript (Base 100, Equação de Fisher,
  volatilidade anualizada, drawdown máximo, parse BR e idempotência).
---

# Skill: testes unitários em TypeScript

Use esta skill quando implementarmos testes automatizados (extra opcional da seção 05 do PDF) para validar as funções críticas do pipeline.

## 1. Ferramenta recomendada (zero bloat)

- Preferir **`node:test` + `node:assert/strict`** nativo do Node.js (>= 20) executado com `tsx --test` — zero dependência extra no `package.json`, roda em milissegundos e funciona em qualquer máquina!
- Script no `package.json`: `"test": "tsx --test tests/**/*.test.ts"`.

## 2. O que priorizar nos testes (alto valor, baixo custo)

Foque em funções puras com maior risco de erro sutil:
1. **Parse de datas e números BR**: `"02/01/2019" -> "2019-01-02"`, `"6.842,15" -> 6842.15`, rejeição de strings inválidas/vazias.
2. **Base 100**:
   - série em pontos (`[50, 75, 100]` -> `[100, 150, 200]`);
   - série em taxa diária percentual (`[0, 10, 10]` -> `[100, 110, 121]`).
3. **Retorno real (Equação de Fisher)**:
   - nominal `+100%` e IPCA `+50%` deve dar `+33.333...%` (prova que não está usando subtração simples `+50%`!).
   - nominal `+10%` e IPCA `+10%` deve dar `0%`.
4. **Volatilidade anualizada**:
   - série constante (retorno diário 0%) -> volatilidade `0`;
   - conferir fator `Math.sqrt(252)` com caso conhecido.
5. **Drawdown máximo**:
   - série monotonicamente crescente (como CDI nominal) -> `0`;
   - série `[100, 120, 60, 90]` -> drawdown máximo `-0.5` (`-50%`), pico em `120` e vale em `60`.
6. **Idempotência no SQLite**:
   - salvar o mesmo lote de cotações duas vezes em um banco temporário e validar que a contagem não dobra.

## 3. Boas práticas

- Usar tolerância numérica (`Math.abs(atual - esperado) < 1e-6`) para comparações de ponto flutuante (`REAL` / `number`).
- Testes nunca devem depender de internet (não chamar BCB/ANBIMA/Yahoo em testes unitários).
