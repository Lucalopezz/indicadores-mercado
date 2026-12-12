import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { abrirBanco } from '../src/armazenamento.js';
import type { Cotacao, IndicadorMetadata } from '../src/types.js';

const diretoriosTemporarios: string[] = [];

function criarCaminhoBancoTemporario(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indicadores-sqlite-'));
  diretoriosTemporarios.push(dir);
  // Inclui subpasta inexistente para validar criação recursiva de diretórios
  return path.join(dir, 'data', 'indicadores.db');
}

const META_CDI: IndicadorMetadata = {
  codigo: 'CDI',
  nome: 'Certificado de Depósito Interbancário',
  frequencia: 'diaria',
  unidade: 'taxa_percentual',
  fonte: 'BCB SGS (série 12)',
  atualizadoEm: '2026-12-12T10:00:00.000Z',
};

const META_IPCA: IndicadorMetadata = {
  codigo: 'IPCA',
  nome: 'Índice Nacional de Preços ao Consumidor Amplo',
  frequencia: 'mensal',
  unidade: 'taxa_percentual',
  fonte: 'BCB SGS (série 433)',
  atualizadoEm: '2026-12-12T10:00:00.000Z',
};

afterEach(() => {
  while (diretoriosTemporarios.length > 0) {
    const dir = diretoriosTemporarios.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('armazenamento SQLite (sql.js)', () => {
  it('cria diretório/arquivo automaticamente e persiste metadados e cotações em disco', async () => {
    const caminho = criarCaminhoBancoTemporario();
    const banco = await abrirBanco(caminho);

    try {
      assert.equal(fs.existsSync(caminho), true);
      banco.salvarIndicador(META_CDI);

      const loteForaDeOrdem: Cotacao[] = [
        { data: '2019-01-04', valor: 0.02462 },
        { data: '2019-01-02', valor: 0.02462 },
        { data: '2019-01-03', valor: 0.02462 },
      ];
      const salvos = banco.salvarCotacoes('CDI', loteForaDeOrdem);
      assert.equal(salvos, 3);
    } finally {
      banco.fechar();
    }

    // Reabre em nova instância para garantir que o arquivo .db foi gravado de fato no disco
    const bancoReaberto = await abrirBanco(caminho);
    try {
      const indicadores = bancoReaberto.buscarIndicadores();
      assert.equal(indicadores.length, 1);
      assert.deepEqual(indicadores[0], META_CDI);

      const cotacoes = bancoReaberto.buscarCotacoes('CDI');
      assert.deepEqual(cotacoes, [
        { data: '2019-01-02', valor: 0.02462 },
        { data: '2019-01-03', valor: 0.02462 },
        { data: '2019-01-04', valor: 0.02462 },
      ]);
      assert.equal(bancoReaberto.contarCotacoes('CDI'), 3);
    } finally {
      bancoReaberto.fechar();
    }
  });

  it('garante idempotência ao inserir os mesmos registros duas vezes e atualiza valores revisados', async () => {
    const caminho = criarCaminhoBancoTemporario();
    const banco = await abrirBanco(caminho);

    try {
      banco.salvarIndicador(META_CDI);

      const primeiroLote: Cotacao[] = [
        { data: '2019-01-02', valor: 0.02462 },
        { data: '2019-01-03', valor: 0.02462 },
        { data: '2019-01-04', valor: 0.02462 },
      ];
      banco.salvarCotacoes('CDI', primeiroLote);
      assert.equal(banco.contarCotacoes('CDI'), 3);

      // Reexecuta o mesmo lote com uma revisão de valor em 2019-01-04
      const segundoLote: Cotacao[] = [
        { data: '2019-01-02', valor: 0.02462 },
        { data: '2019-01-03', valor: 0.02462 },
        { data: '2019-01-04', valor: 0.025 },
      ];
      banco.salvarCotacoes('CDI', segundoLote);

      // Contagem continua 3 (nunca 6) e o registro revisado foi atualizado
      assert.equal(banco.contarCotacoes('CDI'), 3);
      assert.equal(banco.contarCotacoes(), 3);

      const cotacoes = banco.buscarCotacoes('CDI');
      const revisada = cotacoes.find((c) => c.data === '2019-01-04');
      assert.ok(revisada !== undefined);
      assert.ok(Math.abs(revisada.valor - 0.025) < 1e-9);
    } finally {
      banco.fechar();
    }
  });

  it('suporta busca por intervalo de datas e buscarUltimaData para atualização incremental', async () => {
    const caminho = criarCaminhoBancoTemporario();
    const banco = await abrirBanco(caminho);

    try {
      banco.salvarIndicador(META_IPCA);
      assert.equal(banco.buscarUltimaData('IPCA'), null);

      banco.salvarCotacoes('IPCA', [
        { data: '2019-01-01', valor: 0.32 },
        { data: '2019-02-01', valor: 0.43 },
        { data: '2019-03-01', valor: 0.75 },
        { data: '2019-04-01', valor: 0.57 },
      ]);

      assert.equal(banco.buscarUltimaData('IPCA'), '2019-04-01');

      const recorte = banco.buscarCotacoes('IPCA', '2019-02-01', '2019-03-01');
      assert.deepEqual(recorte, [
        { data: '2019-02-01', valor: 0.43 },
        { data: '2019-03-01', valor: 0.75 },
      ]);
    } finally {
      banco.fechar();
    }
  });

  it('rejeita datas inválidas, valores não finitos e violação de chave estrangeira', async () => {
    const caminho = criarCaminhoBancoTemporario();
    const banco = await abrirBanco(caminho);

    try {
      // Sem cadastrar o indicador antes, a FK impede a gravação
      assert.throws(
        () => banco.salvarCotacoes('CDI', [{ data: '2019-01-02', valor: 0.02 }]),
        /FOREIGN KEY|Falha ao salvar/i,
      );
      assert.equal(banco.contarCotacoes(), 0);

      banco.salvarIndicador(META_CDI);

      assert.throws(
        () => banco.salvarCotacoes('CDI', [{ data: '02/01/2019', valor: 0.02 }]),
        /YYYY-MM-DD/,
      );

      assert.throws(
        () => banco.salvarCotacoes('CDI', [{ data: '2024-02-30', valor: 0.02 }]),
        /inexistente no calendário/i,
      );

      assert.throws(
        () => banco.salvarCotacoes('CDI', [{ data: '2019-01-02', valor: Number.NaN }]),
        /Valor numérico inválido/i,
      );

      assert.equal(banco.contarCotacoes('CDI'), 0);
    } finally {
      banco.fechar();
    }
  });
});
