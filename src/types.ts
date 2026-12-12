export type CodigoIndicador = 'CDI' | 'IPCA' | 'IMA-B' | 'IBOV';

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
  data: string; // Formato ISO YYYY-MM-DD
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
