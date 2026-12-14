import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import sharp from "sharp";
import { abrirBanco, CAMINHO_BANCO_PADRAO } from "./armazenamento.js";
import { salvarDashboard } from "./dashboard.js";
import type { Cotacao, MetricasRiscoRetorno } from "./types.js";

export const PASTA_OUTPUT_PADRAO = path.resolve(process.cwd(), "output");
export const DATA_INICIO_ANALISE_PADRAO = "2019-01-01";

const DIAS_UTEIS_ANO = 252;
const SPREAD_BENCHMARK_ANUAL = 0.02;
const LARGURA_GRAFICO = 1280;
const ALTURA_GRAFICO = 680;
const FONTE_GRAFICO = "Arial, Helvetica, sans-serif";

const CORES = {
  cdi: "#0072B2",
  imab: "#009E73",
  ibov: "#D55E00",
  usd: "#7c3aed",
  cdiMais2: "#64748b",
  textoPrincipal: "#0f172a",
  textoSecundario: "#475569",
  grade: "#e2e8f0",
  referencia: "#94a3b8",
} as const;

export interface ResultadoDrawdown {
  drawdownMaximo: number;
  dataPico: string;
  dataVale: string;
}

export interface ResultadoAlinhamento {
  alinhada: Cotacao[];
  diasPreenchidos: number;
}

export interface ResumoAnalise {
  periodoNominal: { inicio: string; fim: string; diasUteisCalendario: number };
  periodoReal: { inicio: string; fim: string; mesesIpca: number } | null;
  forwardFillIbovDias: number;
  forwardFillUsdDias: number;
  ipcaAcumuladoPeriodoReal: number | null;
  indicadoresAusentes?: string[];
  metricas: MetricasRiscoRetorno[];
  retornosAnuais: Record<string, Record<string, number | null>>;
  anos: string[];
}

export interface OpcoesAnalise {
  caminhoBanco?: string;
  pastaOutput?: string;
  dataInicio?: string;
}

/**
 * Normaliza uma série em pontos ou número-índice (`IMA-B`, `IBOV`) para Base 100
 * a partir da primeira observação (`I(t) = 100 * P(t) / P(0)`), sem mutar a entrada.
 */
export function calcularBase100Nivel(serie: readonly Cotacao[]): Cotacao[] {
  const primeiro = serie[0];
  if (primeiro === undefined) {
    throw new Error("Não é possível calcular Base 100 para uma série vazia.");
  }
  if (!Number.isFinite(primeiro.valor) || primeiro.valor <= 0) {
    throw new Error(
      `Valor inicial inválido para Base 100 em ${primeiro.data}: ${String(primeiro.valor)}.`,
    );
  }

  const valorBase = primeiro.valor;
  return serie.map((ponto) => ({
    data: ponto.data,
    valor: (ponto.valor / valorBase) * 100,
  }));
}

/**
 * Compõe uma série de taxas percentuais diárias (ex.: CDI em `% a.d.`) em índice Base 100,
 * aplicando opcionalmente um spread anual composto na convenção de 252 dias úteis (ex.: `0.02` para CDI + 2% a.a.).
 */
export function calcularBase100TaxaPercentual(
  serie: readonly Cotacao[],
  spreadAnualDecimal: number = 0,
): Cotacao[] {
  const primeiro = serie[0];
  if (primeiro === undefined) {
    throw new Error(
      "Não é possível compor Base 100 para uma série de taxas vazia.",
    );
  }

  // Spread anual convertido para taxa diária equivalente (convenção brasileira de 252 dias úteis)
  const spreadDiario =
    spreadAnualDecimal === 0
      ? 0
      : Math.pow(1 + spreadAnualDecimal, 1 / DIAS_UTEIS_ANO) - 1;

  // O primeiro dia útil da janela representa a entrada no fechamento em 100,00,
  // mantendo equivalência exata com índices de nível (IMA-B e Ibovespa)
  const resultado: Cotacao[] = [{ data: primeiro.data, valor: 100 }];
  let acumulado = 100;

  for (let i = 1; i < serie.length; i += 1) {
    const ponto = serie[i];
    if (ponto === undefined) {
      continue;
    }
    const fatorDia = (1 + ponto.valor / 100) * (1 + spreadDiario);
    acumulado *= fatorDia;
    resultado.push({ data: ponto.data, valor: acumulado });
  }

  return resultado;
}

/**
 * Calcula o retorno real pela Equação de Fisher: `(1 + r_nominal) / (1 + inflacao) - 1`.
 * Recebe e retorna taxas em formato decimal (ex.: `0.10` para +10%, não `10`).
 */
export function calcularRetornoRealFisher(
  retornoNominalDecimal: number,
  inflacaoDecimal: number,
): number {
  const divisor = 1 + inflacaoDecimal;
  if (
    !Number.isFinite(retornoNominalDecimal) ||
    !Number.isFinite(divisor) ||
    divisor <= 0
  ) {
    throw new Error(
      `Parâmetros inválidos na Equação de Fisher: nominal=${String(retornoNominalDecimal)}, inflacao=${String(inflacaoDecimal)}.`,
    );
  }

  return (1 + retornoNominalDecimal) / divisor - 1;
}

/**
 * Calcula a volatilidade anualizada (desvio padrão amostral dos retornos diários simples
 * multiplicado por `sqrt(diasUteisAno)`, convenção de 252 dias úteis no mercado brasileiro).
 */
