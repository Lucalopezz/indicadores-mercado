import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrirBanco, CAMINHO_BANCO_PADRAO } from "./armazenamento.js";
import type { Cotacao, IndicadorMetadata } from "./types.js";
import {
  aguardar,
  converterDataBrParaIso,
  converterNumeroDecimal,
  extrairMensagemErro,
  extrairPartesDataIso,
  formatarDataSaoPaulo,
  isObjetoRegistro,
  obterDataHojeBrasilia,
  somarDiasUtc,
  validarDataIso,
} from "./utils.js";

export const DATA_INICIAL_PADRAO = "2019-01-01";

// Série oficial no BCB SGS da taxa CDI diária (% a.d.); Foi escolhida a 12 (e não a 4391 mensal ou 4389 anualizada) para  pontos diários
const CODIGO_SGS_CDI = 12;
// Série oficial no BCB SGS da variação mensal do IPCA/IBGE (% a.m.), usada para deflacionar retornos (Fisher)
const CODIGO_SGS_IPCA = 433;
// O BCB SGS limita consultas de séries diárias a 10 anos por requisição; fatias de 5 anos dão margem segura
const TAMANHO_FATIA_ANOS_BCB = 5;
// Intervalo educado entre fatias sequenciais para evitar rate limit (HTTP 429) na API pública do BCB
const PAUSA_ENTRE_FATIAS_BCB_MS = 300;
// 20s absorvem lentidões pontuais do BCB/Yahoo sem deixar o pipeline travado indefinidamente
const TIMEOUT_HTTP_MS = 20_000;
// Até 3 tentativas recuperam falhas transitórias (rede, 429, 5xx) sem atrasar demais quedas reais
const MAX_TENTATIVAS_HTTP = 3;
// Base do backoff linear (1s, 2s, ...) entre retentativas para dar fôlego à API remota antes de insistir
const ATRASO_BASE_RETRY_MS = 1_000;

const HEADERS_HTTP: Readonly<Record<string, string>> = {
  "User-Agent":
    "indicadores-mercado-pipeline/1.0 (Node.js; projeto-analise-financeira)",
  Accept: "application/json",
};

export interface JanelaDatas {
  inicio: string;
  fim: string;
}

export interface OpcoesColetaApi {
  caminhoBanco?: string;
  dataInicialPadrao?: string;
  dataFinal?: string;
}

/**
 * Converte data ISO (`YYYY-MM-DD`) para o formato esperado na query string do BCB SGS (`DD/MM/YYYY`).
 */
export function formatarDataParaBcb(dataIso: string): string {
  const { ano, mes, dia } = extrairPartesDataIso(dataIso);
  const diaStr = String(dia).padStart(2, "0");
  const mesStr = String(mes).padStart(2, "0");
  const anoStr = String(ano).padStart(4, "0");
  return `${diaStr}/${mesStr}/${anoStr}`;
}

/**
 * Define a data inicial de coleta: usa `dataInicialPadrao` na carga inicial ou retoma a partir
 * de `ultimaDataBanco` (inclusiva) na atualização incremental para absorver eventuais revisões.
 */
export function determinarDataInicialColeta(
  ultimaDataBanco: string | null,
  dataInicialPadrao: string = DATA_INICIAL_PADRAO,
): string {
  validarDataIso(dataInicialPadrao);

  if (ultimaDataBanco === null) {
    return dataInicialPadrao;
  }

  validarDataIso(ultimaDataBanco);

  // Pedir a partir da última data já salva (com UPSERT idempotente) captura eventuais revisões
  // recentes da fonte e evita abrir janelas vazias quando ainda não há novo pregão publicado
  return ultimaDataBanco > dataInicialPadrao
    ? ultimaDataBanco
    : dataInicialPadrao;
}

/**
 * Divide um intervalo inclusivo (`YYYY-MM-DD`) em janelas contíguas de até `tamanhoAnos` anos
 * sem sobreposição, respeitando o limite de 10 anos por requisição de séries diárias do BCB SGS.
 */
