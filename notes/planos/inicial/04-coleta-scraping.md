# Plano 04: coleta por scraping (IMA-B na ANBIMA)

## Resumo da nota

Esta nota detalha o módulo `src/coleta_scraping.ts`, responsável por coletar o **IMA-B** sem usar API pronta, cumprindo o requisito 3.2 do enunciado. Explica a investigação prévia obrigatória (`robots.txt` e termos de uso da ANBIMA), as possíveis estratégias técnicas de coleta no site da ANBIMA (download automático de arquivo/planilha publicada vs leitura de HTML com `cheerio` vs envio de formulário HTTP), como evitar dependências pesadas como Chromium, como tratar bloqueios ou histórico curto e como documentar tudo no README.

---

## 1. Requisitos do enunciado (seção 3.2)

- Pelo menos **uma série** deve ser obtida **sem uma API pronta**:
  - lendo uma página HTML,
  - enviando um formulário, ou
  - baixando automaticamente um arquivo publicado em um site.
- **Sugestão explícita do PDF**: a página de resultados do IMA no site da ANBIMA.
- **Boas práticas obrigatórias**:
  - Respeitar o `robots.txt` e os termos de uso do site.
  - Fazer pausas (`sleep`/delay) entre requisições e não sobrecarregar o servidor.
  - Se a fonte tiver limitações (histórico curto, bloqueio, mudança de formato, necessidade de login), **documentar o que encontrou e como resolveu** — o PDF diz explicitamente que isso também é avaliado!

---

## 2. Investigação prévia antes de codar (obrigatória!)

Antes de escrever uma linha de scraper, vamos inspecionar via `curl`/requisições simples:

1. **`robots.txt` da ANBIMA**:
   - Verificar `https://www.anbima.com.br/robots.txt` (e subdomínios usados pela página do IMA, como `data.anbima.com.br` ou `www.anbima.com.br/informacoes/ima/`).
   - Checar se a rota que queremos acessar está permitida (`Allow` / ausência de `Disallow`).
2. **Como a página de resultados do IMA entrega os dados**:
   Historicamente, a ANBIMA publica os índices IMA em duas frentes:
   - **Página clássica de resultados do IMA** (`anbima.com.br/informacoes/ima/ima-sh.asp` — Séries Históricas do IMA): possui um formulário HTML onde você escolhe o índice (`IMA-B`), período e formato (HTML/CSV/XLS), ou links diretos para download de planilhas `.xls`/`.csv` consolidadas!
   - **Portal ANBIMA Data** (`data.anbima.com.br/indices/ima-b`): interface moderna (SPA em JS), que pode ter restrições maiores ou exigir login para histórico longo.

### Por que a página clássica / download automático de arquivo é a melhor rota (se estiver disponível)?
- **Não precisa de Chromium / Playwright / Puppeteer!** Um simples `fetch` (GET ou POST de formulário) + parse de HTML com `cheerio` ou parse de CSV/XLS com `xlsx`/parser próprio resolve 100%.
- **Portabilidade total**: quem clonar o repositório não vai precisar baixar 300 MB de navegador headless.
- **Atende literalmente ao enunciado**: *"lendo uma página HTML, enviando um formulário ou baixando automaticamente um arquivo publicado em um site"*.

---

## 3. Fluxo técnico planejado para `src/coleta_scraping.ts`

1. **Verificação de etiqueta (boas práticas de scraping)**:
   - Enviar um `User-Agent` honesto e cabeçalhos HTTP padrão.
   - Se precisarmos fazer múltiplas requisições (ex.: uma por ano ou por mês), colocar pausa explícita entre elas (ex.: `await delay(1000)` — 1 segundo entre requests).
2. **Requisição e obtenção dos dados**:
   - **Cenário A (download de CSV/TXT/XLS via formulário ou link descoberto no HTML)**:
     1. Faz `GET` na página HTML da ANBIMA.
     2. Usa `cheerio` para localizar o formulário ou link do arquivo do IMA-B (e eventuais tokens/campos hidden).
     3. Envia o `POST` do formulário ou faz `GET` no arquivo.
     4. Faz o parse do arquivo (atenção ao **encoding**! Sites antigos no Brasil costumam usar `latin1` / `ISO-8859-1` ou `windows-1252` em vez de `UTF-8`, e separador `;` ou `@`, com vírgula decimal `,` e ponto de milhar `.`!).
   - **Cenário B (tabela HTML direta)**:
     1. Faz `GET` ou `POST` na página de resultados.
     2. Usa `cheerio` para ler as linhas `<tr>` e células `<td>` da tabela.
     3. Filtra apenas o índice `IMA-B` (cuidado para não confundir `IMA-B` com `IMA-B 5` ou `IMA-B 5+`!).
