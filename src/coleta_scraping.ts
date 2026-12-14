import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSheet, type CellValue, type Row } from "read-excel-file/node";
import { abrirBanco, CAMINHO_BANCO_PADRAO } from "./armazenamento.js";
import {
  DATA_INICIAL_PADRAO,
  determinarDataInicialColeta,
} from "./coleta_api.js";
import type { Cotacao, IndicadorMetadata } from "./types.js";
import {
  aguardar,
  converterDataBrParaIso,
  converterNumeroDecimal,
  extrairMensagemErro,
  formatarDateUtcParaIso,
  obterDataHojeBrasilia,
  REGEX_DATA_ISO,
} from "./utils.js";

/**
 * URL oficial do arquivo histórico publicado pelo portal ANBIMA Data (botão "Histórico (XLS)"
 * da página de resultados diários do IMA-B). Apesar da extensão `.xls`, o binário é OOXML (`.xlsx`).
 * Escolhido em vez do formulário `ima-sh.asp` (~2.000 POSTs diários) para coletar toda a série
 * em 1 única requisição HTTP sem sobrecarregar o servidor.
 */
export const URL_HISTORICO_IMAB_ANBIMA =
  "https://s3-data-prd-use1-precos.s3.amazonaws.com/arquivos/indices-historico/IMAB-HISTORICO.xls";

const TIMEOUT_HTTP_MS = 25_000;
const MAX_TENTATIVAS_HTTP = 3;
const ATRASO_BASE_RETRY_MS = 1_000;
const LIMITE_VARIACAO_DIARIA_SANIDADE = 0.25;

const HEADERS_HTTP: Readonly<Record<string, string>> = {
  "User-Agent":
    "indicadores-mercado-pipeline/1.0 (Node.js; projeto-analise-financeira)",
  Accept: "application/octet-stream, application/vnd.ms-excel, */*",
};

export interface OpcoesColetaScraping {
  caminhoBanco?: string;
  dataInicialPadrao?: string;
  dataFinal?: string;
  urlArquivo?: string;
}

