# Diário de uso de IA e decisões técnicas

## Resumo da nota

Esta nota serve como registro vivo durante o desenvolvimento do case para alimentar diretamente a seção **"Como você usou IA"** (seção 3.6 do PDF) e a seção de **decisões e limitações** do `README.md`. A ideia é anotar aqui, na hora em que acontecerem: ferramentas usadas, prompts que deram certo, **erros cometidos pela IA e como foram corrigidos**, o que você fez sem IA e os links das conversas relevantes.

---

## 1. Ferramentas de IA utilizadas e para quê

| Ferramenta | Para que foi usada | Observações |
| :--- | :--- | :--- |
| Chat da web (ex.: Gemini / ChatGPT) | Pesquisa inicial sobre viabilidade de TypeScript e geração de gráficos locais (ECharts SSR + `sharp` vs `chartjs-node-canvas` vs QuickChart) | Ajudou a evitar o problema de portabilidade do `node-canvas` logo no início |
| Antigravity CLI (agente no terminal) | Leitura do enunciado, planejamento detalhado em `notes/`, estudo dos conceitos financeiros, revisão de portabilidade e implementação assistida passo a passo | Usado também como tutor para explicar cada escolha antes de escrever código |
| *(adicionar se usar outra)* | | |

---

## 2. Prompts que funcionaram bem

- **Prompt de planejamento e estudo antes do código**:
  > *"Quero que antes do passo 1 você crie em `notes/planos/inicial` um arquivo para cada etapa destrinchando ao máximo com resumo no topo, uma pasta `notes/conceitos` com os conceitos financeiros e `notes/aprender` explicando todas as bibliotecas, por que usamos cada uma e questões de portabilidade/clone."*
  - **Por que funcionou bem**: em vez de pedir "faz o projeto todo", estruturou o entendimento primeiro — alinhado com o peso de 70% da entrevista sobre domínio do código e dos conceitos.
- *(Adicionar outros prompts bons que surgirem na coleta, scraping ou análise)*

---

## 3. Erros que a IA cometeu (e como você percebeu e corrigiu)

> **Importante (seção 3.6 do PDF):** o enunciado pede **pelo menos um erro** que a IA cometeu, como você percebeu e como corrigiu. Sempre que pegarmos um erro de endpoint, seletor HTML, cálculo, biblioteca ou conceito, registre aqui imediatamente!

### Erro #1 *(preencher quando acontecer)*
- **O que a IA sugeriu/fez**:
- **Como percebi o erro**:
- **Como foi corrigido**:
- **O que aprendi com isso**:

---

## 4. O que preferi fazer sem IA (e por quê)

> **Dica:** exemplos legítimos e muito bem vistos na entrevista:
- Conferência manual dos valores coletados (CDI, IPCA, IMA-B e Ibovespa) diretamente nos sites oficiais (Banco Central, IBGE, ANBIMA, B3) para validar que não houve erro de parse ou fórmula.
- Revisão e redação final das conclusões para o gestor com as próprias palavras, garantindo que eu consiga defender cada frase na entrevista.
- Verificação manual do `robots.txt` e inspeção visual dos gráficos PNG gerados.
- *(Adicionar o que você realmente fizer sem IA durante o projeto)*

---

## 5. Links das principais conversas (se disponível)

- Conversa sobre gráficos em TypeScript (chat da web): *(colar link se quiser compartilhar)*
- Conversas de estudo de conceitos financeiros: *(colar link se usar chat da web)*

---

## 6. Registro de decisões técnicas (ADR simplificado)

| Data | Decisão | Alternativas consideradas | Motivo |
| :--- | :--- | :--- | :--- |
| 2026-12-11 | Usar TypeScript + Node.js | Python | Maior domínio pessoal para explicar e alterar ao vivo na entrevista (70% da nota) |
| 2026-12-11 | Gráficos com ECharts (SSR SVG) + `sharp` | `chartjs-node-canvas`, QuickChart | 100% local/offline e evita compilação nativa de Cairo/Pango (`node-canvas`) |
| 2026-12-11 | Manter `notes/` fora do Git (`.gitignore`) | Commitar PDF/anotações | O PDF é material do processo seletivo da empresa e `notes/` é caderno pessoal de estudo |
| *(próximas)* | Banco SQLite (`sql.js` vs `node:sqlite`) | `better-sqlite3` | *(definir no passo 1)* |
