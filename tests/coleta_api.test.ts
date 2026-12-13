import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  determinarDataInicialColeta,
  formatarDataParaBcb,
  formatarDataParaOlindaPtax,
  gerarJanelasBcb,
  parsearRespostaBcb,
  parsearRespostaPtaxOlinda,
  parsearRespostaYahooChart,
} from '../src/coleta_api.js';
import {
  converterDataBrParaIso,
  converterNumeroDecimal,
} from '../src/utils.js';

describe('coleta_api — funções puras de data, número e fatiamento', () => {
  it('converte datas entre ISO (YYYY-MM-DD), BCB SGS (DD/MM/YYYY) e Olinda PTAX (MM-DD-YYYY)', () => {
    assert.equal(formatarDataParaBcb('2019-01-02'), '02/01/2019');
    assert.equal(formatarDataParaOlindaPtax('2019-01-02'), '01-02-2019');
    assert.equal(converterDataBrParaIso('02/01/2019'), '2019-01-02');
    assert.equal(converterDataBrParaIso(' 31/12/2026 '), '2026-12-31');

    assert.throws(() => converterDataBrParaIso('2019-01-02'), /DD\/MM\/YYYY/);
    assert.throws(() => converterDataBrParaIso('30/02/2024'), /inexistente no calendário/i);
  });

  it('converte números decimais nos formatos internacional e brasileiro', () => {
    assert.ok(Math.abs(converterNumeroDecimal('0.024620', 'CDI') - 0.02462) < 1e-9);
    assert.ok(Math.abs(converterNumeroDecimal('0,32', 'IPCA') - 0.32) < 1e-9);
    assert.ok(Math.abs(converterNumeroDecimal('-0.38', 'IPCA') - -0.38) < 1e-9);
    assert.ok(Math.abs(converterNumeroDecimal('6.842,15', 'IMA-B') - 6842.15) < 1e-9);

    assert.throws(() => converterNumeroDecimal('   ', 'teste'), /vazio/i);
    assert.throws(() => converterNumeroDecimal('abc', 'teste'), /inválido/i);
  });

  it('fatia períodos longos do BCB em blocos contíguos sem buracos nem sobreposição', () => {
    assert.deepEqual(gerarJanelasBcb('2019-01-01', '2026-12-12', 5), [
      { inicio: '2019-01-01', fim: '2023-12-31' },
      { inicio: '2024-01-01', fim: '2026-12-12' },
    ]);

    assert.deepEqual(gerarJanelasBcb('2026-12-01', '2026-12-12', 5), [
      { inicio: '2026-12-01', fim: '2026-12-12' },
    ]);

    assert.deepEqual(gerarJanelasBcb('2026-12-15', '2026-12-12', 5), []);
  });

  it('determina data inicial para carga inicial ou atualização incremental', () => {
    assert.equal(determinarDataInicialColeta(null, '2019-01-01'), '2019-01-01');
    assert.equal(determinarDataInicialColeta('2026-12-10', '2019-01-01'), '2026-12-10');
    assert.equal(determinarDataInicialColeta('2018-12-31', '2019-01-01'), '2019-01-01');
  });
});

describe('coleta_api — parsing de payloads externos', () => {
  it('faz parse da resposta JSON do BCB SGS ignorando vazios e ordenando por data', () => {
    const payload = [
      { data: '03/01/2019', valor: '0.024620' },
      { data: '02/01/2019', valor: '0.024620' },
      { data: '04/01/2019', valor: '' },
      { data: '07/01/2019', valor: null },
    ];

    assert.deepEqual(parsearRespostaBcb(payload, 'CDI'), [
      { data: '2019-01-02', valor: 0.02462 },
      { data: '2019-01-03', valor: 0.02462 },
    ]);

    assert.throws(() => parsearRespostaBcb({ erro: 'invalido' }, 'CDI'), /array JSON/i);
  });

  it('faz parse da resposta do Yahoo Finance (^BVSP) filtrando null e respeitando fuso de São Paulo', () => {
    const payload = {
      chart: {
        result: [
          {
            // 2019-01-02 12:00 UTC (10:00 SP), 2019-01-03 12:00 UTC, 2019-01-04 12:00 UTC,
            // e um fechamento tardio às 23:30 UTC de 2019-01-04 (21:30 SP -> ainda 2019-01-04)
            timestamp: [
              Date.UTC(2019, 0, 2, 12, 0, 0) / 1000,
              Date.UTC(2019, 0, 3, 12, 0, 0) / 1000,
              Date.UTC(2019, 0, 4, 12, 0, 0) / 1000,
              Date.UTC(2019, 0, 4, 23, 30, 0) / 1000,
              Date.UTC(2018, 11, 28, 12, 0, 0) / 1000,
            ],
            indicators: {
              quote: [
                {
                  close: [91012, null, 91800, 91841, 87887],
                },
              ],
            },
          },
        ],
        error: null,
      },
    };

    assert.deepEqual(
      parsearRespostaYahooChart(payload, '2019-01-01', '2019-01-10'),
      [
        { data: '2019-01-02', valor: 91012 },
        { data: '2019-01-04', valor: 91841 },
      ],
    );

    const payloadSemTimestamps = {
      chart: {
        result: [{ indicators: { quote: [{}] } }],
        error: null,
      },
    };
    assert.deepEqual(
      parsearRespostaYahooChart(payloadSemTimestamps, '2019-01-01', '2019-01-10'),
      [],
    );
  });

  it('faz parse da resposta OData do BCB Olinda (PTAX venda) filtrando intervalo e valores inválidos', () => {
    const payload = {
      value: [
        { cotacaoVenda: 3.7683, dataHoraCotacao: '2019-01-03 13:05:11.123' },
        { cotacaoVenda: 3.8595, dataHoraCotacao: '2019-01-02 13:04:46.568' },
        { cotacaoVenda: null, dataHoraCotacao: '2019-01-04 13:00:00.000' },
        { cotacaoVenda: 3.8748, dataHoraCotacao: '2018-12-31 13:00:00.000' },
      ],
    };

    assert.deepEqual(parsearRespostaPtaxOlinda(payload, '2019-01-01', '2019-01-10'), [
      { data: '2019-01-02', valor: 3.8595 },
      { data: '2019-01-03', valor: 3.7683 },
    ]);

    assert.deepEqual(parsearRespostaPtaxOlinda({ value: [] }, '2019-01-01', '2019-01-10'), []);
    assert.throws(() => parsearRespostaPtaxOlinda({}, '2019-01-01', '2019-01-10'), /campo "value"/i);
  });
});