export function gerarJanelasBcb(
  dataInicial: string,
  dataFinal: string,
  tamanhoAnos: number = TAMANHO_FATIA_ANOS_BCB,
): JanelaDatas[] {
  validarDataIso(dataInicial);
  validarDataIso(dataFinal);

  if (!Number.isInteger(tamanhoAnos) || tamanhoAnos <= 0) {
    throw new Error(
      `tamanhoAnos deve ser inteiro positivo, recebido: ${String(tamanhoAnos)}.`,
    );
  }

  if (dataInicial > dataFinal) {
    return [];
  }

  // O BCB SGS limita consultas de séries diárias a janelas de até 10 anos por requisição;
  // fatiar em blocos de 5 anos mantém o pipeline à prova de futuro
  const janelas: JanelaDatas[] = [];
  let cursorInicio = dataInicial;

  while (cursorInicio <= dataFinal) {
    const { ano } = extrairPartesDataIso(cursorInicio);
    const fimBloco = `${String(ano + tamanhoAnos - 1).padStart(4, "0")}-12-31`;
    const cursorFim = fimBloco < dataFinal ? fimBloco : dataFinal;

    janelas.push({ inicio: cursorInicio, fim: cursorFim });
    cursorInicio = somarDiasUtc(cursorFim, 1);
  }

  return janelas;
}

function deduplicarEOrdenarCotacoes(cotacoes: readonly Cotacao[]): Cotacao[] {
  // Coloca no map para evitar data repetida
  const mapaPorData = new Map<string, number>();
  for (const cotacao of cotacoes) {
    mapaPorData.set(cotacao.data, cotacao.valor);
  }
  // Ordena por data ASC e retorna array de objetos { data, valor }
  return Array.from(mapaPorData.entries())
    .sort(([dataA], [dataB]) => dataA.localeCompare(dataB))
    .map(([data, valor]) => ({ data, valor }));
}

/**
 * Valida e converte o array JSON retornado pelo BCB SGS para `Cotacao[]` ordenado por `data ASC`,
 * ignorando observações com `valor` vazio/nulo e deduplicando por data.
 */
export function parsearRespostaBcb(
  payload: unknown,
  contexto: string,
): Cotacao[] {
  if (!Array.isArray(payload)) {
    throw new Error(
      `Resposta inesperada do BCB (${contexto}): esperado um array JSON.`,
    );
  }

  const cotacoes: Cotacao[] = [];

  for (const item of payload) {
    if (!isObjetoRegistro(item)) {
      throw new Error(
        `Item inválido na resposta do BCB (${contexto}): esperado objeto.`,
      );
    }

    const dataBruta = item["data"];
    const valorBruto = item["valor"];

    if (typeof dataBruta !== "string") {
      throw new Error(
        `Campo "data" inválido na resposta do BCB (${contexto}).`,
      );
    }

    if (valorBruto === null || valorBruto === undefined) {
      continue;
    }

    if (typeof valorBruto !== "string" && typeof valorBruto !== "number") {
      throw new Error(
        `Campo "valor" inválido na resposta do BCB (${contexto}).`,
      );
    }

    const valorTexto =
      typeof valorBruto === "number" ? String(valorBruto) : valorBruto.trim();
    if (valorTexto === "") {
      continue;
    }

    const dataIso = converterDataBrParaIso(dataBruta);
    const valor = converterNumeroDecimal(
      valorTexto,
      `${contexto} em ${dataIso}`,
    );
    cotacoes.push({ data: dataIso, valor });
  }

  return deduplicarEOrdenarCotacoes(cotacoes);
}

/**
 * Valida e extrai fechamentos diários (`close`) do endpoint `/v8/finance/chart` do Yahoo Finance,
 * convertendo timestamps Unix no fuso `America/Sao_Paulo`, descartando `null`/valores `<= 0`
 * e restringindo o resultado ao intervalo inclusivo `[dataInicial, dataFinal]`.
 */