export function calcularVolatilidadeAnualizada(
  serieIndice: readonly Cotacao[],
  diasUteisAno: number = DIAS_UTEIS_ANO,
): number {
  if (serieIndice.length < 3) {
    return 0;
  }

  const retornos: number[] = [];
  for (let i = 1; i < serieIndice.length; i += 1) {
    const anterior = serieIndice[i - 1];
    const atual = serieIndice[i];
    if (anterior === undefined || atual === undefined || anterior.valor <= 0) {
      continue;
    }
    retornos.push(atual.valor / anterior.valor - 1);
  }

  if (retornos.length < 2) {
    return 0;
  }

  const media = retornos.reduce((soma, r) => soma + r, 0) / retornos.length;
  const somaQuadrados = retornos.reduce((soma, r) => {
    const diff = r - media;
    return soma + diff * diff;
  }, 0);

  // Desvio padrão amostral (N - 1) anualizado pela raiz do número de dias úteis no ano
  const desvioPadraoDiario = Math.sqrt(somaQuadrados / (retornos.length - 1));
  return desvioPadraoDiario * Math.sqrt(diasUteisAno);
}

/**
 * Calcula a série diária de drawdown ("underwater") em decimal (`<= 0`, ex.: `-0.25` para -25%),
 * medindo em cada data a queda percentual relativa ao maior pico observado até aquele momento.
 */
export function calcularSerieDrawdown(
  serieIndice: readonly Cotacao[],
): Cotacao[] {
  const primeiro = serieIndice[0];
  if (primeiro === undefined) {
    return [];
  }

  let pico = primeiro.valor;
  return serieIndice.map((ponto) => {
    if (ponto.valor > pico) {
      pico = ponto.valor;
    }
    const dd = pico > 0 ? (ponto.valor - pico) / pico : 0;
    return { data: ponto.data, valor: dd };
  });
}

/**
 * Calcula o drawdown máximo (maior queda percentual do pico ao vale) em formato decimal (`<= 0`),
 * acompanhado das datas exatas do pico anterior e do vale correspondente.
 */
export function calcularDrawdownMaximo(
  serieIndice: readonly Cotacao[],
): ResultadoDrawdown {
  const primeiro = serieIndice[0];
  if (primeiro === undefined) {
    throw new Error(
      "Não é possível calcular drawdown máximo para série vazia.",
    );
  }

  let picoValor = primeiro.valor;
  let picoData = primeiro.data;
  let drawdownMaximo = 0;
  let dataPico = primeiro.data;
  let dataVale = primeiro.data;

  for (const ponto of serieIndice) {
    if (ponto.valor > picoValor) {
      picoValor = ponto.valor;
      picoData = ponto.data;
    }

    const dd = (ponto.valor - picoValor) / picoValor;
    if (dd < drawdownMaximo) {
      drawdownMaximo = dd;
      dataPico = picoData;
      dataVale = ponto.data;
    }
  }

  return { drawdownMaximo, dataPico, dataVale };
}

/**
 * Alinha uma série diária a um calendário alvo aplicando *forward-fill* (repetição do último
 * fechamento conhecido) apenas nos dias sem cotação, contabilizando quantos dias foram preenchidos.
 */
export function alinharComForwardFill(
  datasAlvo: readonly string[],
  serie: readonly Cotacao[],
): ResultadoAlinhamento {
  const mapa = new Map<string, number>();
  for (const ponto of serie) {
    mapa.set(ponto.data, ponto.valor);
  }

  const alinhada: Cotacao[] = [];
  let ultimoValor: number | undefined;
  let diasPreenchidos = 0;

  for (const data of datasAlvo) {
    const valorExato = mapa.get(data);
    if (valorExato !== undefined) {
      ultimoValor = valorExato;
      alinhada.push({ data, valor: valorExato });
    } else if (ultimoValor !== undefined) {
      diasPreenchidos += 1;
      alinhada.push({ data, valor: ultimoValor });
    } else {
      throw new Error(
        `Não há valor inicial disponível para alinhar a série na data ${data}.`,
      );
    }
  }

  return { alinhada, diasPreenchidos };
}

/**
 * Constrói a curva Base 100 real em frequência mensal (fechamento de cada mês com IPCA divulgado),
 * deflacionando o retorno nominal acumulado pela Equação de Fisher sem inventar inflação diária.
 */
export function construirBase100RealMensal(
  serieNominalBase100: readonly Cotacao[],
  ipcaMensal: readonly Cotacao[],
): Cotacao[] {
  const primeiro = serieNominalBase100[0];
  if (primeiro === undefined) {
    throw new Error("Série nominal vazia ao construir Base 100 real.");
  }

  // Mapeia cada mês (YYYY-MM) para a última observação disponível do ativo naquele mês
  const fechamentoPorMes = new Map<string, Cotacao>();
  for (const ponto of serieNominalBase100) {
    fechamentoPorMes.set(ponto.data.slice(0, 7), ponto);
  }

  const mesInicial = primeiro.data.slice(0, 7);
  const ipcaFiltrado = ipcaMensal
    .filter((p) => p.data.slice(0, 7) >= mesInicial)
    .sort((a, b) => a.data.localeCompare(b.data));

  const serieReal: Cotacao[] = [{ data: primeiro.data, valor: 100 }];
  let fatorIpca = 1;

  for (const pontoIpca of ipcaFiltrado) {
    const mes = pontoIpca.data.slice(0, 7);
    const fechamento = fechamentoPorMes.get(mes);
    if (fechamento === undefined) {
      break;
    }

    fatorIpca *= 1 + pontoIpca.valor / 100;
    const retornoNominal = fechamento.valor / 100 - 1;
    const inflacaoAcumulada = fatorIpca - 1;
    const retornoReal = calcularRetornoRealFisher(
      retornoNominal,
      inflacaoAcumulada,
    );

    serieReal.push({
      data: fechamento.data,
      valor: (1 + retornoReal) * 100,
    });
  }

  return serieReal;
}

/**
 * Calcula o retorno percentual (decimal) por ano-calendário de uma série em índice/Base 100,
 * usando o fechamento do último dia útil de `Y-1` como base do ano `Y` para não perder o 1º pregão.
 */
