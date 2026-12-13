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
  periodoReal: { inicio: string; fim: string; mesesIpca: number };
  forwardFillIbovDias: number;
  forwardFillUsdDias: number;
  ipcaAcumuladoPeriodoReal: number;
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

function criarOpcaoGraficoDrawdown(params: {
  datas: readonly string[];
  ddCdi: readonly number[];
  ddImab: readonly number[];
  ddIbov: readonly number[];
  ddUsd: readonly number[];
  maxImab: ResultadoDrawdown;
  maxIbov: ResultadoDrawdown;
  maxUsd: ResultadoDrawdown;
  notaRodape: string;
}): EChartsOption {
  const rotuloCdi = "CDI  (máx.: 0,00%)";
  const rotuloImab = `IMA-B  (máx.: ${formatarPercentual(params.maxImab.drawdownMaximo, false)} em ${formatarMesAnoCurto(params.maxImab.dataVale)})`;
  const rotuloIbov = `Ibovespa  (máx.: ${formatarPercentual(params.maxIbov.drawdownMaximo, false)} em ${formatarMesAnoCurto(params.maxIbov.dataVale)})`;
  const rotuloUsd = `Dólar (PTAX)  (máx.: ${formatarPercentual(params.maxUsd.drawdownMaximo, false)} em ${formatarMesAnoCurto(params.maxUsd.dataVale)})`;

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
      data: [rotuloCdi, rotuloImab, rotuloIbov, rotuloUsd],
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
      min: -55,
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
    series: [
      {
        name: rotuloCdi,
        type: "line",
        data: params.ddCdi.map((v) => Number((v * 100).toFixed(4))),
        showSymbol: false,
        lineStyle: { color: CORES.cdi, width: 2 },
        itemStyle: { color: CORES.cdi },
      },
      {
        name: rotuloImab,
        type: "line",
        data: params.ddImab.map((v) => Number((v * 100).toFixed(4))),
        showSymbol: false,
        lineStyle: { color: CORES.imab, width: 2.2 },
        itemStyle: { color: CORES.imab },
        areaStyle: { color: "rgba(0, 158, 115, 0.14)" },
      },
      {
        name: rotuloIbov,
        type: "line",
        data: params.ddIbov.map((v) => Number((v * 100).toFixed(4))),
        showSymbol: false,
        lineStyle: { color: CORES.ibov, width: 2.2 },
        itemStyle: { color: CORES.ibov },
        areaStyle: { color: "rgba(213, 94, 0, 0.14)" },
      },
      {
        name: rotuloUsd,
        type: "line",
        data: params.ddUsd.map((v) => Number((v * 100).toFixed(4))),
        showSymbol: false,
        lineStyle: { color: CORES.usd, width: 2 },
        itemStyle: { color: CORES.usd },
        areaStyle: { color: "rgba(124, 58, 237, 0.10)" },
      },
    ],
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
  ];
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

  linhasAnuais.push(
    "",
    `> *\\* Período parcial de ${ultimoAno}: investíveis até ${formatarDataPtBr(resumo.periodoNominal.fim)}; IPCA oficial divulgado até ${formatarMesAnoCurto(resumo.periodoReal.fim)}.*`,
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

  linhasAnuais.push(
    "",
    `> *\\* Retorno nominal, volatilidade e drawdown cobrem ${formatarDataPtBr(resumo.periodoNominal.inicio)} a ${formatarDataPtBr(resumo.periodoNominal.fim)} (${resumo.periodoNominal.diasUteisCalendario} dias úteis BCB/ANBIMA; ${resumo.forwardFillIbovDias} dias com forward-fill no Ibovespa apenas para alinhamento visual do gráfico diário). Retorno real pela Equação de Fisher cobre ${formatarDataPtBr(resumo.periodoReal.inicio)} a ${formatarDataPtBr(resumo.periodoReal.fim)} (${resumo.periodoReal.mesesIpca} meses de IPCA acumulado: ${formatarPercentual(resumo.ipcaAcumuladoPeriodoReal)}).*`,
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

  if (
    cdiBruto.length === 0 ||
    ipcaBruto.length === 0 ||
    imabBruto.length === 0 ||
    ibovBruto.length === 0 ||
    usdBruto.length === 0
  ) {
    throw new Error(
      "Banco incompleto para análise. Execute `npm run coleta:api` e `npm run coleta:scraping` antes de rodar `npm run analise`.",
    );
  }

  // Determina a janela comum dos investíveis diários
  const dataInicioComum = [
    cdiBruto[0]?.data ?? "",
    imabBruto[0]?.data ?? "",
    ibovBruto[0]?.data ?? "",
    usdBruto[0]?.data ?? "",
  ].sort()[3]!;

  const dataFimComum = [
    cdiBruto[cdiBruto.length - 1]?.data ?? "",
    imabBruto[imabBruto.length - 1]?.data ?? "",
    ibovBruto[ibovBruto.length - 1]?.data ?? "",
    usdBruto[usdBruto.length - 1]?.data ?? "",
  ].sort()[0]!;

  const cdiJanela = cdiBruto.filter(
    (p) => p.data >= dataInicioComum && p.data <= dataFimComum,
  );
  const imabJanela = imabBruto.filter(
    (p) => p.data >= dataInicioComum && p.data <= dataFimComum,
  );
  const ibovJanela = ibovBruto.filter(
    (p) => p.data >= dataInicioComum && p.data <= dataFimComum,
  );
  const usdJanela = usdBruto.filter(
    (p) => p.data >= dataInicioComum && p.data <= dataFimComum,
  );

  // Calcula índices acumulados no calendário oficial de cada ativo (evita perder dias de juros do CDI
  // ou distorcer a volatilidade do Ibovespa com zeros artificiais em feriados locais da B3)
  const cdiBase100 = calcularBase100TaxaPercentual(cdiJanela);
  const cdiMais2Base100 = calcularBase100TaxaPercentual(
    cdiJanela,
    SPREAD_BENCHMARK_ANUAL,
  );
  const imabBase100 = calcularBase100Nivel(imabJanela);
  const ibovBase100 = calcularBase100Nivel(ibovJanela);
  const usdBase100 = calcularBase100Nivel(usdJanela);

  const datasCalendario = cdiBase100.map((p) => p.data);
  const imabAlinhado = alinharComForwardFill(datasCalendario, imabBase100);
  const ibovAlinhado = alinharComForwardFill(datasCalendario, ibovBase100);
  const usdAlinhado = alinharComForwardFill(datasCalendario, usdBase100);

  // Curvas reais mensais pela Equação de Fisher (IPCA apenas deflaciona; não entra no gráfico nominal)
  const cdiRealMensal = construirBase100RealMensal(cdiBase100, ipcaBruto);
  const cdiMais2RealMensal = construirBase100RealMensal(
    cdiMais2Base100,
    ipcaBruto,
  );
  const imabRealMensal = construirBase100RealMensal(
    imabAlinhado.alinhada,
    ipcaBruto,
  );
  const ibovRealMensal = construirBase100RealMensal(
    ibovAlinhado.alinhada,
    ipcaBruto,
  );
  const usdRealMensal = construirBase100RealMensal(
    usdAlinhado.alinhada,
    ipcaBruto,
  );

  const dataFimReal =
    cdiRealMensal[cdiRealMensal.length - 1]?.data ?? dataFimComum;
  const mesInicioReal = dataInicioComum.slice(0, 7);
  const mesFimReal = dataFimReal.slice(0, 7);

  const ipcaMesesPeriodo = ipcaBruto.filter(
    (p) =>
      p.data.slice(0, 7) >= mesInicioReal && p.data.slice(0, 7) <= mesFimReal,
  );
  const ipcaAcumuladoPeriodoReal =
    ipcaMesesPeriodo.reduce((fator, p) => fator * (1 + p.valor / 100), 1) - 1;

  // Métricas de risco e retorno (sobre o calendário diário real de cada série)
  const montarMetrica = (
    indicador: string,
    serieNominalPropria: readonly Cotacao[],
    serieRealMensal: readonly Cotacao[],
  ): MetricasRiscoRetorno => {
    const ultimoNominal =
      serieNominalPropria[serieNominalPropria.length - 1]?.valor ?? 100;
    const ultimoReal =
      serieRealMensal[serieRealMensal.length - 1]?.valor ?? 100;
    const dd = calcularDrawdownMaximo(serieNominalPropria);

    return {
      indicador,
      retornoAcumuladoNominal: ultimoNominal / 100 - 1,
      retornoAcumuladoReal: ultimoReal / 100 - 1,
      volatilidadeAnualizada:
        calcularVolatilidadeAnualizada(serieNominalPropria),
      drawdownMaximo: dd.drawdownMaximo,
      dataPicoDrawdown: dd.dataPico,
      dataValeDrawdown: dd.dataVale,
    };
  };

  const metricas: MetricasRiscoRetorno[] = [
    montarMetrica("CDI", cdiBase100, cdiRealMensal),
    montarMetrica("CDI + 2% a.a.", cdiMais2Base100, cdiMais2RealMensal),
    montarMetrica("IMA-B", imabBase100, imabRealMensal),
    montarMetrica("Ibovespa", ibovBase100, ibovRealMensal),
    montarMetrica("Dólar (PTAX)", usdBase100, usdRealMensal),
  ];

  // Retornos por ano-calendário
  const retornosCdiAnual = calcularRetornosAnuaisIndice(cdiBase100);
  const retornosCdiMais2Anual = calcularRetornosAnuaisIndice(cdiMais2Base100);
  const retornosImabAnual = calcularRetornosAnuaisIndice(imabBase100);
  const retornosIbovAnual = calcularRetornosAnuaisIndice(ibovBase100);
  const retornosUsdAnual = calcularRetornosAnuaisIndice(usdBase100);
  const retornosIpcaAnual = calcularRetornosAnuaisIpca(
    ipcaBruto,
    mesInicioReal,
    mesFimReal,
  );

  const anos = Object.keys(retornosCdiAnual).sort();
  const mapearAnos = (
    origem: Record<string, number>,
  ): Record<string, number | null> => {
    const saida: Record<string, number | null> = {};
    for (const ano of anos) {
      saida[ano] = origem[ano] ?? null;
    }
    return saida;
  };

  const resumo: ResumoAnalise = {
    periodoNominal: {
      inicio: dataInicioComum,
      fim: dataFimComum,
      diasUteisCalendario: datasCalendario.length,
    },
    periodoReal: {
      inicio: dataInicioComum,
      fim: dataFimReal,
      mesesIpca: ipcaMesesPeriodo.length,
    },
    forwardFillIbovDias: ibovAlinhado.diasPreenchidos,
    forwardFillUsdDias: usdAlinhado.diasPreenchidos,
    ipcaAcumuladoPeriodoReal,
    metricas,
    retornosAnuais: {
      CDI: mapearAnos(retornosCdiAnual),
      "CDI + 2% a.a.": mapearAnos(retornosCdiMais2Anual),
      "IMA-B": mapearAnos(retornosImabAnual),
      Ibovespa: mapearAnos(retornosIbovAnual),
      "Dólar (PTAX)": mapearAnos(retornosUsdAnual),
      "IPCA (inflação)": mapearAnos(retornosIpcaAnual),
    },
    anos,
  };

  // Geração dos 3 gráficos PNG em output/
  fs.mkdirSync(pastaOutput, { recursive: true });

  const periodoNominalRotulo = `${formatarMesAnoCurto(dataInicioComum)} a ${formatarMesAnoCurto(dataFimComum)}`;
  const periodoRealRotulo = `${formatarMesAnoCurto(dataInicioComum)} a ${formatarMesAnoCurto(dataFimReal)}`;

  await renderizarGraficoPng(
    criarOpcaoGraficoBase100({
      titulo: `Retorno acumulado nominal — Base 100 (${periodoNominalRotulo})`,
      subtitulo:
        "Indicadores investíveis em base diária (IPCA excluído por não ser ativo investível; inclui benchmark CDI + 2% a.a.)",
      datas: datasCalendario,
      series: [
        {
          nome: "CDI",
          cor: CORES.cdi,
          valores: cdiBase100.map((p) => Number(p.valor.toFixed(2))),
        },
        {
          nome: "CDI + 2% a.a.",
          cor: CORES.cdiMais2,
          valores: cdiMais2Base100.map((p) => Number(p.valor.toFixed(2))),
          tracejada: true,
        },
        {
          nome: "IMA-B",
          cor: CORES.imab,
          valores: imabAlinhado.alinhada.map((p) => Number(p.valor.toFixed(2))),
        },
        {
          nome: "Ibovespa",
          cor: CORES.ibov,
          valores: ibovAlinhado.alinhada.map((p) => Number(p.valor.toFixed(2))),
        },
        {
          nome: "Dólar (PTAX)",
          cor: CORES.usd,
          valores: usdAlinhado.alinhada.map((p) => Number(p.valor.toFixed(2))),
        },
      ],
      mostrarLinhaBase100: false,
      notaRodape: `Fontes: BCB (SGS CDI 12 e Olinda PTAX), ANBIMA Data (IMA-B) e Yahoo Finance (^BVSP). Calendário BCB/ANBIMA (${datasCalendario.length} d.u.; ${ibovAlinhado.diasPreenchidos} dias com forward-fill no Ibovespa).`,
    }),
    path.join(pastaOutput, "retorno_nominal_base100.png"),
  );

  await renderizarGraficoPng(
    criarOpcaoGraficoBase100({
      titulo: `Retorno acumulado real (descontando IPCA) — Base 100 (${periodoRealRotulo})`,
      subtitulo:
        "Ganho real de poder de compra pela Equação de Fisher: (1 + r_nominal) / (1 + IPCA) - 1, em fechamentos mensais",
      datas: cdiRealMensal.map((p) => p.data),
      series: [
        {
          nome: "CDI",
          cor: CORES.cdi,
          valores: cdiRealMensal.map((p) => Number(p.valor.toFixed(2))),
        },
        {
          nome: "CDI + 2% a.a.",
          cor: CORES.cdiMais2,
          valores: cdiMais2RealMensal.map((p) => Number(p.valor.toFixed(2))),
          tracejada: true,
        },
        {
          nome: "IMA-B",
          cor: CORES.imab,
          valores: imabRealMensal.map((p) => Number(p.valor.toFixed(2))),
        },
        {
          nome: "Ibovespa",
          cor: CORES.ibov,
          valores: ibovRealMensal.map((p) => Number(p.valor.toFixed(2))),
        },
        {
          nome: "Dólar (PTAX)",
          cor: CORES.usd,
          valores: usdRealMensal.map((p) => Number(p.valor.toFixed(2))),
        },
      ],
      mostrarLinhaBase100: true,
      notaRodape: `Fontes: BCB (SGS CDI 12, IPCA 433 e Olinda PTAX), ANBIMA Data (IMA-B) e Yahoo Finance (^BVSP). IPCA acumulado: ${formatarPercentual(ipcaAcumuladoPeriodoReal)} (${ipcaMesesPeriodo.length} meses).`,
    }),
    path.join(pastaOutput, "retorno_real_base100.png"),
  );

  const ddCdiSerie = calcularSerieDrawdown(cdiBase100);
  const ddImabSerie = calcularSerieDrawdown(imabAlinhado.alinhada);
  const ddIbovSerie = calcularSerieDrawdown(ibovAlinhado.alinhada);
  const ddUsdSerie = calcularSerieDrawdown(usdAlinhado.alinhada);
  const maxImab = calcularDrawdownMaximo(imabBase100);
  const maxIbov = calcularDrawdownMaximo(ibovBase100);
  const maxUsd = calcularDrawdownMaximo(usdBase100);

  await renderizarGraficoPng(
    criarOpcaoGraficoDrawdown({
      datas: datasCalendario,
      ddCdi: ddCdiSerie.map((p) => p.valor),
      ddImab: ddImabSerie.map((p) => p.valor),
      ddIbov: ddIbovSerie.map((p) => p.valor),
      ddUsd: ddUsdSerie.map((p) => p.valor),
      maxImab,
      maxIbov,
      maxUsd,
      notaRodape: `Fontes: BCB (SGS CDI 12 e Olinda PTAX), ANBIMA Data (IMA-B) e Yahoo Finance (^BVSP). Período: ${formatarDataPtBr(dataInicioComum)} a ${formatarDataPtBr(dataFimComum)}.`,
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

  const datasImabReais = new Set(imabBase100.map((p) => p.data));
  const datasIbovReais = new Set(ibovBase100.map((p) => p.data));
  const datasUsdReais = new Set(usdBase100.map((p) => p.data));
  const todosDiasReais = datasCalendario.map(() => true);

  const caminhoDashboard = salvarDashboard(pastaOutput, {
    geradoEm: new Date().toISOString(),
    datasDiarias: datasCalendario,
    datasMensais: cdiRealMensal.map((p) => p.data),
    ipcaMensal: ipcaMesesPeriodo,
    series: [
      {
        nome: "CDI",
        cor: CORES.cdi,
        benchmark: false,
        nominal: cdiBase100.map((p) => p.valor),
        diaReal: todosDiasReais,
        real: cdiRealMensal.map((p) => p.valor),
      },
      {
        nome: "CDI + 2% a.a.",
        cor: CORES.cdiMais2,
        benchmark: true,
        nominal: cdiMais2Base100.map((p) => p.valor),
        diaReal: todosDiasReais,
        real: cdiMais2RealMensal.map((p) => p.valor),
      },
      {
        nome: "IMA-B",
        cor: CORES.imab,
        benchmark: false,
        nominal: imabAlinhado.alinhada.map((p) => p.valor),
        diaReal: datasCalendario.map((d) => datasImabReais.has(d)),
        real: imabRealMensal.map((p) => p.valor),
      },
      {
        nome: "Ibovespa",
        cor: CORES.ibov,
        benchmark: false,
        nominal: ibovAlinhado.alinhada.map((p) => p.valor),
        diaReal: datasCalendario.map((d) => datasIbovReais.has(d)),
        real: ibovRealMensal.map((p) => p.valor),
      },
      {
        nome: "Dólar (PTAX)",
        cor: CORES.usd,
        benchmark: false,
        nominal: usdAlinhado.alinhada.map((p) => p.valor),
        diaReal: datasCalendario.map((d) => datasUsdReais.has(d)),
        real: usdRealMensal.map((p) => p.valor),
      },
    ],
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