3. **Limpeza e validação**:
   - Extrair a coluna de **Data de Referência** (`DD/MM/YYYY` -> `YYYY-MM-DD`) e **Número Índice** (ex.: `6.842,15` -> `6842.15`).
   - Validar que o número-índice é positivo e contínuo (sem saltos absurdos por erro de parse de ponto/vírgula!).
   - Filtrar pelo período do case (desde janeiro de 2019 até o dado mais recente).
4. **Persistência idempotente**:
   - Chamar `salvarIndicador` e `salvarCotacoes('IMA-B', registros)` do `src/armazenamento.ts`.

---

## 4. Plano B (se a ANBIMA tiver bloqueio, captcha ou histórico curto)

O PDF prevê exatamente isso: *"Se a fonte tiver limitações (histórico curto, bloqueio, mudança de formato), documente o que encontrou e como resolveu."*

Possíveis contingências caso encontremos barreiras:
- **Histórico limitado por consulta (ex.: máx. 1 ano por envio de formulário)**: iterar ano a ano (2019, 2020, ..., 2026) com pausa de 1–2 segundos entre cada requisição e concatenar os resultados.
- **Mudança de layout ou indisponibilidade temporária da página clássica**: verificar se há planilha histórica oficial da ANBIMA para download direto, ou coletar via outra página pública sem API (ex.: página de séries históricas da ANBIMA ou Ipeadata HTML), documentando exatamente o motivo da escolha.
- **Atenção**: jamais burlar CAPTCHA ou proteção anti-bot! Se houver bloqueio, respeitar e escolher uma fonte pública legítima, documentando o ocorrido.

---

## 5. Cuidado clássico com IMA-B (pegadinha de domínio!)

Na tabela da ANBIMA costumam aparecer **três** índices parecidos:
- **`IMA-B`** (geral — todas as NTN-Bs elegíveis) -> **este é o obrigatório do case!**
- `IMA-B 5` (apenas títulos com prazo até 5 anos — menos volátil)
- `IMA-B 5+` (apenas títulos com prazo acima de 5 anos — bem mais volátil)

Garantir que o filtro pegue exatamente `'IMA-B'` (`=== 'IMA-B'`), e não `.includes('IMA-B')`, que misturaria os três!

---

## 6. Critérios de pronto

- [ ] `robots.txt` verificado e registrado no README/notas.
- [ ] Scraping rodando sem erro via `npm run coleta:scraping`, sem precisar de navegador/Chromium (se viável).
- [ ] Série do `IMA-B` (exatamente o geral, não 5 ou 5+) salva no SQLite desde janeiro de 2019 até o dado mais recente.
- [ ] Conferência manual de 3 datas aleatórias (ex.: início de 2019, março de 2020, data mais recente) contra o site oficial da ANBIMA para garantir que o parse de número (`6.842,15` -> `6842.15`) não quebrou nada.
- [ ] Rodar duas vezes seguidas não duplica registros.
- [ ] Commit limpo: `feat: implement ANBIMA IMA-B scraping with rate limiting`.

---

## 7. Possíveis perguntas na entrevista sobre esta etapa

- *"Por que você usou `cheerio` / `fetch` em vez de Puppeteer/Playwright?"*
  - Porque a página entrega os dados diretamente via HTTP/HTML/arquivo sem exigir renderização pesada de JavaScript; assim evitamos baixar um Chromium de ~300 MB, o script roda em segundos e funciona facilmente em qualquer máquina.
- *"Como você garantiu que não estava sobrecarregando o site ou violando regras?"*
  - Verifiquei o `robots.txt` primeiro, usei pausas entre requisições, fiz apenas o mínimo de chamadas necessárias e salvei tudo no SQLite local para não precisar refazer scraping a cada análise.
- *"Que cuidado você teve ao fazer o parse dos números da ANBIMA?"*
  - Formato numérico brasileiro (ponto como separador de milhar e vírgula como decimal), encoding `ISO-8859-1`/`UTF-8`, e filtro exato para não misturar `IMA-B` com `IMA-B 5` e `IMA-B 5+`.