export function calcularRetornosAnuaisIndice(
  serieIndice: readonly Cotacao[],
): Record<string, number> {
  const primeiro = serieIndice[0];
  if (primeiro === undefined) {
    return {};
  }

  const ultimoPorAno = new Map<string, Cotacao>();
  for (const ponto of serieIndice) {
    ultimoPorAno.set(ponto.data.slice(0, 4), ponto);
  }

  const anosOrdenados = Array.from(ultimoPorAno.keys()).sort();
  const retornos: Record<string, number> = {};
  let valorBaseAnterior = primeiro.valor;

  for (const ano of anosOrdenados) {
    const fechamentoAno = ultimoPorAno.get(ano);
    if (fechamentoAno === undefined) {
      continue;
    }
    retornos[ano] = fechamentoAno.valor / valorBaseAnterior - 1;
    valorBaseAnterior = fechamentoAno.valor;
  }

  return retornos;
}

/**
 * Compõe a inflação oficial (IPCA em `% a.m.`) por ano-calendário no intervalo `[mesInicio, mesFim]`,
 * retornando taxas em formato decimal.
 */
export function calcularRetornosAnuaisIpca(
  ipcaMensal: readonly Cotacao[],
  mesInicio: string,
  mesFim: string,
): Record<string, number> {
  const fatoresPorAno = new Map<string, number>();

  for (const ponto of ipcaMensal) {
    const mes = ponto.data.slice(0, 7);
    if (mes < mesInicio || mes > mesFim) {
      continue;
    }
    const ano = ponto.data.slice(0, 4);
    const fatorAtual = fatoresPorAno.get(ano) ?? 1;
    fatoresPorAno.set(ano, fatorAtual * (1 + ponto.valor / 100));
  }

  const retornos: Record<string, number> = {};
  for (const [ano, fator] of Array.from(fatoresPorAno.entries()).sort(
    ([a], [b]) => a.localeCompare(b),
  )) {
    retornos[ano] = fator - 1;
  }

  return retornos;
}

function formatarPercentual(
  valorDecimal: number | null,
  comSinal: boolean = true,
): string {
  if (valorDecimal === null) {
    return "—";
  }
  const pct = valorDecimal * 100;
  const sinal = comSinal && pct > 0 ? "+" : "";
  return `${sinal}${pct.toFixed(2).replace(".", ",")}%`;
}

function formatarDataPtBr(dataIso: string): string {
  const [ano, mes, dia] = dataIso.split("-");
  if (ano === undefined || mes === undefined || dia === undefined) {
    return dataIso;
  }
  return `${dia}/${mes}/${ano}`;
}

function formatarMesAnoCurto(dataIso: string): string {
  const meses = [
    "Jan",
    "Fev",
    "Mar",
    "Abr",
    "Mai",
    "Jun",
    "Jul",
    "Ago",
    "Set",
    "Out",
    "Nov",
    "Dez",
  ];
  const [ano, mes] = dataIso.split("-");
  const idxMes = Number(mes) - 1;
  const nomeMes = meses[idxMes] ?? mes ?? "";
  return `${nomeMes}/${ano ?? ""}`;
}

function encontrarDataMaisProxima(
  datas: readonly string[],
  alvo: string,
): string | null {
  let escolhida: string | null = null;
  for (const data of datas) {
    if (data >= alvo) {
      escolhida = data;
      break;
    }
  }
  return escolhida;
}

async function renderizarGraficoPng(
  opcao: EChartsOption,
  caminhoDestino: string,
): Promise<void> {
  const chart = echarts.init(null, null, {
    renderer: "svg",
    ssr: true,
    width: LARGURA_GRAFICO,
    height: ALTURA_GRAFICO,
  });

  try {
    chart.setOption({
      animation: false,
      backgroundColor: "#ffffff",
      textStyle: {
        fontFamily: FONTE_GRAFICO,
        color: CORES.textoPrincipal,
      },
      ...opcao,
    });

    const svg = chart.renderToSVGString();
    fs.mkdirSync(path.dirname(caminhoDestino), { recursive: true });
    await sharp(Buffer.from(svg, "utf8"))
      .png({ compressionLevel: 9 })
      .toFile(caminhoDestino);
  } finally {
    chart.dispose();
  }
}

