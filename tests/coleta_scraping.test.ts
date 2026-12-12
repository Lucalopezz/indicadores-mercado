import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Row } from 'read-excel-file/node';
import {
  converterCelulaDataPlanilha,
  converterCelulaNumeroIndice,
  ehIndiceImaBExato,
  parsearLinhasPlanilhaImaB,
  validarContinuidadeSerieImaB,
} from '../src/coleta_scraping.js';

describe('coleta_scraping — filtro exato IMA-B e conversões da planilha', () => {
  it('aceita exatamente IMA-B (com ou sem espaços no hífen) e rejeita subíndices', () => {
    assert.equal(ehIndiceImaBExato('IMA-B'), true);
    assert.equal(ehIndiceImaBExato('IMA - B'), true);
    assert.equal(ehIndiceImaBExato('  ima - b  '), true);

    assert.equal(ehIndiceImaBExato('IMA-B 5'), false);
    assert.equal(ehIndiceImaBExato('IMA-B 5+'), false);
    assert.equal(ehIndiceImaBExato('IMA - B 5'), false);
    assert.equal(ehIndiceImaBExato('IMA - B 5+'), false);
    assert.equal(ehIndiceImaBExato('IMA-B 5 P2'), false);
    assert.equal(ehIndiceImaBExato('IMA-Geral'), false);
    assert.equal(ehIndiceImaBExato('IMA-S'), false);
    assert.equal(ehIndiceImaBExato(null), false);
    assert.equal(ehIndiceImaBExato(123), false);
  });

  it('converte células de data (Date UTC, DD/MM/YYYY, ISO e serial Excel) para YYYY-MM-DD', () => {
    assert.equal(
      converterCelulaDataPlanilha(new Date(Date.UTC(2019, 0, 2)), 2),
      '2019-01-02',
    );
    assert.equal(converterCelulaDataPlanilha('02/01/2019', 2), '2019-01-02');
    assert.equal(converterCelulaDataPlanilha('2019-01-02', 2), '2019-01-02');
    assert.equal(converterCelulaDataPlanilha(46367, 5838), '2026-12-11');

    assert.throws(() => converterCelulaDataPlanilha(null, 3), /inesperada/i);
  });

  it('converte número-índice numérico ou em formato BR e rejeita valores não positivos', () => {
    assert.ok(Math.abs(converterCelulaNumeroIndice(6240.024303, 'teste') - 6240.024303) < 1e-9);
    assert.ok(Math.abs(converterCelulaNumeroIndice('6.240,024303', 'teste') - 6240.024303) < 1e-9);

    assert.throws(() => converterCelulaNumeroIndice(0, 'teste'), /faixa positiva/i);
    assert.throws(() => converterCelulaNumeroIndice(-10, 'teste'), /faixa positiva/i);
    assert.throws(() => converterCelulaNumeroIndice(null, 'teste'), /inválido/i);
  });

  it('faz parse das linhas da planilha localizando cabeçalho, filtrando subíndices e ordenando', () => {
    const linhas: Row[] = [
      ['ANBIMA - Série Histórica'],
      ['Índice', 'Data de Referência', 'Número Índice', 'Variação Diária (%)'],
      ['IMA-B', new Date(Date.UTC(2018, 11, 28)), 6212.99, 0.1],
      ['IMA-B 5', new Date(Date.UTC(2019, 0, 2)), 5800.12, 0.2],
      ['IMA-B 5+', new Date(Date.UTC(2019, 0, 2)), 7100.55, 0.3],
      ['IMA-B', new Date(Date.UTC(2019, 0, 3)), 6269.792372, 0.48],
      ['IMA - B', new Date(Date.UTC(2019, 0, 2)), '6.240,024303', 0.44],
      ['IMA - B', new Date(Date.UTC(2019, 0, 4)), 6302.765314, 0.53],
    ];

    const cotacoes = parsearLinhasPlanilhaImaB(linhas, '2019-01-01', '2019-12-31');
    assert.deepEqual(cotacoes, [
      { data: '2019-01-02', valor: 6240.024303 },
      { data: '2019-01-03', valor: 6269.792372 },
      { data: '2019-01-04', valor: 6302.765314 },
    ]);

    assert.throws(
      () => parsearLinhasPlanilhaImaB([['ColA', 'ColB']], '2019-01-01', '2019-12-31'),
      /Cabeçalho esperado/i,
    );
  });

  it('detecta saltos diários anômalos que indicam erro de parse decimal', () => {
    assert.doesNotThrow(() =>
      validarContinuidadeSerieImaB([
        { data: '2020-03-18', valor: 6900 },
        { data: '2020-03-19', valor: 6600 },
      ]),
    );

    assert.throws(
      () =>
        validarContinuidadeSerieImaB([
          { data: '2019-01-02', valor: 6240.02 },
          { data: '2019-01-03', valor: 62400.2 },
        ]),
      /Salto diário anômalo/i,
    );
  });
});
