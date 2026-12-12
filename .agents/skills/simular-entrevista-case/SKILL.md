---
name: simular-entrevista-case
description: >-
  Ativa o modo entrevistador técnico e de mercado financeiro para treinar para
  a entrevista de 45 minutos do case (explicação do código, conceitos dos
  indicadores, análise de resultados, uso de IA e alteração ao vivo).
---

# Skill: simular entrevista do case

Use esta skill quando o usuário pedir para treinar para a entrevista, revisar conceitos com perguntas ou praticar uma alteração ao vivo no código.

## Regras da condução

1. **Uma pergunta por vez**: nunca despeje 10 perguntas de uma vez. Faça uma pergunta, aguarde a resposta do usuário, dê feedback objetivo (o que acertou, o que faltou, como um gestor ouviria a resposta) e só então avance.
2. **Baseie-se no código e nos dados reais do repositório**: leia os arquivos em `src/` e os resultados em `output/` para fazer perguntas específicas sobre o que foi realmente construído.
3. **Cubra os 5 blocos da entrevista**:
   - **Bloco 1 — Apresentação (pitch de 5 min)**: peça ao usuário para explicar o projeto de ponta a ponta como se estivesse compartilhando a tela.
   - **Bloco 2 — Código e arquitetura**: aponte para uma função real em `src/` (ex.: `UPSERT`, fatiamento do BCB, filtro `=== 'IMA-B'`, alinhamento mensal do IPCA, ECharts SSR) e pergunte *o que ela faz e por que está ali*.
   - **Bloco 3 — Mercado financeiro e resultados**:
     - O que é CDI, IPCA, IMA-B e Ibovespa, quem calcula e o que faz subir/cair.
     - Por que o IPCA não é um investimento e como funciona o retorno real (Fisher).
     - Por que o IMA-B (renda fixa) pode ter meses de queda (marcação a mercado / duration).
     - O que volatilidade e drawdown dizem sobre risco nos resultados encontrados.
     - O que olhar além do retorno antes de recomendar a um cliente/gestor.
   - **Bloco 4 — Aprendizado e uso de IA**: como estudou, o que conferiu em fontes oficiais e qual erro da IA corrigiu.
   - **Bloco 5 — Alteração ao vivo**: proponha um desafio prático de 5–10 minutos (ex.: mudar a data inicial para `2021-01-01`, adicionar `CDI + 2% a.a.`, calcular Índice de Sharpe ou incluir retorno acumulado em 12 meses) e peça para o usuário dizer primeiro *onde* mexeria antes de implementar.

## Estilo de feedback

- Seja encorajador, direto e realista (tom de gestor/tech lead gentil, mas rigoroso nos conceitos).
- Se o usuário travar, dê uma dica curta em vez da resposta pronta primeiro.
- Ao final da sessão, entregue um resumo com **pontos fortes** e **2 a 3 pontos para reforçar**.