export function parsearRespostaYahooChart(
  payload: unknown,
  dataInicial: string,
  dataFinal: string,
): Cotacao[] {
  validarDataIso(dataInicial);
  validarDataIso(dataFinal);

  if (!isObjetoRegistro(payload) || !isObjetoRegistro(payload["chart"])) {
    throw new Error(
      'Resposta inesperada do Yahoo Finance (^BVSP): campo "chart" ausente.',
    );
  }

  const chart = payload["chart"];
  if (chart["error"] !== null && chart["error"] !== undefined) {
    throw new Error(
      `Yahoo Finance (^BVSP) retornou erro: ${JSON.stringify(chart["error"])}.`,
    );
  }

  const results = chart["result"];
  if (
    !Array.isArray(results) ||
    results.length === 0 ||
    !isObjetoRegistro(results[0])
  ) {
    throw new Error(
      'Resposta inesperada do Yahoo Finance (^BVSP): "chart.result" vazio.',
    );
  }

  const resultado = results[0];
  const timestamps = resultado["timestamp"];
  if (timestamps === undefined || timestamps === null) {
    return [];
  }
  if (!Array.isArray(timestamps)) {
    throw new Error(
      'Campo "timestamp" inválido na resposta do Yahoo Finance (^BVSP).',
    );
  }

  const indicators = resultado["indicators"];
  if (!isObjetoRegistro(indicators) || !Array.isArray(indicators["quote"])) {
    throw new Error(
      'Campo "indicators.quote" inválido na resposta do Yahoo Finance (^BVSP).',
    );
  }

  const primeiroQuote = indicators["quote"][0];
  if (
    !isObjetoRegistro(primeiroQuote) ||
    !Array.isArray(primeiroQuote["close"])
  ) {
    throw new Error(
      'Campo "close" ausente na resposta do Yahoo Finance (^BVSP).',
    );
  }

  const fechamentos = primeiroQuote["close"];
  const cotacoes: Cotacao[] = [];

  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    const fechamento = fechamentos[i];

    // Yahoo Finance ocasionalmente retorna close: null em feriados locais ou falhas pontuais de feed
    if (typeof ts !== "number" || !Number.isFinite(ts)) {
      continue;
    }
    if (
      typeof fechamento !== "number" ||
      !Number.isFinite(fechamento) ||
      fechamento <= 0
    ) {
      continue;
    }

    const dataIso = formatarDataSaoPaulo(new Date(ts * 1000));
    if (dataIso < dataInicial || dataIso > dataFinal) {
      continue;
    }

    cotacoes.push({ data: dataIso, valor: fechamento });
  }

  return deduplicarEOrdenarCotacoes(cotacoes);
}

async function buscarJsonComRetry(
  url: string,
  contexto: string,
  opcoes?: { aceitarBcbSemDados?: boolean },
): Promise<unknown> {
  let ultimoErro: unknown;

  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_HTTP; tentativa += 1) {
    try {
      const resposta = await fetch(url, {
        headers: HEADERS_HTTP,
        signal: AbortSignal.timeout(TIMEOUT_HTTP_MS),
      });

      const corpoTexto = await resposta.text();

      // O BCB SGS devolve HTTP 404 ("Value(s) not found") quando uma janela válida não tem pregões
      if (
        resposta.status === 404 &&
        opcoes?.aceitarBcbSemDados === true &&
        corpoTexto.includes("Value(s) not found")
      ) {
        return [];
      }

      if (!resposta.ok) {
        const retentavel = resposta.status === 429 || resposta.status >= 500;
        const trecho = corpoTexto.slice(0, 200).replace(/\s+/g, " ").trim();
        const erroHttp = new Error(
          `Erro HTTP ${resposta.status} ao consultar ${contexto} (${url}): ${trecho}`,
        );

        if (!retentavel || tentativa === MAX_TENTATIVAS_HTTP) {
          throw erroHttp;
        }

        ultimoErro = erroHttp;
      } else {
        try {
          return JSON.parse(corpoTexto) as unknown;
        } catch (erroJson: unknown) {
          throw new Error(
            `JSON inválido retornado por ${contexto} (${url}): ${extrairMensagemErro(erroJson)}`,
          );
        }
      }
    } catch (erro: unknown) {
      ultimoErro = erro;
      // Erros definitivos de cliente (4xx) ou JSON inválido não devem ser repetidos
      const mensagem = extrairMensagemErro(erro);
      const erroDefinitivo =
        mensagem.startsWith("Erro HTTP 4") &&
        !mensagem.startsWith("Erro HTTP 429");

      if (erroDefinitivo || tentativa === MAX_TENTATIVAS_HTTP) {
        throw erro;
      }
    }

    const atrasoMs = ATRASO_BASE_RETRY_MS * tentativa;
    await aguardar(atrasoMs);
  }

  throw new Error(
    `Falha após ${MAX_TENTATIVAS_HTTP} tentativas ao consultar ${contexto}: ${extrairMensagemErro(ultimoErro)}`,
  );
}