function normalizarTextoCabecalho(valor: unknown): string {
  if (typeof valor !== "string") {
    return "";
  }
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Verifica correspondência exata com o índice geral IMA-B, aceitando as duas grafias
 * publicadas pela ANBIMA (`"IMA-B"` e `"IMA - B"`) e rejeitando subíndices como `IMA-B 5` e `IMA-B 5+`.
 */
export function ehIndiceImaBExato(valor: unknown): boolean {
  if (typeof valor !== "string") {
    return false;
  }

  // Normaliza apenas espaços ao redor do hífen; mantém sufixos como "5" ou "5+" separados para rejeitá-los
  const normalizado = valor
    .trim()
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .toUpperCase();

  return normalizado === "IMA-B";
}

/**
 * Converte uma célula de data da planilha da ANBIMA (`Date` UTC, string `DD/MM/YYYY`,
 * string `YYYY-MM-DD` ou serial numérico Excel) para ISO `YYYY-MM-DD`.
 */
export function converterCelulaDataPlanilha(
  celula: CellValue | null | undefined,
  linhaNumero: number,
): string {
  if (celula instanceof Date) {
    if (Number.isNaN(celula.getTime())) {
      throw new Error(
        `Data inválida na linha ${linhaNumero} da planilha do IMA-B.`,
      );
    }
    return formatarDateUtcParaIso(celula);
  }

  if (typeof celula === "string") {
    const limpa = celula.trim();
    if (REGEX_DATA_ISO.test(limpa)) {
      return limpa;
    }
    return converterDataBrParaIso(limpa);
  }

  if (typeof celula === "number" && Number.isFinite(celula)) {
    // Sistema de data serial do Excel (1900): dia 0 = 1899-12-30 devido ao bug histórico de 1900-02-29
    const msUtc = Date.UTC(1899, 11, 30) + Math.trunc(celula) * 86_400_000;
    return formatarDateUtcParaIso(new Date(msUtc));
  }

  throw new Error(
    `Célula de data inesperada na linha ${linhaNumero} da planilha do IMA-B: ${String(celula)}.`,
  );
}

/**
 * Converte a célula de Número Índice da planilha da ANBIMA (número ou string BR) em número finito positivo.
 */
export function converterCelulaNumeroIndice(
  celula: CellValue | null | undefined,
  contexto: string,
): number {
  let valor: number;

  if (typeof celula === "number") {
    valor = celula;
  } else if (typeof celula === "string") {
    valor = converterNumeroDecimal(celula, contexto);
  } else {
    throw new Error(
      `Número índice inválido em ${contexto}: ${String(celula)}.`,
    );
  }

  if (!Number.isFinite(valor) || valor <= 0) {
    throw new Error(
      `Número índice fora de faixa positiva em ${contexto}: ${String(valor)}.`,
    );
  }

  return valor;
}

/**
 * Valida que a série do IMA-B não contém saltos diários anômalos (>25% em 1 dia útil),
 * protegendo contra erros silenciosos de parse de ponto/vírgula decimal.
 */
export function validarContinuidadeSerieImaB(
  cotacoes: readonly Cotacao[],
): void {
  for (let i = 1; i < cotacoes.length; i += 1) {
    const anterior = cotacoes[i - 1];
    const atual = cotacoes[i];
    if (anterior === undefined || atual === undefined) {
      continue;
    }

    const variacaoAbs = Math.abs(atual.valor / anterior.valor - 1);
    if (variacaoAbs > LIMITE_VARIACAO_DIARIA_SANIDADE) {
      throw new Error(
        `Salto diário anômalo no IMA-B entre ${anterior.data} (${anterior.valor}) e ${atual.data} (${atual.valor}): ${(variacaoAbs * 100).toFixed(2)}%.`,
      );
    }
  }
}

/**
 * Extrai a série histórica do `IMA-B` a partir das linhas lidas da planilha da ANBIMA,
 * localizando colunas pelo cabeçalho, aplicando filtro exato `IMA-B` e recortando `[dataInicial, dataFinal]`.
 */
export function parsearLinhasPlanilhaImaB(
  linhas: readonly Row[],
  dataInicial: string,
  dataFinal: string,
): Cotacao[] {
  let indiceCabecalho = -1;
  let colIndice = -1;
  let colData = -1;
  let colNumeroIndice = -1;

  for (let i = 0; i < Math.min(linhas.length, 20); i += 1) {
    const linha = linhas[i];
    if (linha === undefined) {
      continue;
    }

    const cabecalhos = linha.map(normalizarTextoCabecalho);
    const idxIndice = cabecalhos.findIndex((c) => c === "indice");
    const idxData = cabecalhos.findIndex((c) =>
      c.includes("data de referencia"),
    );
    const idxValor = cabecalhos.findIndex((c) => c.includes("numero indice"));

    if (idxIndice !== -1 && idxData !== -1 && idxValor !== -1) {
      indiceCabecalho = i;
      colIndice = idxIndice;
      colData = idxData;
      colNumeroIndice = idxValor;
      break;
    }
  }

  if (indiceCabecalho === -1) {
    throw new Error(
      'Cabeçalho esperado ("Índice", "Data de Referência", "Número Índice") não encontrado na planilha da ANBIMA.',
    );
  }

  const mapaPorData = new Map<string, number>();

  for (let i = indiceCabecalho + 1; i < linhas.length; i += 1) {
    const linha = linhas[i];
    if (linha === undefined) {
      continue;
    }

    const nomeIndice = linha[colIndice];
    if (!ehIndiceImaBExato(nomeIndice)) {
      continue;
    }

    const celulaData = linha[colData];
    const celulaValor = linha[colNumeroIndice];
    if (
      celulaData === null ||
      celulaData === undefined ||
      celulaValor === null ||
      celulaValor === undefined
    ) {
      continue;
    }

    const dataIso = converterCelulaDataPlanilha(celulaData, i + 1);
    if (dataIso < dataInicial || dataIso > dataFinal) {
      continue;
    }

    const valor = converterCelulaNumeroIndice(
      celulaValor,
      `IMA-B em ${dataIso} (linha ${i + 1})`,
    );
    mapaPorData.set(dataIso, valor);
  }

  const cotacoes = Array.from(mapaPorData.entries())
    .sort(([dataA], [dataB]) => dataA.localeCompare(dataB))
    .map(([data, valor]) => ({ data, valor }));

  validarContinuidadeSerieImaB(cotacoes);
  return cotacoes;
}

async function baixarBufferComRetry(
  url: string,
  contexto: string,
): Promise<Buffer> {
  let ultimoErro: unknown;

  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_HTTP; tentativa += 1) {
    try {
      const resposta = await fetch(url, {
        headers: HEADERS_HTTP,
        signal: AbortSignal.timeout(TIMEOUT_HTTP_MS),
      });

      if (!resposta.ok) {
        const retentavel = resposta.status === 429 || resposta.status >= 500;
        const erroHttp = new Error(
          `Erro HTTP ${resposta.status} ao baixar ${contexto} (${url}).`,
        );

        if (!retentavel || tentativa === MAX_TENTATIVAS_HTTP) {
          throw erroHttp;
        }

        ultimoErro = erroHttp;
      } else {
        const arrayBuffer = await resposta.arrayBuffer();
        if (arrayBuffer.byteLength === 0) {
          throw new Error(
            `Arquivo vazio recebido ao baixar ${contexto} (${url}).`,
          );
        }
        return Buffer.from(arrayBuffer);
      }
    } catch (erro: unknown) {
      ultimoErro = erro;
      const mensagem = extrairMensagemErro(erro);
      const erroDefinitivo =
        mensagem.startsWith("Erro HTTP 4") &&
        !mensagem.startsWith("Erro HTTP 429");

      if (erroDefinitivo || tentativa === MAX_TENTATIVAS_HTTP) {
        throw erro;
      }
    }

    await aguardar(ATRASO_BASE_RETRY_MS * tentativa);
  }

  throw new Error(
    `Falha após ${MAX_TENTATIVAS_HTTP} tentativas ao baixar ${contexto}: ${extrairMensagemErro(ultimoErro)}`,
  );
}

