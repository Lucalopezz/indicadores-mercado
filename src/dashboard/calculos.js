// Cálculos financeiros puros do dashboard (sem acesso ao DOM para permitir testes em Node via vm).
((raiz) => {
  "use strict";

  const DIAS_UTEIS_ANO = 252;

  // Usa o fechamento do último dia útil anterior ao corte como Base 100 (mesma convenção anual)
  function indiceBase(datas, dataCorte) {
    for (let i = 0; i < datas.length; i += 1) {
      if (datas[i] >= dataCorte) {
        return i > 0 ? i - 1 : 0;
      }
    }
    return -1;
  }

  function ultimoIndiceAte(datas, dataLimite) {
    let escolhido = 0;
    for (let i = 0; i < datas.length; i += 1) {
      if (datas[i] <= dataLimite) {
        escolhido = i;
      }
    }
    return escolhido;
  }

  function renormalizarBase100(valores, indiceInicial) {
    const valorBase = valores[indiceInicial];
    return valores.slice(indiceInicial).map((v) => (v / valorBase) * 100);
  }

  function calcularVolatilidadeAnualizada(valores) {
    if (valores.length < 3) {
      return 0;
    }

    const retornos = [];
    for (let i = 1; i < valores.length; i += 1) {
      retornos.push(valores[i] / valores[i - 1] - 1);
    }

    const media = retornos.reduce((soma, r) => soma + r, 0) / retornos.length;
    const somaQuadrados = retornos.reduce(
      (soma, r) => soma + (r - media) ** 2,
      0,
    );
    const desvioDiario = Math.sqrt(somaQuadrados / (retornos.length - 1));
    return desvioDiario * Math.sqrt(DIAS_UTEIS_ANO);
  }

  function calcularDrawdownMaximo(valores, datas) {
    let picoValor = valores[0];
    let picoData = datas[0];
    let resultado = { maximo: 0, dataPico: datas[0], dataVale: datas[0] };

    for (let i = 0; i < valores.length; i += 1) {
      if (valores[i] > picoValor) {
        picoValor = valores[i];
        picoData = datas[i];
      }

      const dd = (valores[i] - picoValor) / picoValor;
      if (dd < resultado.maximo) {
        resultado = { maximo: dd, dataPico: picoData, dataVale: datas[i] };
      }
    }

    return resultado;
  }

  function calcularSerieDrawdown(valores) {
    let pico = valores[0];
    return valores.map((valor) => {
      if (valor > pico) {
        pico = valor;
      }
      return (valor - pico) / pico;
    });
  }

  function calcularIpcaAcumulado(ipcaMensal, mesBase, incluiMesBase, mesFim) {
    let fator = 1;
    for (const ponto of ipcaMensal) {
      const mes = ponto.data.slice(0, 7);
      const aposBase = incluiMesBase ? mes >= mesBase : mes > mesBase;
      if (aposBase && mes <= mesFim) {
        fator *= 1 + ponto.valor / 100;
      }
    }
    return fator - 1;
  }

  function calcularJanela(dados, dataCorte) {
    const iBase = indiceBase(dados.datasDiarias, dataCorte);
    if (iBase < 0) {
      throw new Error(`Data de corte posterior ao fim da série: ${dataCorte}`);
    }

    const dataBase = dados.datasDiarias[iBase];
    const temSerieReal = dados.datasMensais.length >= 2;
    const iBaseReal = temSerieReal
      ? ultimoIndiceAte(dados.datasMensais, dataBase)
      : 0;
    const datas = dados.datasDiarias.slice(iBase);
    const datasMensais = temSerieReal ? dados.datasMensais.slice(iBaseReal) : [];

    const series = dados.series.map((serie) => {
      const nominal = renormalizarBase100(serie.nominal, iBase);
      const real = temSerieReal
        ? renormalizarBase100(serie.real, iBaseReal)
        : [];

      // Volatilidade e drawdown ignoram dias de forward-fill (exceto o ponto base de referência)
      const valoresReais = [];
      const datasReais = [];
      for (let i = 0; i < nominal.length; i += 1) {
        if (i === 0 || serie.diaReal[iBase + i]) {
          valoresReais.push(nominal[i]);
          datasReais.push(datas[i]);
        }
      }

      const dd = calcularDrawdownMaximo(valoresReais, datasReais);

      return {
        nome: serie.nome,
        cor: serie.cor,
        benchmark: serie.benchmark,
        nominal,
        real,
        drawdownSerie: calcularSerieDrawdown(nominal),
        retornoNominal: nominal[nominal.length - 1] / 100 - 1,
        retornoReal: temSerieReal ? real[real.length - 1] / 100 - 1 : null,
        volatilidade: calcularVolatilidadeAnualizada(valoresReais),
        drawdownMaximo: dd.maximo,
        dataPico: dd.dataPico,
        dataVale: dd.dataVale,
      };
    });

    if (!temSerieReal) {
      return {
        dataBase,
        dataFim: datas[datas.length - 1],
        dataBaseReal: null,
        dataFimReal: null,
        datas,
        datasMensais: [],
        ipcaAcumulado: null,
        series,
      };
    }

    // Quando iBaseReal === 0 (início em 02/01/2019), o IPCA de janeiro entra integralmente
    const mesBaseReal = datasMensais[0].slice(0, 7);
    const mesFimReal = datasMensais[datasMensais.length - 1].slice(0, 7);

    return {
      dataBase,
      dataFim: datas[datas.length - 1],
      dataBaseReal: datasMensais[0],
      dataFimReal: datasMensais[datasMensais.length - 1],
      datas,
      datasMensais,
      ipcaAcumulado: calcularIpcaAcumulado(
        dados.ipcaMensal,
        mesBaseReal,
        iBaseReal === 0,
        mesFimReal,
      ),
      series,
    };
  }

  raiz.CalculosDashboard = {
    indiceBase,
    renormalizarBase100,
    calcularVolatilidadeAnualizada,
    calcularDrawdownMaximo,
    calcularJanela,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