/**
 * Consulta uma série histórica do BCB SGS (ex.: CDI `12` em `% a.d.`, IPCA `433` em `% a.m.`),
 * fatiando em blocos de 5 anos com pausa entre fatias e retry automático em falhas transitórias.
 */
export async function coletarSerieBcb(
  codigoSgs: number,
  nomeIndicador: string,
  dataInicial: string,
  dataFinal: string,
): Promise<Cotacao[]> {
  const janelas = gerarJanelasBcb(dataInicial, dataFinal);
  const todasCotacoes: Cotacao[] = [];

  for (let i = 0; i < janelas.length; i += 1) {
    const janela = janelas[i];
    if (janela === undefined) {
      continue;
    }

    const params = new URLSearchParams({
      formato: "json",
      dataInicial: formatarDataParaBcb(janela.inicio),
      dataFinal: formatarDataParaBcb(janela.fim),
    });
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigoSgs}/dados?${params.toString()}`;
    const contexto = `BCB SGS ${codigoSgs} (${nomeIndicador}: ${janela.inicio} a ${janela.fim})`;

    const payload = await buscarJsonComRetry(url, contexto, {
      aceitarBcbSemDados: true,
    });
    const cotacoesJanela = parsearRespostaBcb(payload, contexto);
    todasCotacoes.push(...cotacoesJanela);

    if (i < janelas.length - 1) {
      await aguardar(PAUSA_ENTRE_FATIAS_BCB_MS);
    }
  }

  return deduplicarEOrdenarCotacoes(todasCotacoes);
}

/**
 * Coleta fechamentos diários em pontos do Ibovespa (`^BVSP`) via endpoint público do Yahoo Finance
 * no intervalo inclusivo `[dataInicial, dataFinal]`.
 */
export async function coletarIbovespaYahoo(
  dataInicial: string,
  dataFinal: string,
): Promise<Cotacao[]> {
  const inicio = extrairPartesDataIso(dataInicial);
  const fim = extrairPartesDataIso(dataFinal);

  // period2 no Yahoo Finance funciona melhor com +1 dia em UTC para incluir o último pregão de dataFinal
  const period1 = Math.floor(
    Date.UTC(inicio.ano, inicio.mes - 1, inicio.dia) / 1000,
  );
  const period2 = Math.floor(
    Date.UTC(fim.ano, fim.mes - 1, fim.dia + 1) / 1000,
  );

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/%5EBVSP?interval=1d&period1=${period1}&period2=${period2}`;
  const contexto = `Yahoo Finance ^BVSP (${dataInicial} a ${dataFinal})`;

  const payload = await buscarJsonComRetry(url, contexto);
  return parsearRespostaYahooChart(payload, dataInicial, dataFinal);
}

/**
 * Converte data ISO (`YYYY-MM-DD`) para o formato `MM-DD-YYYY` exigido pelos parâmetros
 * `@dataInicial` e `@dataFinalCotacao` da API oficial BCB Olinda PTAX.
 */
export function formatarDataParaOlindaPtax(dataIso: string): string {
  const { ano, mes, dia } = extrairPartesDataIso(dataIso);
  const mesStr = String(mes).padStart(2, "0");
  const diaStr = String(dia).padStart(2, "0");
  const anoStr = String(ano).padStart(4, "0");
  return `${mesStr}-${diaStr}-${anoStr}`;
}

/**
 * Valida e extrai cotações diárias de venda (`cotacaoVenda`) do endpoint OData BCB Olinda PTAX,
 * filtrando o intervalo inclusivo `[dataInicial, dataFinal]`, deduplicando por data e ordenando.
 */
