# Plano 06: README, conclusões, seção de IA e preparo para a entrevista

## Resumo da nota

Esta nota detalha a finalização e a entrega do case (seções 3.5, 3.6, 04, 06, 07 e 08 do PDF): estrutura completa do `README.md`, como escrever as **conclusões para um gestor** (até 1 página), como documentar o **uso de IA** de forma honesta e bem avaliada (incluindo erros cometidos pela IA e o que foi feito sem IA), checklist final de entrega no GitHub e roteiro de preparo para a entrevista de 45 minutos (que vale **70% da nota**).

---

## 1. Estrutura obrigatória do `README.md` (seção 04)

O README é a vitrine do seu repositório. Ele precisa conter **todos** estes blocos:

1. **Título e resumo do projeto**: o que o pipeline faz e qual pergunta responde.
2. **Como instalar e rodar (preferencialmente com 1 comando)**:
   ```bash
   git clone <url-do-repo>
   cd <pasta>
   npm install
   npm run pipeline
   ```
   - Mostrar também os comandos individuais (`coleta:api`, `coleta:scraping`, `analise`, `typecheck`) e a versão mínima do Node (`>= 20`).
3. **Estrutura do repositório e schema do banco de dados**:
   - Árvore de pastas (`src/`, `data/`, `output/`).
   - Tabelas, colunas, tipos e explicação da idempotência (`PRIMARY KEY` + `UPSERT`).
4. **Fontes de dados usadas e por quê**:
   - Tabela com indicador, fonte, tipo (API oficial / scraping / biblioteca), frequência, período coberto e justificativa.
5. **Decisões metodológicas e limitações conhecidas**:
   - Alinhamento de séries diárias vs IPCA mensal.
   - Fórmula de retorno real (Fisher), convenção de 252 dias úteis, cálculo de drawdown.
   - Limitações encontradas (ex.: defasagem de divulgação do IPCA, feriados diferentes entre B3 e BCB, particularidades do scraping na ANBIMA).
6. **Resultados: gráficos e tabelas** (embutidos como imagens `![...](output/...)` diretamente no README):
   - Gráfico de retorno acumulado nominal (Base 100).
   - Gráfico de retorno acumulado real (Base 100).
   - Tabela de retorno por ano-calendário.
   - Tabela de volatilidade anualizada e drawdown máximo.
7. **Conclusões para um gestor** (até 1 página — seção 3.5).
8. **Como usei IA** (seção 3.6).

---

## 2. Como escrever as conclusões para um gestor (seção 3.5)

O enunciado pede: *"Até uma página, escrita para um gestor: qual indicador rendeu mais, em quais períodos, com quanto risco, e o que você olharia além do retorno antes de recomendar qualquer um deles."*

### Boas práticas de texto para um gestor de recursos
- **Direto ao ponto (estilo executivo)**: comece com a resposta clara baseada nos números reais que o código gerou.
- **Quebre por regimes/períodos** (não fale só do acumulado total!):
  - *2019*: juros baixos/em queda -> bolsa (Ibovespa) e renda fixa longa (IMA-B) brilham.
  - *2020 (COVID)*: choque agudo -> Ibovespa sofre drawdown enorme; Selic cai a 2% a.a., derrubando o CDI nominal e deixando o CDI **negativo em termos reais** em 2020–2021.
  - *2021–2022*: inflação dispara + ciclo forte de alta de juros -> CDI acelera muito; IMA-B sente marcação a mercado na alta de juros reais, mas se protege pela inflação.
  - *2023–2026*: juros reais elevados no Brasil -> CDI entrega retorno real alto com risco quase nulo; renda variável e IMA-B oscilam conforme cenário fiscal e expectativa de juros.
