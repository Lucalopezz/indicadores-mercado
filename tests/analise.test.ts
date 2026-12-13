import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  alinharComForwardFill,
  calcularBase100Nivel,
  calcularBase100TaxaPercentual,
  calcularDrawdownMaximo,
  calcularRetornoRealFisher,
  calcularRetornosAnuaisIndice,
  calcularRetornosAnuaisIpca,
  calcularSerieDrawdown,
  calcularVolatilidadeAnualizada,
  construirBase100RealMensal,
} from '../src/analise.js';
import type { Cotacao } from '../src/types.js';

function assertQuaseIgual(atual: number, esperado: number, tolerancia: number = 1e-6): void {
  assert.ok(
    Math.abs(atual - esperado) < tolerancia,
    `Esperado ${esperado} (±${tolerancia}), obtido ${atual}`,
  );
}

describe('analise — Base 100 e Equação de Fisher', () => {
  it('calcula Base 100 para séries em nível/pontos sem mutar a entrada', () => {
    const entrada: Cotacao[] = [
      { data: '2019-01-02', valor: 50 },
      { data: '2019-01-03', valor: 75 },
      { data: '2019-01-04', valor: 100 },
    ];
    const copia = entrada.map((p) => ({ ...p }));

    const base100 = calcularBase100Nivel(entrada);
    assert.deepEqual(entrada, copia);
    assertQuaseIgual(base100[0]!.valor, 100);
    assertQuaseIgual(base100[1]!.valor, 150);
    assertQuaseIgual(base100[2]!.valor, 200);
  });

  it('compõe Base 100 para taxa percentual diária e aplica spread CDI + 2% a.a. em 252 d.u.', () => {
    const taxas: Cotacao[] = [
      { data: '2019-01-02', valor: 5 },
      { data: '2019-01-03', valor: 10 },
      { data: '2019-01-04', valor: 10 },
    ];
    const base100 = calcularBase100TaxaPercentual(taxas);
    assertQuaseIgual(base100[0]!.valor, 100);
    assertQuaseIgual(base100[1]!.valor, 110);
    assertQuaseIgual(base100[2]!.valor, 121);

    // 252 passos (253 pontos) com CDI = 0% e spread de +2% a.a. devem render exatamente +2%
    const serieZero: Cotacao[] = Array.from({ length: 253 }, (_, i) => ({
      data: `2020-01-${String((i % 28) + 1).padStart(2, '0')}`,
      valor: 0,
    }));
    const cdiMais2 = calcularBase100TaxaPercentual(serieZero, 0.02);
    assertQuaseIgual(cdiMais2[cdiMais2.length - 1]!.valor, 102, 1e-6);
  });

  it('calcula retorno real pela Equação de Fisher (e nunca subtração simples)', () => {
    // +100% nominal com +50% inflação = 2.0 / 1.5 - 1 = +33.3333...% (não +50%)
    assertQuaseIgual(calcularRetornoRealFisher(1.0, 0.5), 1 / 3);
    assertQuaseIgual(calcularRetornoRealFisher(0.1, 0.1), 0);
    assertQuaseIgual(calcularRetornoRealFisher(0.05, 0.1), 1.05 / 1.1 - 1);
  });

  it('constrói Base 100 real mensal deflacionando pelo IPCA acumulado via Fisher', () => {
    const nominal: Cotacao[] = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-01-31', valor: 110 },
      { data: '2019-02-28', valor: 121 },
    ];
    const ipca: Cotacao[] = [
      { data: '2019-01-01', valor: 10 },
      { data: '2019-02-01', valor: 10 },
    ];

    const real = construirBase100RealMensal(nominal, ipca);
    assert.equal(real.length, 3);
    assertQuaseIgual(real[0]!.valor, 100);
    assertQuaseIgual(real[1]!.valor, 100); // +10% nominal / +10% IPCA = 0% real
    assertQuaseIgual(real[2]!.valor, 100); // +21% nominal / +21% IPCA = 0% real
  });
});

describe('analise — volatilidade, drawdown, alinhamento e retornos anuais', () => {
  it('calcula volatilidade anualizada (sqrt(252) com desvio padrão amostral)', () => {
    const constante: Cotacao[] = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-01-03', valor: 100 },
      { data: '2019-01-04', valor: 100 },
    ];
    assertQuaseIgual(calcularVolatilidadeAnualizada(constante), 0);

    // Retornos diários: +10% e -10% -> média 0, variância amostral = (0.01 + 0.01) / 1 = 0.02
    const alternada: Cotacao[] = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-01-03', valor: 110 },
      { data: '2019-01-04', valor: 99 },
    ];
    const esperado = Math.sqrt(0.02) * Math.sqrt(252);
    assertQuaseIgual(calcularVolatilidadeAnualizada(alternada), esperado);
  });

  it('calcula drawdown máximo (com datas de pico e vale) e curva underwater', () => {
    const crescente: Cotacao[] = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-01-03', valor: 101 },
      { data: '2019-01-04', valor: 102 },
    ];
    assert.equal(calcularDrawdownMaximo(crescente).drawdownMaximo, 0);

    const volatil: Cotacao[] = [
      { data: '2020-01-02', valor: 100 },
      { data: '2020-01-23', valor: 120 },
      { data: '2020-03-23', valor: 60 },
      { data: '2020-06-01', valor: 90 },
    ];
    const dd = calcularDrawdownMaximo(volatil);
    assertQuaseIgual(dd.drawdownMaximo, -0.5);
    assert.equal(dd.dataPico, '2020-01-23');
    assert.equal(dd.dataVale, '2020-03-23');

    const curva = calcularSerieDrawdown(volatil);
    assertQuaseIgual(curva[2]!.valor, -0.5);
    assertQuaseIgual(curva[3]!.valor, -0.25);
  });

  it('alinha datas faltantes com forward-fill explícito e contabilizado', () => {
    const datasAlvo = ['2019-01-02', '2019-01-03', '2019-01-04'];
    const serie: Cotacao[] = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-01-04', valor: 105 },
    ];

    const res = alinharComForwardFill(datasAlvo, serie);
    assert.equal(res.diasPreenchidos, 1);
    assert.deepEqual(res.alinhada, [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-01-03', valor: 100 },
      { data: '2019-01-04', valor: 105 },
    ]);
  });

  it('calcula retornos por ano-calendário usando o fechamento do último dia útil de Y-1', () => {
    const serie: Cotacao[] = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-12-30', valor: 120 },
      // Primeiro pregão de 2020 já sobe para 132 (+10% sobre fim de 2019)
      { data: '2020-01-02', valor: 132 },
      { data: '2020-12-30', valor: 150 },
    ];

    const anuais = calcularRetornosAnuaisIndice(serie);
    assertQuaseIgual(anuais['2019']!, 0.2); // 120 / 100 - 1
    assertQuaseIgual(anuais['2020']!, 0.25); // 150 / 120 - 1 (não 150 / 132 - 1!)

    const ipcaAnual = calcularRetornosAnuaisIpca(
      [
        { data: '2019-01-01', valor: 10 },
        { data: '2019-02-01', valor: 10 },
        { data: '2020-01-01', valor: 5 },
      ],
      '2019-01',
      '2020-12',
    );
    assertQuaseIgual(ipcaAnual['2019']!, 0.21);
    assertQuaseIgual(ipcaAnual['2020']!, 0.05);
  });
});