export function parsearRespostaPtaxOlinda(
  payload: unknown,
  dataInicial: string,
  dataFinal: string,
): Cotacao[] {
  validarDataIso(dataInicial, "dataInicial PTAX");
  validarDataIso(dataFinal, "dataFinal PTAX");

  if (!isObjetoRegistro(payload) || !Array.isArray(payload["value"])) {
    throw new Error(
      'Resposta inesperada do BCB Olinda (PTAX): campo "value" ausente ou inválido.',
    );
  }

  const cotacoes: Cotacao[] = [];

  for (const item of payload["value"]) {
    if (!isObjetoRegistro(item)) {
      throw new Error(
        "Item inválido na resposta do BCB Olinda (PTAX): esperado objeto.",
      );
    }

    const dataHora = item["dataHoraCotacao"];
    const venda = item["cotacaoVenda"];

    if (typeof dataHora !== "string" || dataHora.length < 10) {
      throw new Error(
        `Campo "dataHoraCotacao" inválido no BCB Olinda (PTAX): ${String(dataHora)}.`,
      );
    }
    if (typeof venda !== "number" || !Number.isFinite(venda) || venda <= 0) {
      continue;
    }

    const dataIso = dataHora.slice(0, 10);
    validarDataIso(dataIso, "dataHoraCotacao PTAX");

    if (dataIso < dataInicial || dataIso > dataFinal) {
      continue;
    }

    cotacoes.push({ data: dataIso, valor: venda });
  }

  return deduplicarEOrdenarCotacoes(cotacoes);
}

/**
 * Coleta a taxa diária de venda do Dólar comercial PTAX (`R$/US$`) pela API oficial BCB Olinda
 * no intervalo inclusivo `[dataInicial, dataFinal]`. Preferida ao SGS série 1 por retornar toda
 * a série em 1 requisição sem limite de 10 anos e sem HTTP 404 em fins de semana.
 */
export async function coletarDolarPtaxOlinda(
  dataInicial: string,
  dataFinal: string,
): Promise<Cotacao[]> {
  const inicioOlinda = formatarDataParaOlindaPtax(dataInicial);
  const fimOlinda = formatarDataParaOlindaPtax(dataFinal);

  const url =
    `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/` +
    `CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)` +
    `?@dataInicial='${inicioOlinda}'&@dataFinalCotacao='${fimOlinda}'` +
    `&$format=json&$select=cotacaoVenda,dataHoraCotacao`;
  const contexto = `BCB Olinda PTAX (${dataInicial} a ${dataFinal})`;

  const payload = await buscarJsonComRetry(url, contexto);
  return parsearRespostaPtaxOlinda(payload, dataInicial, dataFinal);
}

interface ConfiguracaoIndicadorApi {
  metaBase: Omit<IndicadorMetadata, "atualizadoEm">;
  coletar: (dataInicial: string, dataFinal: string) => Promise<Cotacao[]>;
}

const INDICADORES_API: readonly ConfiguracaoIndicadorApi[] = [
  {
    metaBase: {
      codigo: "CDI",
      nome: "Certificado de Depósito Interbancário (taxa diária)",
      frequencia: "diaria",
      unidade: "taxa_percentual",
      fonte: `BCB SGS (série ${CODIGO_SGS_CDI})`,
    },
    coletar: (inicio, fim) =>
      coletarSerieBcb(CODIGO_SGS_CDI, "CDI", inicio, fim),
  },
  {
    metaBase: {
      codigo: "IPCA",
      nome: "Índice Nacional de Preços ao Consumidor Amplo (variação mensal)",
      frequencia: "mensal",
      unidade: "taxa_percentual",
      fonte: `BCB SGS (série ${CODIGO_SGS_IPCA})`,
    },
    coletar: (inicio, fim) =>
      coletarSerieBcb(CODIGO_SGS_IPCA, "IPCA", inicio, fim),
  },
  {
    metaBase: {
      codigo: "IBOV",
      nome: "Ibovespa (fechamento diário em pontos)",
      frequencia: "diaria",
      unidade: "indice_pontos",
      fonte: "Yahoo Finance (^BVSP)",
    },
    coletar: (inicio, fim) => coletarIbovespaYahoo(inicio, fim),
  },
  {
    metaBase: {
      codigo: "USD",
      nome: "Dólar Comercial PTAX (venda, fechamento diário em R$/US$)",
      frequencia: "diaria",
      unidade: "indice_pontos",
      fonte: "BCB Olinda (PTAX venda)",
    },
    coletar: (inicio, fim) => coletarDolarPtaxOlinda(inicio, fim),
  },
];

