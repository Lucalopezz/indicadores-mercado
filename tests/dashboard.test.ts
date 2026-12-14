import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import vm from 'node:vm';
import {
  calcularDrawdownMaximo,
  calcularRetornoRealFisher,
  calcularVolatilidadeAnualizada,
  type ResumoAnalise,
} from '../src/analise.js';
import {
  gerarHtmlDashboard,
  lerScriptCalculos,
  NOME_ARQUIVO_DASHBOARD,
  NOME_BUNDLE_ECHARTS,
  salvarDashboard,
  serializarJsonSeguro,
  validarDadosDashboard,
  type DadosDashboard,
} from '../src/dashboard.js';

interface SerieJanelaCalculada {
  nome: string;
  nominal: number[];
  real: number[];
  drawdownSerie: number[];
  retornoNominal: number;
  retornoReal: number;
  volatilidade: number;
  drawdownMaximo: number;
  dataPico: string;
  dataVale: string;
}

interface ResultadoJanelaCalculada {
  dataBase: string;
  dataFim: string;
  dataBaseReal: string;
  dataFimReal: string;
  ipcaAcumulado: number;
  series: SerieJanelaCalculada[];
}

interface ContextoCalculosVm {
  CalculosDashboard?: {
    calcularJanela: (dados: DadosDashboard, dataCorte: string) => ResultadoJanelaCalculada;
  };
}

const diretoriosTemporarios: string[] = [];

