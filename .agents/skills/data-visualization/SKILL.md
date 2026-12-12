---
name: data-visualization
description: >-
  Diretrizes de visualização de dados e storytelling executivo para gráficos
  financeiros (ECharts SSR + sharp): hierarquia visual, paleta acessível,
  anotações de eventos relevantes e títulos orientados a insight para gestores.
---

# Skill: visualização de dados e storytelling executivo

Use esta skill ao criar ou refinar os gráficos PNG em `src/analise.ts` (ECharts SSR + `sharp`).

## 1. Clareza e legibilidade (GitHub claro e escuro)

- **Fundo branco sólido** (`backgroundColor: '#ffffff'`) em todos os gráficos PNG.
- **Resolução nítida**: largura mínima `1200px`, altura `650px` (ou proporção ~16:9), margens (`grid`) generosas para não cortar rótulos dos eixos nem a legenda.
- **Fontes portáveis**: usar `Arial, Helvetica, sans-serif` (evita substituição quebrada em diferentes SOs).

## 2. Hierarquia visual e paleta acessível

- Usar paleta de alto contraste e amigável a daltonismo (ex.: padrão Okabe-Ito / institucional):
  - **CDI**: azul escuro (`#1d4ed8` ou `#0072B2`)
  - **IMA-B**: verde/teal (`#059669` ou `#009E73`)
  - **Ibovespa**: laranja/vermelho queimado (`#d97706` ou `#D55E00`)
  - **Benchmark opcional (`CDI + 2% a.a.`)**: cinza escuro tracejado (`#64748b`, `type: 'dashed'`)
- Linhas de grade (*gridlines*) sutis (`#e2e8f0`) apenas no eixo Y para não poluir visualmente.
- Destacar o **valor final** de cada série (rótulo na ponta direita ou na legenda) para que o gestor leia o resultado acumulado sem precisar "adivinhar" no eixo Y.

## 3. Storytelling para um gestor

- **Título + subtítulo informativos**: o título diz claramente o que está sendo comparado (ex.: *"Retorno acumulado nominal — Base 100 (Jan/2019–Dez/2026)"*); o subtítulo informa a base/metodologia e a fonte (ex.: *"Fontes: BCB (SGS), ANBIMA e Yahoo Finance"*).
- **Linha de referência em 100** (`markLine` sutil em `y = 100` no gráfico real) para deixar imediato quando um ativo perdeu poder de compra (ficou abaixo de 100 em termos reais).
- **Anotações pontuais de eventos macro** (sem poluir!): quando fizer sentido, marcar eventos-chave como *Mar/2020 (COVID-19)* ou *Ciclo de alta da Selic (2021–2022)* para conectar o gráfico diretamente às conclusões do README.