/**
 * Orquestra a coleta incremental e idempotente de CDI, IPCA, Ibovespa e Dólar PTAX via API,
 * gravando metadados e cotações brutas no banco SQLite local.
 */
export async function execColetaApi(opcoes?: OpcoesColetaApi): Promise<void> {
  const caminhoBanco = opcoes?.caminhoBanco ?? CAMINHO_BANCO_PADRAO;
  const dataInicialPadrao = opcoes?.dataInicialPadrao ?? DATA_INICIAL_PADRAO;
  const dataFinal = opcoes?.dataFinal ?? obterDataHojeBrasilia();

  console.log(
    `[coleta_api] Iniciando coleta via API (alvo até ${dataFinal})...`,
  );

  const banco = await abrirBanco(caminhoBanco);
  const falhas: string[] = [];

  try {
    for (const item of INDICADORES_API) {
      const { codigo } = item.metaBase;
      const ultimaDataBanco = banco.buscarUltimaData(codigo);
      const dataInicial = determinarDataInicialColeta(
        ultimaDataBanco,
        dataInicialPadrao,
      );
      const modo =
        ultimaDataBanco === null
          ? `carga inicial desde ${dataInicial}`
          : `atualização incremental desde ${dataInicial}`;

      if (dataInicial > dataFinal) {
        console.log(
          `[coleta_api] ${codigo}: já atualizado até ${ultimaDataBanco} (nenhuma requisição necessária).`,
        );
        continue;
      }

      let cotacoes: Cotacao[];
      try {
        cotacoes = await item.coletar(dataInicial, dataFinal);
      } catch (erro: unknown) {
        // Instabilidades de uma fonte externa (ex.: BCB SGS fora do ar com HTTP 503) não devem
        // impedir a coleta dos demais indicadores nem apagar histórico já persistido no SQLite
        falhas.push(codigo);
        if (ultimaDataBanco !== null) {
          const totalSalvo = banco.contarCotacoes(codigo);
          console.warn(
            `[coleta_api] Aviso: falha ao atualizar ${codigo} incrementalmente (${extrairMensagemErro(erro)}). Mantendo ${totalSalvo} registros já salvos até ${ultimaDataBanco}.`,
          );
        } else {
          console.warn(
            `[coleta_api] Aviso: falha na carga inicial de ${codigo} (${extrairMensagemErro(erro)}). Continuando coleta dos demais indicadores.`,
          );
        }
        continue;
      }

      const atualizadoEm = new Date().toISOString();

      banco.salvarIndicador({
        ...item.metaBase,
        atualizadoEm,
      });

      const processados = banco.salvarCotacoes(codigo, cotacoes);
      const serieCompleta = banco.buscarCotacoes(codigo);
      const primeira = serieCompleta[0]?.data ?? "N/A";
      const ultima = serieCompleta[serieCompleta.length - 1]?.data ?? "N/A";

      console.log(
        `[coleta_api] ${codigo} (${modo}): ${processados} registros coletados | total no banco: ${serieCompleta.length} (${primeira} a ${ultima}).`,
      );
    }

    if (falhas.length > 0) {
      console.warn(
        `[coleta_api] Concluída com falhas parciais em: ${falhas.join(", ")}.`,
      );
    }
  } finally {
    banco.fechar();
  }
}

// Permite rodar o módulo isoladamente (npm run coleta:api) ou importado pelo orquestrador (src/index.ts)
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  execColetaApi().catch((erro: unknown) => {
    console.error("Erro na coleta por API:", erro);
    process.exitCode = 1;
  });
}