afterEach(() => {
  while (diretoriosTemporarios.length > 0) {
    const dir = diretoriosTemporarios.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function assertQuaseIgual(atual: number, esperado: number, tolerancia: number = 1e-9): void {
  assert.ok(
    Math.abs(atual - esperado) < tolerancia,
    `Esperado ${esperado} (±${tolerancia}), obtido ${atual}`,
  );
}

function criarDadosExemplo(): DadosDashboard {
  const resumo: ResumoAnalise = {
    periodoNominal: { inicio: '2019-01-02', fim: '2020-02-28', diasUteisCalendario: 5 },
    periodoReal: { inicio: '2019-01-02', fim: '2020-02-28', mesesIpca: 3 },
    forwardFillIbovDias: 1,
    forwardFillUsdDias: 0,
    ipcaAcumuladoPeriodoReal: 1.1 * 1.05 * 1.1 - 1,
    metricas: [],
    retornosAnuais: {
      CDI: { '2019': 0.1, '2020': 0.1 },
      Ibovespa: { '2019': 0.2, '2020': -0.25 },
    },
    anos: ['2019', '2020'],
  };

  return {
    geradoEm: '2026-12-13T12:00:00.000Z',
    datasDiarias: ['2019-01-02', '2019-12-30', '2020-01-02', '2020-01-31', '2020-02-28'],
    datasMensais: ['2019-01-02', '2019-12-30', '2020-01-31', '2020-02-28'],
    ipcaMensal: [
      { data: '2019-12-01', valor: 10 },
      { data: '2020-01-01', valor: 5 },
      { data: '2020-02-01', valor: 10 },
    ],
    series: [
      {
        nome: 'CDI',
        cor: '#0072B2',
        benchmark: false,
        nominal: [100, 110, 112, 115.5, 121],
        diaReal: [true, true, true, true, true],
        real: [
          100,
          (1 + calcularRetornoRealFisher(0.1, 0.1)) * 100,
          (1 + calcularRetornoRealFisher(0.155, 1.1 * 1.05 - 1)) * 100,
          (1 + calcularRetornoRealFisher(0.21, 1.1 * 1.05 * 1.1 - 1)) * 100,
        ],
      },
      {
        nome: 'Ibovespa',
        cor: '#D55E00',
        benchmark: false,
        // 2020-01-02 é forward-fill (diaReal = false) repetindo 120 de 2019-12-30
        nominal: [100, 120, 120, 132, 90],
        diaReal: [true, true, false, true, true],
        real: [
          100,
          (1 + calcularRetornoRealFisher(0.2, 0.1)) * 100,
          (1 + calcularRetornoRealFisher(0.32, 1.1 * 1.05 - 1)) * 100,
          (1 + calcularRetornoRealFisher(-0.1, 1.1 * 1.05 * 1.1 - 1)) * 100,
        ],
      },
    ],
    resumo,
  };
}

function carregarCalculosNavegador(): NonNullable<ContextoCalculosVm['CalculosDashboard']> {
  const contexto: ContextoCalculosVm = {};
  vm.createContext(contexto);
  vm.runInContext(lerScriptCalculos(), contexto);
  assert.ok(contexto.CalculosDashboard !== undefined);
  return contexto.CalculosDashboard;
}

describe('dashboard — serialização, validação e geração HTML', () => {
  it('escapa caracteres perigosos no JSON embutido preservando o conteúdo ao fazer parse', () => {
    const objeto = { texto: '</script><img src=x>&\u2028\u2029', valor: 42 };
    const serializado = serializarJsonSeguro(objeto);

    assert.equal(serializado.includes('</script>'), false);
    assert.equal(serializado.includes('<'), false);
    assert.equal(serializado.includes('>'), false);
    assert.equal(serializado.includes('&'), false);
    assert.deepEqual(JSON.parse(serializado), objeto);
  });

  it('valida alinhamento e positividade das séries antes de gerar o HTML', () => {
    const dados = criarDadosExemplo();
    assert.doesNotThrow(() => validarDadosDashboard(dados));

    const desalinhado = criarDadosExemplo();
    desalinhado.series[0]!.nominal.pop();
    assert.throws(() => validarDadosDashboard(desalinhado), /pontos nominais/);

    const valorInvalido = criarDadosExemplo();
    valorInvalido.series[0]!.nominal[1] = 0;
    assert.throws(() => validarDadosDashboard(valorInvalido), /não positivos/);
  });

  it('gera HTML válido com dados embutidos e referência ao bundle local do ECharts', () => {
    const dados = criarDadosExemplo();
    const html = gerarHtmlDashboard(dados);

    assert.ok(html.includes('id="grafico-nominal"'));
    assert.ok(html.includes('id="grafico-real"'));
    assert.ok(html.includes('id="grafico-drawdown"'));
    assert.ok(html.includes(`<script src="./${NOME_BUNDLE_ECHARTS}"></script>`));

    const match = html.match(/<script id="dados-dashboard" type="application\/json">([\s\S]*?)<\/script>/);
    assert.ok(match !== null && match[1] !== undefined);
    const lido = JSON.parse(match[1]) as DadosDashboard;
    assert.deepEqual(lido.datasDiarias, dados.datasDiarias);
    assert.equal(lido.series.length, 2);

    // Garante que CSS e scripts inline foram injetados sem placeholders residuais e com JS válido
    assert.ok(html.includes('.grafico'));
    assert.ok(html.includes('CalculosDashboard'));
    assert.ok(html.includes('inicializarGraficos'));
    assert.equal(html.includes('SCRIPT_CALCULOS'), false);
    assert.equal(html.includes('SCRIPT_INTERFACE'), false);
    assert.equal(html.includes('{{'), false);

    const scriptsInline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '');
    assert.equal(scriptsInline.length, 2);
    for (const codigo of scriptsInline) {
      assert.doesNotThrow(() => new vm.Script(codigo));
    }
  });

  it('grava dashboard.html e copia echarts.min.js em pasta temporária', () => {
    const dirTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'indicadores-dashboard-'));
    diretoriosTemporarios.push(dirTemp);
    const pastaDestino = path.join(dirTemp, 'output');

    const caminhoHtml = salvarDashboard(pastaDestino, criarDadosExemplo());
    assert.equal(caminhoHtml, path.join(pastaDestino, NOME_ARQUIVO_DASHBOARD));
    assert.equal(fs.existsSync(caminhoHtml), true);
    assert.equal(fs.existsSync(path.join(pastaDestino, NOME_BUNDLE_ECHARTS)), true);
    assert.ok(fs.statSync(path.join(pastaDestino, NOME_BUNDLE_ECHARTS)).size > 100_000);
  });
});

