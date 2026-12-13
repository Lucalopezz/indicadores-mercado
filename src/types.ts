export type CodigoIndicador = 'CDI' | 'IPCA' | 'IMA-B' | 'IBOV' | 'USD';

export type FrequenciaIndicador = 'diaria' | 'mensal';

export type UnidadeIndicador = 'taxa_percentual' | 'indice_pontos';

export interface IndicadorMetadata {
  codigo: CodigoIndicador;
  nome: string;
  frequencia: FrequenciaIndicador;
  unidade: UnidadeIndicador;
  fonte: string;
  atualizadoEm: string;
}

export interface Cotacao {
  // Formato ISO YYYY-MM-DD evita ambiguidade regional (DD/MM vs MM/DD) e bugs de fuso horário
  data: string;
  valor: number;
}

export interface MetricasRiscoRetorno {
  indicador: string;
  retornoAcumuladoNominal: number;
  retornoAcumuladoReal: number | null;
  volatilidadeAnualizada: number;
  drawdownMaximo: number;
  dataPicoDrawdown: string;
  dataValeDrawdown: string;
}