function criarOpcaoGraficoBase100(params: {
  titulo: string;
  subtitulo: string;
  datas: readonly string[];
  series: ReadonlyArray<{
    nome: string;
    cor: string;
    valores: readonly number[];
    tracejada?: boolean;
  }>;
  mostrarLinhaBase100: boolean;
  notaRodape: string;
}): EChartsOption {
  const dataCovid = encontrarDataMaisProxima(params.datas, "2020-03-23");
  const dataAltaSelic = encontrarDataMaisProxima(params.datas, "2021-03-17");

  const linhasEventos: Array<Record<string, unknown>> = [];
  if (dataCovid !== null) {
    linhasEventos.push({
      xAxis: dataCovid,
      name: "COVID-19",
      label: {
        formatter: "Mar/2020\nCOVID-19",
        position: "insideEndTop",
        rotate: 0,
        align: "left",
        distance: [6, 4],
        color: CORES.textoSecundario,
        fontSize: 11,
        fontFamily: FONTE_GRAFICO,
      },
      lineStyle: { color: "#cbd5e1", type: "dashed", width: 1.2 },
    });
  }
  if (dataAltaSelic !== null) {
    linhasEventos.push({
      xAxis: dataAltaSelic,
      name: "Alta Selic",
      label: {
        formatter: "Mar/2021\nCiclo alta Selic",
        position: "insideEndTop",
        rotate: 0,
        align: "left",
        distance: [6, 4],
        color: CORES.textoSecundario,
        fontSize: 11,
        fontFamily: FONTE_GRAFICO,
      },
      lineStyle: { color: "#cbd5e1", type: "dashed", width: 1.2 },
    });
  }

  const linhasHorizontais: Array<Record<string, unknown>> =
    params.mostrarLinhaBase100
      ? [
          {
            yAxis: 100,
            name: "Base 100",
            label: {
              formatter: "Poder de compra inicial (100)",
              position: "insideEndTop",
              distance: 4,
              color: CORES.textoSecundario,
              fontSize: 11,
              fontFamily: FONTE_GRAFICO,
            },
            lineStyle: { color: CORES.referencia, type: "dotted", width: 1.5 },
          },
        ]
      : [];

  const rotulosLegenda = params.series.map((s) => {
    const ultimo = s.valores[s.valores.length - 1] ?? 100;
    const retPct = formatarPercentual(ultimo / 100 - 1);
    return `${s.nome}  (${ultimo.toFixed(1).replace(".", ",")} | ${retPct})`;
  });

  return {
    title: {
      text: params.titulo,
      subtext: params.subtitulo,
      left: 56,
      top: 20,
      textStyle: {
        fontSize: 20,
        fontWeight: "bold",
        color: CORES.textoPrincipal,
        fontFamily: FONTE_GRAFICO,
      },
      subtextStyle: {
        fontSize: 13,
        color: CORES.textoSecundario,
        fontFamily: FONTE_GRAFICO,
      },
    },
    legend: {
      top: 74,
      left: 56,
      right: 48,
      itemWidth: 22,
      itemHeight: 10,
      itemGap: 14,
      textStyle: {
        fontSize: 12,
        color: CORES.textoPrincipal,
        fontFamily: FONTE_GRAFICO,
      },
      data: rotulosLegenda,
    },
    grid: {
      top: 152,
      left: 72,
      right: 48,
      bottom: 72,
    },
    xAxis: {
      type: "category",
      data: [...params.datas],
      boundaryGap: false,
      axisLine: { lineStyle: { color: "#cbd5e1" } },
      axisTick: { show: false },
      axisLabel: {
        color: CORES.textoSecundario,
        fontSize: 11.5,
        fontFamily: FONTE_GRAFICO,
        interval: Math.max(1, Math.floor(params.datas.length / 9)),
        formatter: (valor: string) => formatarMesAnoCurto(valor),
      },
    },
    yAxis: {
      type: "value",
      name: "Índice (Base 100)",
      nameTextStyle: {
        color: CORES.textoSecundario,
        fontSize: 11.5,
        fontFamily: FONTE_GRAFICO,
        padding: [0, 0, 6, 0],
      },
      axisLabel: {
        color: CORES.textoSecundario,
        fontSize: 11.5,
        fontFamily: FONTE_GRAFICO,
      },
      splitLine: {
        lineStyle: { color: CORES.grade },
      },
      scale: true,
    },
    graphic: [
      {
        type: "text",
        left: 56,
        bottom: 16,
        style: {
          text: params.notaRodape,
          fill: CORES.textoSecundario,
          font: `11px ${FONTE_GRAFICO}`,
        },
      },
    ],
    series: params.series.map((s, idx) => ({
      name: rotulosLegenda[idx] ?? s.nome,
      type: "line",
      data: [...s.valores],
      showSymbol: false,
      smooth: false,
      lineStyle: {
        color: s.cor,
        width: s.tracejada === true ? 2 : 2.6,
        type: s.tracejada === true ? "dashed" : "solid",
      },
      itemStyle: { color: s.cor },
      markLine:
        idx === 0 && (linhasEventos.length > 0 || linhasHorizontais.length > 0)
          ? {
              silent: true,
              symbol: ["none", "none"],
              data: [...linhasEventos, ...linhasHorizontais] as never,
            }
          : undefined,
    })),
  };
}

interface SerieDrawdownGrafico {
  nome: string;
  cor: string;
  valores: readonly number[];
  maxDrawdown: ResultadoDrawdown;
  corArea?: string;
}

function criarOpcaoGraficoDrawdown(params: {
  datas: readonly string[];
  series: readonly SerieDrawdownGrafico[];
  notaRodape: string;
}): EChartsOption {
  const rotulos = params.series.map((s) =>
    s.maxDrawdown.drawdownMaximo === 0
      ? `${s.nome}  (máx.: 0,00%)`
      : `${s.nome}  (máx.: ${formatarPercentual(s.maxDrawdown.drawdownMaximo, false)} em ${formatarMesAnoCurto(s.maxDrawdown.dataVale)})`,
  );

  const menorDrawdown = params.series.reduce(
    (menor, s) => Math.min(menor, s.maxDrawdown.drawdownMaximo),
    0,
  );

  return {
    title: {
      text: "Drawdown histórico diário — queda acumulada em relação ao pico anterior",
      subtext:
        "Visualização de risco de cauda: compara o tamanho e a duração das quedas de cada classe de ativo",
      left: 56,
      top: 20,
      textStyle: {
        fontSize: 20,
        fontWeight: "bold",
        color: CORES.textoPrincipal,
        fontFamily: FONTE_GRAFICO,
      },
      subtextStyle: {
        fontSize: 13,
        color: CORES.textoSecundario,
        fontFamily: FONTE_GRAFICO,
      },
    },
    legend: {
      top: 74,
      left: 56,
      right: 48,
      itemWidth: 22,
      itemHeight: 10,
      itemGap: 14,
      textStyle: {
        fontSize: 12,
        color: CORES.textoPrincipal,
        fontFamily: FONTE_GRAFICO,
      },
      data: rotulos,
    },
    grid: {
      top: 144,
      left: 72,
      right: 48,
      bottom: 72,
    },
    xAxis: {
      type: "category",
      data: [...params.datas],
      boundaryGap: false,
      axisLine: { lineStyle: { color: "#cbd5e1" } },
      axisTick: { show: false },
      axisLabel: {
        color: CORES.textoSecundario,
        fontSize: 11.5,
        fontFamily: FONTE_GRAFICO,
        interval: Math.max(1, Math.floor(params.datas.length / 9)),
        formatter: (valor: string) => formatarMesAnoCurto(valor),
      },
    },
    yAxis: {
      type: "value",
      max: 0,
      min: menorDrawdown < -0.4 ? -55 : undefined,
      name: "Queda do pico (%)",
      nameTextStyle: {
        color: CORES.textoSecundario,
        fontSize: 11.5,
        fontFamily: FONTE_GRAFICO,
        padding: [0, 0, 6, 0],
      },
      axisLabel: {
        color: CORES.textoSecundario,
        fontSize: 11.5,
        fontFamily: FONTE_GRAFICO,
        formatter: "{value}%",
      },
      splitLine: { lineStyle: { color: CORES.grade } },
    },
    graphic: [
      {
        type: "text",
        left: 56,
        bottom: 16,
        style: {
          text: params.notaRodape,
          fill: CORES.textoSecundario,
          font: `11px ${FONTE_GRAFICO}`,
        },
      },
    ],
    series: params.series.map((s, idx) => ({
      name: rotulos[idx] ?? s.nome,
      type: "line",
      data: s.valores.map((v) => Number((v * 100).toFixed(4))),
      showSymbol: false,
      lineStyle: { color: s.cor, width: s.corArea !== undefined ? 2.2 : 2 },
      itemStyle: { color: s.cor },
      areaStyle: s.corArea !== undefined ? { color: s.corArea } : undefined,
    })),
  };
}

