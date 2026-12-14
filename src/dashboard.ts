import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ResumoAnalise } from "./analise.js";
import type { Cotacao } from "./types.js";

export const NOME_ARQUIVO_DASHBOARD = "dashboard.html";
export const NOME_BUNDLE_ECHARTS = "echarts.min.js";

const require = createRequire(import.meta.url);
const PASTA_TEMPLATES = fileURLToPath(new URL("./dashboard", import.meta.url));

export interface SerieDashboard {
  nome: string;
  cor: string;
  /** Benchmark teórico (ex.: CDI + 2% a.a.): linha tracejada e fora do gráfico de drawdown. */
  benchmark: boolean;
  /** Base 100 diária alinhada a `datasDiarias` (com forward-fill nos dias sem cotação). */
  nominal: number[];
  /** `false` nos dias preenchidos por forward-fill, excluídos de volatilidade e drawdown. */
  diaReal: boolean[];
  /** Base 100 real (Fisher) alinhada a `datasMensais`. */
  real: number[];
}

export interface DadosDashboard {
  geradoEm: string;
  datasDiarias: string[];
  /** Ponto inicial da análise seguido dos fechamentos mensais com IPCA divulgado. */
  datasMensais: string[];
  /** IPCA em `% a.m.` (datas no dia 01 do mês de referência). */
  ipcaMensal: Cotacao[];
  series: SerieDashboard[];
  resumo: ResumoAnalise;
}

function lerAssetDashboard(nomeArquivo: string): string {
  return fs.readFileSync(path.join(PASTA_TEMPLATES, nomeArquivo), "utf8");
}

/**
 * Lê o script puro de cálculos financeiros (`src/dashboard/calculos.js`) usado no navegador
 * e nos testes automatizados de paridade contra o backend.
 */
export function lerScriptCalculos(): string {
  return lerAssetDashboard("calculos.js");
}

/**
 * Serializa dados para embutir em `<script type="application/json">`, escapando `<`, `>`, `&`
 * e separadores de linha Unicode para que nenhum conteúdo consiga fechar a tag `<script>`.
 */
export function serializarJsonSeguro(dados: unknown): string {
  const json = JSON.stringify(dados);
  if (json === undefined) {
    throw new Error(
      "Não é possível serializar um valor indefinido para o dashboard.",
    );
  }

  return json
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Valida a consistência dos dados do dashboard (séries alinhadas aos calendários diário e mensal),
 * lançando erro descritivo antes de gerar um HTML que quebraria no navegador.
 */
export function validarDadosDashboard(dados: DadosDashboard): void {
  if (
    dados.datasDiarias.length < 2 ||
    (dados.datasMensais.length !== 0 && dados.datasMensais.length < 2)
  ) {
    throw new Error(
      "Dashboard requer ao menos 2 datas diárias e 0 ou ao menos 2 datas mensais.",
    );
  }
  if (dados.series.length === 0) {
    throw new Error("Dashboard requer ao menos uma série.");
  }

  for (const serie of dados.series) {
    if (serie.nominal.length !== dados.datasDiarias.length) {
      throw new Error(
        `Série ${serie.nome}: ${serie.nominal.length} pontos nominais para ${dados.datasDiarias.length} datas diárias.`,
      );
    }
    if (serie.diaReal.length !== dados.datasDiarias.length) {
      throw new Error(
        `Série ${serie.nome}: máscara de dias reais desalinhada do calendário diário.`,
      );
    }
    if (serie.real.length !== dados.datasMensais.length) {
      throw new Error(
        `Série ${serie.nome}: ${serie.real.length} pontos reais para ${dados.datasMensais.length} datas mensais.`,
      );
    }
    if (
      ![...serie.nominal, ...serie.real].every(
        (v) => Number.isFinite(v) && v > 0,
      )
    ) {
      throw new Error(
        `Série ${serie.nome}: contém valores não finitos ou não positivos.`,
      );
    }
  }
}

function substituirPlaceholder(
  template: string,
  placeholder: string,
  valor: string,
): string {
  if (!template.includes(placeholder)) {
    throw new Error(
      `Placeholder "${placeholder}" não encontrado em src/dashboard/template.html.`,
    );
  }
  // Usa função no replace para evitar interpretação especial de padrões como `$&` no conteúdo
  return template.replace(placeholder, () => valor);
}

/**
 * Monta o HTML autocontido do dashboard a partir dos arquivos em `src/dashboard/`
 * (`template.html`, `styles.css`, `calculos.js` e `app.js`), com dados embutidos como JSON seguro.
 */
export function gerarHtmlDashboard(dados: DadosDashboard): string {
  validarDadosDashboard(dados);

  const template = lerAssetDashboard("template.html");
  const css = lerAssetDashboard("styles.css");
  const scriptCalculos = lerScriptCalculos();
  const scriptInterface = lerAssetDashboard("app.js");
  const dadosJson = serializarJsonSeguro(dados);

  // Placeholders em comentários CSS/JS evitam corrupção por formatadores como Prettier
  let html = template;
  html = substituirPlaceholder(html, "/* {{CSS}} */", css);
  html = substituirPlaceholder(html, "{{DADOS_JSON}}", dadosJson);
  html = substituirPlaceholder(html, "{{BUNDLE_ECHARTS}}", NOME_BUNDLE_ECHARTS);
  html = substituirPlaceholder(
    html,
    "/* {{SCRIPT_CALCULOS}} */",
    scriptCalculos,
  );
  html = substituirPlaceholder(
    html,
    "/* {{SCRIPT_INTERFACE}} */",
    scriptInterface,
  );
  return html;
}

/** Caminho do bundle UMD do ECharts para navegador instalado em `node_modules`. */
export function resolverBundleEcharts(): string {
  return require.resolve("echarts/dist/echarts.min.js");
}

/**
 * Grava `dashboard.html` e copia o bundle `echarts.min.js` para `pastaOutput` (efeito colateral em disco),
 * permitindo abrir o dashboard offline direto pelo navegador. Retorna o caminho do HTML gerado.
 */
export function salvarDashboard(
  pastaOutput: string,
  dados: DadosDashboard,
): string {
  const html = gerarHtmlDashboard(dados);

  fs.mkdirSync(pastaOutput, { recursive: true });
  fs.copyFileSync(
    resolverBundleEcharts(),
    path.join(pastaOutput, NOME_BUNDLE_ECHARTS),
  );

  const destino = path.join(pastaOutput, NOME_ARQUIVO_DASHBOARD);
  fs.writeFileSync(destino, html, "utf8");
  return destino;
}
