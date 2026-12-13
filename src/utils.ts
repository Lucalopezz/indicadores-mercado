// Formato ISO 8601 simplificado YYYY-MM-DD (ano-mês-dia) adotado no banco e nos cálculos
export const REGEX_DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const REGEX_DATA_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;

// Locale 'en-CA' produz exatamente YYYY-MM-DD; fuso de São Paulo alinha com o calendário da B3/BCB
const FORMATADOR_DATA_SAO_PAULO = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Extrai a mensagem legível de um erro desconhecido (`unknown`) capturado em blocos `catch`.
 */
export function extrairMensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

/**
 * Pausa a execução assíncrona pelo intervalo informado em milissegundos (usado em retries e pausas éticas).
 */
export function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Type guard que verifica se um valor `unknown` é um objeto simples (não nulo e não array).
 */
export function isObjetoRegistro(
  valor: unknown,
): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/**
 * Formata partes numéricas de uma data (`ano`, `mes`, `dia`) no padrão ISO `YYYY-MM-DD`.
 */
export function formatarPartesDataIso(
  ano: number,
  mes: number,
  dia: number,
): string {
  const anoStr = String(ano).padStart(4, "0");
  const mesStr = String(mes).padStart(2, "0");
  const diaStr = String(dia).padStart(2, "0");
  return `${anoStr}-${mesStr}-${diaStr}`;
}

/**
 * Converte uma instância `Date` para string ISO `YYYY-MM-DD` usando componentes UTC,
 * evitando deslocamentos de dia causados por fuso horário local.
 */
export function formatarDateUtcParaIso(data: Date): string {
  return formatarPartesDataIso(
    data.getUTCFullYear(),
    data.getUTCMonth() + 1,
    data.getUTCDate(),
  );
}

/**
 * Valida que uma string está no formato ISO `YYYY-MM-DD` e corresponde a uma data existente
 * no calendário via `Date.UTC` (ex.: rejeita `2024-02-30`).
 */
export function validarDataIso(dataIso: string, contexto?: string): void {
  const sufixoContexto = contexto !== undefined ? ` em ${contexto}` : "";
  const match = REGEX_DATA_ISO.exec(dataIso);
  if (match === null) {
    throw new Error(
      `Data ISO inválida${sufixoContexto}: "${dataIso}". Esperado YYYY-MM-DD.`,
    );
  }

  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);

  // Usa Date.UTC para validar o calendário sem interferência de fuso horário local
  const dataUtc = new Date(Date.UTC(ano, mes - 1, dia));
  const valida =
    dataUtc.getUTCFullYear() === ano &&
    dataUtc.getUTCMonth() === mes - 1 &&
    dataUtc.getUTCDate() === dia;

  if (!valida) {
    throw new Error(
      `Data ISO inexistente no calendário${sufixoContexto}: "${dataIso}".`,
    );
  }
}

/**
 * Extrai `{ ano, mes, dia }` de uma data ISO `YYYY-MM-DD` após validá-la com `validarDataIso`.
 */
export function extrairPartesDataIso(
  dataIso: string,
  contexto?: string,
): { ano: number; mes: number; dia: number } {
  validarDataIso(dataIso, contexto);
  return {
    ano: Number(dataIso.slice(0, 4)),
    mes: Number(dataIso.slice(5, 7)),
    dia: Number(dataIso.slice(8, 10)),
  };
}

/**
 * Soma (ou subtrai, se negativo) `dias` a uma data ISO `YYYY-MM-DD` usando aritmética UTC.
 */
export function somarDiasUtc(dataIso: string, dias: number): string {
  const { ano, mes, dia } = extrairPartesDataIso(dataIso);
  const dataUtc = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return formatarDateUtcParaIso(dataUtc);
}

/**
 * Formata uma instância `Date` como ISO `YYYY-MM-DD` no fuso `America/Sao_Paulo`.
 */
export function formatarDataSaoPaulo(data: Date): string {
  return FORMATADOR_DATA_SAO_PAULO.format(data);
}

/**
 * Retorna a data atual no formato ISO `YYYY-MM-DD` segundo o fuso `America/Sao_Paulo`,
 * garantindo alinhamento com o calendário oficial da B3 e do BCB mesmo em máquinas UTC.
 */
export function obterDataHojeBrasilia(agora: Date = new Date()): string {
  return formatarDataSaoPaulo(agora);
}

/**
 * Converte data brasileira (`DD/MM/YYYY`) para ISO `YYYY-MM-DD`, validando a existência
 * da data no calendário via `Date.UTC`.
 */
export function converterDataBrParaIso(dataBr: string): string {
  const limpa = dataBr.trim();
  const match = REGEX_DATA_BR.exec(limpa);
  if (match === null) {
    throw new Error(
      `Data brasileira inválida: "${dataBr}". Esperado DD/MM/YYYY.`,
    );
  }

  const dia = Number(match[1]);
  const mes = Number(match[2]);
  const ano = Number(match[3]);

  const dataUtc = new Date(Date.UTC(ano, mes - 1, dia));
  const valida =
    dataUtc.getUTCFullYear() === ano &&
    dataUtc.getUTCMonth() === mes - 1 &&
    dataUtc.getUTCDate() === dia;

  if (!valida) {
    throw new Error(`Data brasileira inexistente no calendário: "${dataBr}".`);
  }

  return formatarPartesDataIso(ano, mes, dia);
}

/**
 * Faz o parse de números decimais nos formatos internacional (`"0.024620"`) e brasileiro
 * (`"6.842,15"`, `"0,32"`). Lança erro se a string estiver vazia ou resultar em valor não finito.
 */
export function converterNumeroDecimal(
  bruto: string,
  contexto: string,
): number {
  const limpo = bruto.trim();
  if (limpo === "") {
    throw new Error(`Valor numérico vazio em ${contexto}.`);
  }

  // Aceita tanto formato decimal com ponto ("0.024620") quanto formato BR ("6.842,15" ou "0,32")
  const normalizado = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : limpo;

  const numero = Number(normalizado);
  if (!Number.isFinite(numero)) {
    throw new Error(`Valor numérico inválido em ${contexto}: "${bruto}".`);
  }

  return numero;
}