function gerarMarkdownTabelas(resumo: ResumoAnalise): string {
  const ultimoAno = resumo.anos[resumo.anos.length - 1] ?? "";
  const cabecalhoAnos = resumo.anos
    .map((ano) => (ano === ultimoAno ? `${ano}*` : ano))
    .join(" | ");
  const separadorAnos = resumo.anos.map(() => "---:").join(" | ");

  const linhasAnuais: string[] = [
    "## Retorno nominal por ano-calendário",
    "",
    `| Indicador | ${cabecalhoAnos} | Acumulado nominal |`,
    `| :--- | ${separadorAnos} | ---: |`,
  ];

  const ordemAnual = [
    "CDI",
    "CDI + 2% a.a.",
    "IMA-B",
    "Ibovespa",
    "Dólar (PTAX)",
    "IPCA (inflação)",
  ].filter((nome) => resumo.retornosAnuais[nome] !== undefined);
  for (const nome of ordemAnual) {
    const porAno = resumo.retornosAnuais[nome] ?? {};
    const colunas = resumo.anos
      .map((ano) => formatarPercentual(porAno[ano] ?? null))
      .join(" | ");

    let acumuladoStr: string;
    if (nome === "IPCA (inflação)") {
      acumuladoStr = `${formatarPercentual(resumo.ipcaAcumuladoPeriodoReal)}*`;
    } else {
      const metrica = resumo.metricas.find((m) => m.indicador === nome);
      acumuladoStr = formatarPercentual(
        metrica?.retornoAcumuladoNominal ?? null,
      );
    }

    linhasAnuais.push(`| **${nome}** | ${colunas} | **${acumuladoStr}** |`);
  }

  const notaIpcaAnual =
    resumo.periodoReal !== null
      ? `; IPCA oficial divulgado até ${formatarMesAnoCurto(resumo.periodoReal.fim)}`
      : "; IPCA indisponível no banco (retorno real não calculado)";

  linhasAnuais.push(
    "",
    `> *\\* Período parcial de ${ultimoAno}: investíveis até ${formatarDataPtBr(resumo.periodoNominal.fim)}${notaIpcaAnual}.*`,
    "",
    "## Resumo de retorno e risco (período completo)",
    "",
    "| Indicador | Retorno nominal | Retorno real (Fisher)* | Volatilidade anualizada | Drawdown máximo | Pico -> Vale |",
    "| :--- | ---: | ---: | ---: | ---: | :--- |",
  );

  for (const m of resumo.metricas) {
    const picoVale =
      m.drawdownMaximo === 0
        ? "Sem queda nominal"
        : `${formatarDataPtBr(m.dataPicoDrawdown)} -> ${formatarDataPtBr(m.dataValeDrawdown)}`;

    linhasAnuais.push(
      `| **${m.indicador}** | ${formatarPercentual(m.retornoAcumuladoNominal)} | ${formatarPercentual(m.retornoAcumuladoReal)} | ${formatarPercentual(m.volatilidadeAnualizada, false)} | ${formatarPercentual(m.drawdownMaximo, false)} | ${picoVale} |`,
    );
  }

  const notaRealRodape =
    resumo.periodoReal !== null
      ? `Retorno real pela Equação de Fisher cobre ${formatarDataPtBr(resumo.periodoReal.inicio)} a ${formatarDataPtBr(resumo.periodoReal.fim)} (${resumo.periodoReal.mesesIpca} meses de IPCA acumulado: ${formatarPercentual(resumo.ipcaAcumuladoPeriodoReal)}).`
      : "Retorno real (Fisher) não calculado porque o IPCA está ausente no banco.";

  const notaAusentes =
    resumo.indicadoresAusentes !== undefined &&
    resumo.indicadoresAusentes.length > 0
      ? ` Indicadores ausentes nesta execução: ${resumo.indicadoresAusentes.join(", ")}.`
      : "";

  linhasAnuais.push(
    "",
    `> *\\* Retorno nominal, volatilidade e drawdown cobrem ${formatarDataPtBr(resumo.periodoNominal.inicio)} a ${formatarDataPtBr(resumo.periodoNominal.fim)} (${resumo.periodoNominal.diasUteisCalendario} dias úteis; ${resumo.forwardFillIbovDias} dias com forward-fill no Ibovespa apenas para alinhamento visual do gráfico diário). ${notaRealRodape}${notaAusentes}*`,
    "",
  );

  return linhasAnuais.join("\n");
}

/**
 * Lê as séries brutas do SQLite, calcula todas as métricas financeiras (Base 100 nominal e real
 * pela Equação de Fisher, volatilidade anualizada, drawdown máximo e tabela anual) e gera os
 * gráficos PNG + resumo JSON/Markdown na pasta `output/`.
 */