- **Relacione retorno com risco**: não basta dizer quem rendeu mais — compare quanto de volatilidade e drawdown o investidor teve que aguentar para chegar lá.
- **O que olhar além do retorno antes de recomendar**:
  1. **Horizonte de investimento** (curto prazo vs longo prazo — marcação a mercado no IMA-B e volatilidade no Ibovespa punem quem precisa resgatar cedo).
  2. **Liquidez** (quão rápido dá para virar caixa sem perda).
  3. **Perfil de risco / tolerância a drawdown** do cliente/fundo.
  4. **Correlação e diversificação** (como o ativo conversa com o resto da carteira).
  5. **Tributação e custos** (IR regressivo na renda fixa, isenções/alíquotas em ações, taxa de administração/custódia).
  6. **Cenário prospectivo** ("retorno passado não garante retorno futuro": o CDI brilhou com Selic a 13%–15%, mas em cenários de queda de juros o IMA-B e o Ibovespa tendem a se beneficiar).

---

## 3. Como preencher a seção "Como você usou IA" (seção 3.6)

O PDF pede **5 itens específicos** — vamos ir anotando durante o desenvolvimento para não esquecer nada!
1. **Quais ferramentas você usou e para quê** (ex.: chat da web para pesquisa inicial de bibliotecas; Antigravity/agente no terminal para planejar arquitetura, estudar conceitos e desenvolver o código passo a passo).
2. **Um exemplo de prompt que funcionou bem** (ex.: pedir para destrinchar o plano, explicar cada biblioteca e validar portabilidade antes de codar).
3. **Pelo menos um erro que a IA cometeu, como você percebeu e como corrigiu** -> *Fique atento durante o projeto!* Quando a IA errar um endpoint, uma fórmula, um seletor da ANBIMA ou um conceito, anote na hora! Isso conta muitos pontos porque prova senso crítico.
4. **O que você preferiu fazer sem IA, e por quê** (ex.: conferir manualmente os números contra os sites oficiais do BCB/ANBIMA/IBGE, redigir/revisar as conclusões com suas próprias palavras, validar o comportamento do código rodando localmente).
5. **Links das principais conversas** (se a ferramenta permitir — por exemplo, links do chat da web que você usou para estudar conceitos).

---

## 4. Checklist de entrega no GitHub

- [ ] Repositório **público** no GitHub.
- [ ] Pasta `notes/` **não** está no GitHub (verificar no navegador após `git push`!).
- [ ] Histórico com **vários commits organizados** ao longo do desenvolvimento (não um commit gigante no final).
- [ ] Nenhuma senha, token ou chave de acesso no código ou histórico do Git.
- [ ] Teste final "do zero": clonar o próprio repositório em uma pasta temporária (`/tmp/teste-clone`), rodar `npm install && npm run pipeline` e confirmar que tudo executa sem erro do zero!
- [ ] Abrir o repositório no GitHub pelo navegador e checar se todos os gráficos PNG carregam corretamente no `README.md`.

---

## 5. Preparo para a entrevista (45 min — 70% da avaliação!)

O PDF (seção 08) já conta exatamente o roteiro das 5 partes da entrevista:
1. **Apresentação do projeto rodando (até 5 min)**: ter o terminal aberto, mostrar o `npm run pipeline` rodando (ou os comandos separados) e os gráficos/tabelas gerados.
2. **Explicação do código e das decisões**: saber abrir qualquer arquivo em `src/` e explicar cada função e por que ela está ali.
3. **Perguntas sobre os indicadores e resultados**: dominar 100% da nota `notes/conceitos/conceitos-mercado-financeiro.md`.
4. **Conversa sobre aprendizado e uso de IA**: contar com naturalidade o que aprendeu, o que conferiu em fontes oficiais e qual erro da IA pegou.
5. **Pequena alteração no código ao vivo** (com IA liberada!): exemplos típicos do que podem pedir:
   - mudar a data inicial de 2019 para 2021;
   - adicionar o benchmark `CDI + 2% a.a.` ou o dólar (PTAX série 1);
   - calcular uma métrica extra (ex.: Índice de Sharpe ou retorno médio mensal);
   - alterar o visual do gráfico ou filtrar um ano específico na tabela.
   - **Dica**: manter o código limpo, modular e bem tipado torna essa alteração ao vivo super tranquila!