describe('dashboard — paridade matemática do recálculo no navegador', () => {
  it('reproduz exatamente retorno nominal, real, volatilidade (sem forward-fill) e drawdown do backend', () => {
    const dados = criarDadosExemplo();
    const calc = carregarCalculosNavegador();

    const completo = calc.calcularJanela(dados, '2019-01-02');
    const ibovNav = completo.series.find((s) => s.nome === 'Ibovespa');
    assert.ok(ibovNav !== undefined);

    // Série real do Ibovespa sem o dia de forward-fill (2020-01-02)
    const ibovSemForwardFill = [
      { data: '2019-01-02', valor: 100 },
      { data: '2019-12-30', valor: 120 },
      { data: '2020-01-31', valor: 132 },
      { data: '2020-02-28', valor: 90 },
    ];
    const ddBackend = calcularDrawdownMaximo(ibovSemForwardFill);
    const volBackend = calcularVolatilidadeAnualizada(ibovSemForwardFill);

    assertQuaseIgual(ibovNav.retornoNominal, -0.1);
    assertQuaseIgual(
      ibovNav.retornoReal,
      calcularRetornoRealFisher(-0.1, 1.1 * 1.05 * 1.1 - 1),
    );
    assertQuaseIgual(ibovNav.volatilidade, volBackend);
    assertQuaseIgual(ibovNav.drawdownMaximo, ddBackend.drawdownMaximo);
    assert.equal(ibovNav.dataPico, '2020-01-31');
    assert.equal(ibovNav.dataVale, '2020-02-28');
    assertQuaseIgual(completo.ipcaAcumulado, 1.1 * 1.05 * 1.1 - 1);
  });

  it('renormaliza curvas para Base 100 e recalcula IPCA/Fisher ao filtrar janela parcial', () => {
    const dados = criarDadosExemplo();
    const calc = carregarCalculosNavegador();

    // Recorte 2020 usa 2019-12-30 (último dia útil de 2019) como Base 100
    const janela2020 = calc.calcularJanela(dados, '2020-01-01');
    assert.equal(janela2020.dataBase, '2019-12-30');
    assert.equal(janela2020.dataBaseReal, '2019-12-30');

    // IPCA em 2020 inclui apenas Jan (+5%) e Fev (+10%) — exclui Dez/2019!
    const ipca2020Esperado = 1.05 * 1.1 - 1;
    assertQuaseIgual(janela2020.ipcaAcumulado, ipca2020Esperado);

    const cdi2020 = janela2020.series.find((s) => s.nome === 'CDI');
    assert.ok(cdi2020 !== undefined);
    assertQuaseIgual(cdi2020.nominal[0]!, 100);
    assertQuaseIgual(cdi2020.retornoNominal, 121 / 110 - 1);
    assertQuaseIgual(cdi2020.retornoReal, calcularRetornoRealFisher(121 / 110 - 1, ipca2020Esperado));

    const ibov2020 = janela2020.series.find((s) => s.nome === 'Ibovespa');
    assert.ok(ibov2020 !== undefined);
    assertQuaseIgual(ibov2020.retornoNominal, 90 / 120 - 1);
    assertQuaseIgual(ibov2020.drawdownMaximo, 90 / 132 - 1);
    assert.equal(ibov2020.dataPico, '2020-01-31');
    assert.equal(ibov2020.dataVale, '2020-02-28');
  });

  it('funciona sem séries reais quando IPCA está ausente no banco', () => {
    const dados = criarDadosExemplo();
    dados.datasMensais = [];
    dados.ipcaMensal = [];
    dados.resumo.periodoReal = null;
    dados.resumo.ipcaAcumuladoPeriodoReal = null;
    for (const s of dados.series) {
      s.real = [];
    }

    assert.doesNotThrow(() => validarDadosDashboard(dados));
    const calc = carregarCalculosNavegador();
    const janela = calc.calcularJanela(dados, '2019-01-02');
    assert.equal(janela.dataBaseReal, null);
    assert.equal(janela.ipcaAcumulado, null);
    assert.equal(janela.series[0]?.retornoReal, null);
  });
});