export async function execAnalise(
  opcoes?: OpcoesAnalise,
): Promise<ResumoAnalise> {
  const caminhoBanco = opcoes?.caminhoBanco ?? CAMINHO_BANCO_PADRAO;
  const pastaOutput = opcoes?.pastaOutput ?? PASTA_OUTPUT_PADRAO;
  const dataInicioFiltro = opcoes?.dataInicio ?? DATA_INICIO_ANALISE_PADRAO;

  console.log(
    `[analise] Lendo séries históricas do SQLite a partir de ${dataInicioFiltro}...`,
  );

  const banco = await abrirBanco(caminhoBanco);
  let cdiBruto: Cotacao[];
  let ipcaBruto: Cotacao[];
  let imabBruto: Cotacao[];
  let ibovBruto: Cotacao[];
  let usdBruto: Cotacao[];

  try {
    cdiBruto = banco.buscarCotacoes("CDI", dataInicioFiltro);
    ipcaBruto = banco.buscarCotacoes("IPCA", dataInicioFiltro);
    imabBruto = banco.buscarCotacoes("IMA-B", dataInicioFiltro);
    ibovBruto = banco.buscarCotacoes("IBOV", dataInicioFiltro);
    usdBruto = banco.buscarCotacoes("USD", dataInicioFiltro);
  } finally {
    banco.fechar();
  }

  const indicadoresAusentes: string[] = [];
  if (cdiBruto.length < 2) indicadoresAusentes.push("CDI");
  if (ipcaBruto.length === 0) indicadoresAusentes.push("IPCA");
  if (imabBruto.length < 2) indicadoresAusentes.push("IMA-B");
  if (ibovBruto.length < 2) indicadoresAusentes.push("IBOV");
  if (usdBruto.length < 2) indicadoresAusentes.push("USD");

  const investiveisDisponiveis = [
    cdiBruto,
    imabBruto,
    ibovBruto,
    usdBruto,
  ].filter((serie) => serie.length >= 2);

  if (investiveisDisponiveis.length === 0) {
    throw new Error(
      "Banco sem séries investíveis suficientes para análise. Execute `npm run coleta:api` e `npm run coleta:scraping` antes de rodar `npm run analise`.",
    );
  }

  if (indicadoresAusentes.length > 0) {
    console.warn(
      `[analise] Aviso: indicadores ausentes no banco (${indicadoresAusentes.join(", ")}). Gerando análise parcial apenas com as séries disponíveis.`,
    );
  }

  // Determina a janela comum entre os investíveis efetivamente disponíveis no SQLite
  const primeirasDatas = investiveisDisponiveis.map((s) => s[0]!.data).sort();
  const ultimasDatas = investiveisDisponiveis
    .map((s) => s[s.length - 1]!.data)
    .sort();
  const dataInicioComum = primeirasDatas[primeirasDatas.length - 1]!;
  const dataFimComum = ultimasDatas[0]!;

  if (dataInicioComum >= dataFimComum) {
    throw new Error(
      `Sem sobreposição temporal válida entre os indicadores disponíveis (${dataInicioComum} a ${dataFimComum}).`,
    );
  }

  const filtrarJanela = (bruto: readonly Cotacao[]): Cotacao[] =>
    bruto.filter((p) => p.data >= dataInicioComum && p.data <= dataFimComum);

  const cdiJanela = cdiBruto.length >= 2 ? filtrarJanela(cdiBruto) : [];
  const imabJanela = imabBruto.length >= 2 ? filtrarJanela(imabBruto) : [];
  const ibovJanela = ibovBruto.length >= 2 ? filtrarJanela(ibovBruto) : [];
  const usdJanela = usdBruto.length >= 2 ? filtrarJanela(usdBruto) : [];

  // Calcula índices acumulados no calendário oficial de cada ativo (evita perder dias de juros do CDI
  // ou distorcer a volatilidade do Ibovespa com zeros artificiais em feriados locais da B3)
  const cdiBase100 =
    cdiJanela.length >= 2 ? calcularBase100TaxaPercentual(cdiJanela) : null;
  const cdiMais2Base100 =
    cdiJanela.length >= 2
      ? calcularBase100TaxaPercentual(cdiJanela, SPREAD_BENCHMARK_ANUAL)
      : null;
  const imabBase100 =
    imabJanela.length >= 2 ? calcularBase100Nivel(imabJanela) : null;
  const ibovBase100 =
    ibovJanela.length >= 2 ? calcularBase100Nivel(ibovJanela) : null;
  const usdBase100 =
    usdJanela.length >= 2 ? calcularBase100Nivel(usdJanela) : null;

  // Prioriza o calendário de dias úteis BCB/ANBIMA (CDI -> IMA-B -> USD -> IBOV)
  const serieCalendarioBase =
    cdiBase100 ?? imabBase100 ?? usdBase100 ?? ibovBase100;
  if (serieCalendarioBase === null) {
    throw new Error(
      "Nenhuma série investível possui observações suficientes na janela comum.",
    );
  }
  const datasCalendario = serieCalendarioBase.map((p) => p.data);

  // Agrupa todos os indicadores disponíveis numa única lista para calcular métricas, gráficos
  // e dashboard de forma genérica (evitando repetir ifs para cada ativo).
  interface SerieAtiva {
    codigo: string;
    nome: string;
    cor: string;
    corArea?: string;
    // true apenas para o CDI + 2% a.a.
    // serve para desenhá-lo com linha tracejada no gráfico Base 100 e tirá-lo do gráfico de drawdown.
    benchmark: boolean;
    // serie base 100 apenas nos dias reais do ativo (calc volatilidade, drawdown)
    propria: Cotacao[];
    // mesma série encaixada no eixo X único (`datasCalendario`) via forward-fill, usada nos gráficos
    alinhamento: ResultadoAlinhamento;
    // Começa null e é preenchida com a curva real mensal da Equaçao de Fisher
    realMensal: Cotacao[] | null;
  }

  const seriesAtivas: SerieAtiva[] = [];
  const adicionarSerie = (
    codigo: string,
    nome: string,
    cor: string,
    propria: Cotacao[] | null,
    opcoesSerie?: { benchmark?: boolean; corArea?: string },
  ): void => {
    // Ignora o indicador caso ele não esteja presente no banco (permite análise parcial)
    if (propria === null) {
      return;
    }
    // Se já é a série que definiu `datasCalendario` (normalmente CDI), pula o forward-fill
    const alinhamento =
      propria === serieCalendarioBase
        ? { alinhada: propria, diasPreenchidos: 0 }
        : alinharComForwardFill(datasCalendario, propria);
    seriesAtivas.push({
      codigo,
      nome,
      cor,
      corArea: opcoesSerie?.corArea,
      benchmark: opcoesSerie?.benchmark === true,
      propria,
      alinhamento,
      realMensal: null,
    });
  };

  adicionarSerie("CDI", "CDI", CORES.cdi, cdiBase100);
  adicionarSerie("CDI+2", "CDI + 2% a.a.", CORES.cdiMais2, cdiMais2Base100, {
    benchmark: true,
  });
  adicionarSerie("IMA-B", "IMA-B", CORES.imab, imabBase100, {
    corArea: "rgba(0, 158, 115, 0.14)",
  });
  adicionarSerie("IBOV", "Ibovespa", CORES.ibov, ibovBase100, {
    corArea: "rgba(213, 94, 0, 0.14)",
  });
  adicionarSerie("USD", "Dólar (PTAX)", CORES.usd, usdBase100, {
    corArea: "rgba(124, 58, 237, 0.10)",
  });

  // Curvas reais mensais pela Equação de Fisher (IPCA apenas deflaciona; não entra no gráfico nominal)
  if (ipcaBruto.length > 0) {
    for (const s of seriesAtivas) {
      const curvaReal = construirBase100RealMensal(
        s.alinhamento.alinhada,
        ipcaBruto,
      );
      if (curvaReal.length >= 2) {
        s.realMensal = curvaReal;
      }
    }
  }

  // Usa a primeira curva real como referência do calendário mensal (todas compartilham as mesmas datas
  // de fechamento com IPCA) e só habilita a seção/gráfico real se todas as séries tiverem curva válida
  const primeiraSerieReal =
    seriesAtivas.find((s) => s.realMensal !== null)?.realMensal ?? null;
  const temRetornoReal =
    primeiraSerieReal !== null &&
    seriesAtivas.every((s) => s.realMensal !== null);

  let periodoReal: ResumoAnalise["periodoReal"] = null;
  let ipcaMesesPeriodo: Cotacao[] = [];
  let ipcaAcumuladoPeriodoReal: number | null = null;
  let retornosIpcaAnual: Record<string, number> | null = null;

  if (temRetornoReal) {
    const dataFimReal =
      primeiraSerieReal[primeiraSerieReal.length - 1]?.data ?? dataFimComum;
    const mesInicioReal = dataInicioComum.slice(0, 7);
    const mesFimReal = dataFimReal.slice(0, 7);

    ipcaMesesPeriodo = ipcaBruto.filter(
      (p) =>
        p.data.slice(0, 7) >= mesInicioReal && p.data.slice(0, 7) <= mesFimReal,
    );
    ipcaAcumuladoPeriodoReal =
      ipcaMesesPeriodo.reduce((fator, p) => fator * (1 + p.valor / 100), 1) - 1;
    periodoReal = {
      inicio: dataInicioComum,
      fim: dataFimReal,
      mesesIpca: ipcaMesesPeriodo.length,
    };
    retornosIpcaAnual = calcularRetornosAnuaisIpca(
      ipcaBruto,
      mesInicioReal,
      mesFimReal,
    );
  } else {
    console.warn(
      "[analise] Aviso: IPCA ausente ou sem meses na janela comum; pulando retorno real (Fisher) e gráfico retorno_real_base100.png.",
    );
  }

  // Métricas de risco e retorno (sobre o calendário diário real de cada série)
  const metricas: MetricasRiscoRetorno[] = seriesAtivas.map((s) => {
    const ultimoNominal = s.propria[s.propria.length - 1]?.valor ?? 100;
    const ultimoReal =
      temRetornoReal && s.realMensal !== null
        ? (s.realMensal[s.realMensal.length - 1]?.valor ?? 100)
        : null;
    const dd = calcularDrawdownMaximo(s.propria);

    return {
      indicador: s.nome,
      retornoAcumuladoNominal: ultimoNominal / 100 - 1,
      retornoAcumuladoReal: ultimoReal !== null ? ultimoReal / 100 - 1 : null,
      volatilidadeAnualizada: calcularVolatilidadeAnualizada(s.propria),
      drawdownMaximo: dd.drawdownMaximo,
      dataPicoDrawdown: dd.dataPico,
      dataValeDrawdown: dd.dataVale,
    };
  });

  // Retornos por ano-calendário
  const anos = Object.keys(
    calcularRetornosAnuaisIndice(serieCalendarioBase),
  ).sort();
  const mapearAnos = (
    origem: Record<string, number>,
  ): Record<string, number | null> => {
    const saida: Record<string, number | null> = {};
    for (const ano of anos) {
      saida[ano] = origem[ano] ?? null;
    }
    return saida;
  };

  const retornosAnuais: Record<string, Record<string, number | null>> = {};
  for (const s of seriesAtivas) {
    retornosAnuais[s.nome] = mapearAnos(
      calcularRetornosAnuaisIndice(s.propria),
    );
  }
  if (retornosIpcaAnual !== null) {
    retornosAnuais["IPCA (inflação)"] = mapearAnos(retornosIpcaAnual);
  }

  const forwardFillIbovDias =
    seriesAtivas.find((s) => s.codigo === "IBOV")?.alinhamento
      .diasPreenchidos ?? 0;
  const forwardFillUsdDias =
    seriesAtivas.find((s) => s.codigo === "USD")?.alinhamento.diasPreenchidos ??
    0;

  const resumo: ResumoAnalise = {
    periodoNominal: {
      inicio: dataInicioComum,
      fim: dataFimComum,
      diasUteisCalendario: datasCalendario.length,
    },
    periodoReal,
    forwardFillIbovDias,
    forwardFillUsdDias,
    ipcaAcumuladoPeriodoReal,
    ...(indicadoresAusentes.length > 0 ? { indicadoresAusentes } : {}),
    metricas,
    retornosAnuais,
    anos,
  };

  // Geração dos gráficos PNG em output/
  fs.mkdirSync(pastaOutput, { recursive: true });

  const periodoNominalRotulo = `${formatarMesAnoCurto(dataInicioComum)} a ${formatarMesAnoCurto(dataFimComum)}`;
  const sufixoAusentes =
    indicadoresAusentes.length > 0
      ? ` Ausentes: ${indicadoresAusentes.join(", ")}.`
      : "";

  await renderizarGraficoPng(
    criarOpcaoGraficoBase100({
      titulo: `Retorno acumulado nominal — Base 100 (${periodoNominalRotulo})`,
      subtitulo:
        "Indicadores investíveis em base diária (IPCA excluído por não ser ativo investível)",
      datas: datasCalendario,
      series: seriesAtivas.map((s) => ({
        nome: s.nome,
        cor: s.cor,
        valores: s.alinhamento.alinhada.map((p) => Number(p.valor.toFixed(2))),
        tracejada: s.benchmark,
      })),
      mostrarLinhaBase100: false,
      notaRodape: `Fontes: BCB (SGS/Olinda), ANBIMA Data (IMA-B) e Yahoo Finance (^BVSP). Calendário (${datasCalendario.length} d.u.; ${forwardFillIbovDias} dias com forward-fill no Ibovespa).${sufixoAusentes}`,
    }),
    path.join(pastaOutput, "retorno_nominal_base100.png"),
  );

  if (temRetornoReal && periodoReal !== null) {
    const periodoRealRotulo = `${formatarMesAnoCurto(dataInicioComum)} a ${formatarMesAnoCurto(periodoReal.fim)}`;
    await renderizarGraficoPng(
      criarOpcaoGraficoBase100({
        titulo: `Retorno acumulado real (descontando IPCA) — Base 100 (${periodoRealRotulo})`,
        subtitulo:
          "Ganho real de poder de compra pela Equação de Fisher: (1 + r_nominal) / (1 + IPCA) - 1, em fechamentos mensais",
        datas: primeiraSerieReal.map((p) => p.data),
        series: seriesAtivas.map((s) => ({
          nome: s.nome,
          cor: s.cor,
          valores: (s.realMensal ?? []).map((p) => Number(p.valor.toFixed(2))),
          tracejada: s.benchmark,
        })),
        mostrarLinhaBase100: true,
        notaRodape: `Fontes: BCB (SGS/Olinda), ANBIMA Data (IMA-B) e Yahoo Finance (^BVSP). IPCA acumulado: ${formatarPercentual(ipcaAcumuladoPeriodoReal)} (${ipcaMesesPeriodo.length} meses).${sufixoAusentes}`,
      }),
      path.join(pastaOutput, "retorno_real_base100.png"),
    );
  }

  const seriesDrawdown: SerieDrawdownGrafico[] = seriesAtivas
    .filter((s) => !s.benchmark)
    .map((s) => ({
      nome: s.nome,
      cor: s.cor,
      valores: calcularSerieDrawdown(s.alinhamento.alinhada).map(
        (p) => p.valor,
      ),
      maxDrawdown: calcularDrawdownMaximo(s.propria),
      corArea: s.corArea,
    }));

  await renderizarGraficoPng(
    criarOpcaoGraficoDrawdown({
      datas: datasCalendario,
      series: seriesDrawdown,
      notaRodape: `Fontes: BCB (SGS/Olinda), ANBIMA Data (IMA-B) e Yahoo Finance (^BVSP). Período: ${formatarDataPtBr(dataInicioComum)} a ${formatarDataPtBr(dataFimComum)}.${sufixoAusentes}`,
    }),
    path.join(pastaOutput, "drawdown_historico.png"),
  );

  // Grava artefatos estruturados (JSON + Markdown) e dashboard HTML interativo em output/
  const tabelasMd = gerarMarkdownTabelas(resumo);
  fs.writeFileSync(
    path.join(pastaOutput, "resumo_metricas.json"),
    `${JSON.stringify(resumo, null, 2)}\n`,
    "utf8",
  );
  fs.writeFileSync(path.join(pastaOutput, "tabelas.md"), tabelasMd, "utf8");

  const caminhoDashboard = salvarDashboard(pastaOutput, {
    geradoEm: new Date().toISOString(),
    datasDiarias: datasCalendario,
    datasMensais: temRetornoReal ? primeiraSerieReal.map((p) => p.data) : [],
    ipcaMensal: ipcaMesesPeriodo,
    series: seriesAtivas.map((s) => {
      const datasReais = new Set(s.propria.map((p) => p.data));
      return {
        nome: s.nome,
        cor: s.cor,
        benchmark: s.benchmark,
        nominal: s.alinhamento.alinhada.map((p) => p.valor),
        diaReal: datasCalendario.map((d) => datasReais.has(d)),
        real:
          temRetornoReal && s.realMensal !== null
            ? s.realMensal.map((p) => p.valor)
            : [],
      };
    }),
    resumo,
  });

  console.log(
    `[analise] Gráficos, tabelas e dashboard (${caminhoDashboard}) gerados em ${pastaOutput}`,
  );
  console.log("");
  console.log(tabelasMd);

  return resumo;
}

// Permite rodar o módulo isoladamente (npm run analise) ou importado pelo orquestrador (src/index.ts)
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  execAnalise().catch((erro: unknown) => {
    console.error("Erro na análise financeira:", erro);
    process.exitCode = 1;
  });
}