/**
 * Baixa a planilha histórica oficial do IMA-B publicada pela ANBIMA (sem API pronta)
 * e retorna as cotações diárias do número-índice no intervalo inclusivo `[dataInicial, dataFinal]`.
 */
export async function coletarImaBAnbima(
  dataInicial: string,
  dataFinal: string,
  urlArquivo: string = URL_HISTORICO_IMAB_ANBIMA,
): Promise<Cotacao[]> {
  const buffer = await baixarBufferComRetry(
    urlArquivo,
    "planilha histórica IMA-B (ANBIMA)",
  );
  const linhas = await readSheet(buffer);
  return parsearLinhasPlanilhaImaB(linhas, dataInicial, dataFinal);
}

const META_BASE_IMAB: Omit<IndicadorMetadata, "atualizadoEm"> = {
  codigo: "IMA-B",
  nome: "Índice de Mercado ANBIMA B (títulos públicos indexados ao IPCA)",
  frequencia: "diaria",
  unidade: "indice_pontos",
  fonte: "ANBIMA Data (IMAB-HISTORICO.xls)",
};

/**
 * Orquestra a coleta sem API pronta do IMA-B na ANBIMA com atualização incremental
 * e gravação idempotente no banco SQLite local.
 */
export async function execColetaScraping(
  opcoes?: OpcoesColetaScraping,
): Promise<void> {
  const caminhoBanco = opcoes?.caminhoBanco ?? CAMINHO_BANCO_PADRAO;
  const dataInicialPadrao = opcoes?.dataInicialPadrao ?? DATA_INICIAL_PADRAO;
  const dataFinal = opcoes?.dataFinal ?? obterDataHojeBrasilia();
  const urlArquivo = opcoes?.urlArquivo ?? URL_HISTORICO_IMAB_ANBIMA;

  console.log(
    `[coleta_scraping] Iniciando coleta do IMA-B na ANBIMA (alvo até ${dataFinal})...`,
  );

  const banco = await abrirBanco(caminhoBanco);

  try {
    const ultimaDataBanco = banco.buscarUltimaData("IMA-B");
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
        `[coleta_scraping] IMA-B: já atualizado até ${ultimaDataBanco} (nenhum download necessário).`,
      );
      return;
    }

    let cotacoes: Cotacao[];
    try {
      cotacoes = await coletarImaBAnbima(dataInicial, dataFinal, urlArquivo);
    } catch (erro: unknown) {
      if (ultimaDataBanco !== null) {
        const totalSalvo = banco.contarCotacoes("IMA-B");
        console.warn(
          `[coleta_scraping] Aviso: falha ao atualizar IMA-B incrementalmente (${extrairMensagemErro(erro)}). Mantendo ${totalSalvo} registros já salvos até ${ultimaDataBanco}.`,
        );
      } else {
        console.warn(
          `[coleta_scraping] Aviso: falha na carga inicial do IMA-B (${extrairMensagemErro(erro)}). Continuando pipeline sem esse indicador.`,
        );
      }
      return;
    }
    const atualizadoEm = new Date().toISOString();

    banco.salvarIndicador({
      ...META_BASE_IMAB,
      atualizadoEm,
    });

    const processados = banco.salvarCotacoes("IMA-B", cotacoes);
    const serieCompleta = banco.buscarCotacoes("IMA-B");
    const primeira = serieCompleta[0]?.data ?? "N/A";
    const ultima = serieCompleta[serieCompleta.length - 1]?.data ?? "N/A";

    console.log(
      `[coleta_scraping] IMA-B (${modo}): ${processados} registros coletados | total no banco: ${serieCompleta.length} (${primeira} a ${ultima}).`,
    );
  } finally {
    banco.fechar();
  }
}

// Permite rodar o módulo isoladamente (npm run coleta:scraping) ou importado pelo orquestrador (src/index.ts)
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  execColetaScraping().catch((erro: unknown) => {
    console.error("Erro na coleta por scraping:", erro);
    process.exitCode = 1;
  });
}
