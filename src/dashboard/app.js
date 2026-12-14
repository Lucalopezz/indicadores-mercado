// Interface interativa do dashboard: filtros de período, cards KPI, tabelas e gráficos ECharts.
(() => {
  "use strict";

  const dados = JSON.parse(
    document.getElementById("dados-dashboard").textContent,
  );
  const calc = window.CalculosDashboard;

  const FONTE = "Arial, Helvetica, sans-serif";
  const MESES = [
    "Jan",
    "Fev",
    "Mar",
    "Abr",
    "Mai",
    "Jun",
    "Jul",
    "Ago",
    "Set",
    "Out",
    "Nov",
    "Dez",
  ];

  function formatarPercentual(valor, comSinal = true) {
    if (valor === null || valor === undefined) {
      return "—";
    }
    const pct = valor * 100;
    const sinal = comSinal && pct > 0 ? "+" : "";
    return `${sinal}${pct.toFixed(2).replace(".", ",")}%`;
  }

  function formatarDataBr(iso) {
    const [ano, mes, dia] = iso.split("-");
    return `${dia}/${mes}/${ano}`;
  }

  function formatarMesAno(iso) {
    const indiceMes = Number(iso.slice(5, 7)) - 1;
    return `${MESES[indiceMes]}/${iso.slice(0, 4)}`;
  }

  function formatarIndice(valor) {
    return Number(valor).toFixed(2).replace(".", ",");
  }

  function formatarDrawdown(valor) {
    return `${Number(valor).toFixed(2).replace(".", ",")}%`;
  }

  function classeSinal(valor) {
    if (valor === null || valor === undefined) return "";
    if (valor < 0) return "negativo";
    if (valor > 0) return "positivo";
    return "";
  }

  function criarElemento(tag, classe = "", texto = undefined) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  function montarJanelas() {
    const inicio = dados.datasDiarias[0];
    const fim = dados.datasDiarias[dados.datasDiarias.length - 1];
    const anoFinal = fim.slice(0, 4);

    const candidatas = [
      { rotulo: "Todo o período", corte: inicio },
      { rotulo: `2020–${anoFinal}`, corte: "2020-01-01" },
      { rotulo: `2022–${anoFinal}`, corte: "2022-01-01" },
      {
        rotulo: "Últimos 12 meses",
        corte: `${Number(anoFinal) - 1}${fim.slice(4)}`,
      },
    ];

    return candidatas.filter(
      (j, idx) => idx === 0 || (j.corte > inicio && j.corte <= fim),
    );
  }

  function inicializarGraficos() {
    const temEcharts = typeof window.echarts !== "undefined";
    const instancias = {};

    for (const id of ["nominal", "real", "drawdown"]) {
      const container = document.getElementById(`grafico-${id}`);
      if (!temEcharts) {
        container.textContent =
          'Não foi possível carregar echarts.min.js. Rode "npm run analise" para gerar output/echarts.min.js ao lado deste arquivo.';
        container.classList.add("erro");
        continue;
      }
      instancias[id] = window.echarts.init(container, null, {
        renderer: "canvas",
      });
    }

    window.addEventListener("resize", () => {
      for (const grafico of Object.values(instancias)) {
        grafico.resize();
      }
    });

    return { temEcharts, instancias };
  }

  function criarOpcaoGrafico(datasEixo, series, config) {
    return {
      animation: false,
      backgroundColor: "#ffffff",
      textStyle: { fontFamily: FONTE },
      tooltip: {
        trigger: "axis",
        formatter(params) {
          const linhas = [formatarDataBr(params[0].axisValue)];
          for (const ponto of params) {
            linhas.push(
              `${ponto.marker} ${ponto.seriesName}: <b>${config.formatoValor(ponto.value)}</b>`,
            );
          }
          return linhas.join("<br/>");
        },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { fontSize: 12, color: "#0f172a" },
      },
      grid: { top: 40, left: 64, right: 24, bottom: 76 },
      dataZoom: [
        { type: "inside" },
        { type: "slider", height: 22, bottom: 14 },
      ],
      xAxis: {
        type: "category",
        data: datasEixo,
        boundaryGap: false,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#cbd5e1" } },
        axisLabel: {
          color: "#475569",
          formatter: (valor) => formatarMesAno(valor),
        },
      },
      yAxis: {
        type: "value",
        scale: config.escala,
        max: config.max,
        axisLabel: { color: "#475569", formatter: config.formatoEixo },
        splitLine: { lineStyle: { color: "#e2e8f0" } },
      },
      series: series.map((s, idx) => ({
        name: s.nome,
        type: "line",
        data: s.valores,
        showSymbol: false,
        lineStyle: {
          color: s.cor,
          width: s.benchmark ? 2 : 2.4,
          type: s.benchmark ? "dashed" : "solid",
        },
        itemStyle: { color: s.cor },
        areaStyle:
          config.area && !s.benchmark && s.nome !== "CDI"
            ? { color: s.cor, opacity: 0.12 }
            : undefined,
        markLine:
          idx === 0 && config.linhaBase100
            ? {
                silent: true,
                symbol: ["none", "none"],
                label: {
                  formatter: "Poder de compra inicial (100)",
                  position: "insideEndBottom",
                  color: "#475569",
                },
                lineStyle: { color: "#94a3b8", type: "dotted", width: 1.5 },
                data: [{ yAxis: 100 }],
              }
            : undefined,
      })),
    };
  }

  function renderizarCards(resultado) {
    const container = document.getElementById("cards");
    container.textContent = "";

    for (const s of resultado.series) {
      const card = criarElemento("article", "card");
      card.style.borderTopColor = s.cor;
      card.appendChild(criarElemento("h3", "", s.nome));

      const lista = criarElemento("dl");
      const itens = [
        [
          "Retorno nominal",
          formatarPercentual(s.retornoNominal, true),
          classeSinal(s.retornoNominal),
        ],
        [
          "Retorno real (Fisher)",
          formatarPercentual(s.retornoReal, true),
          classeSinal(s.retornoReal),
        ],
        [
          "Volatilidade anualizada",
          formatarPercentual(s.volatilidade, false),
          "",
        ],
        [
          "Drawdown máximo",
          formatarPercentual(s.drawdownMaximo, false),
          classeSinal(s.drawdownMaximo),
        ],
      ];

      for (const [rotulo, valor, classe] of itens) {
        const linha = criarElemento("div");
        linha.appendChild(criarElemento("dt", "", rotulo));
        linha.appendChild(criarElemento("dd", classe, valor));
        lista.appendChild(linha);
      }

      card.appendChild(lista);
      container.appendChild(card);
    }
  }

  function renderizarTabelaRisco(resultado) {
    const tabela = document.getElementById("tabela-risco");
    tabela.textContent = "";

    const colunas = [
      "Indicador",
      "Retorno nominal",
      "Retorno real (Fisher)",
      "Volatilidade anualizada",
      "Drawdown máximo",
      "Pico → Vale",
    ];

    const thead = criarElemento("thead");
    const cabecalho = criarElemento("tr");
    for (const titulo of colunas) {
      cabecalho.appendChild(criarElemento("th", "", titulo));
    }
    thead.appendChild(cabecalho);
    tabela.appendChild(thead);

    const tbody = criarElemento("tbody");
    for (const s of resultado.series) {
      const picoVale =
        s.drawdownMaximo === 0
          ? "Sem queda nominal"
          : `${formatarDataBr(s.dataPico)} → ${formatarDataBr(s.dataVale)}`;

      const linha = criarElemento("tr");
      linha.appendChild(criarElemento("th", "", s.nome));
      linha.appendChild(
        criarElemento(
          "td",
          classeSinal(s.retornoNominal),
          formatarPercentual(s.retornoNominal, true),
        ),
      );
      linha.appendChild(
        criarElemento(
          "td",
          classeSinal(s.retornoReal),
          formatarPercentual(s.retornoReal, true),
        ),
      );
      linha.appendChild(
        criarElemento("td", "", formatarPercentual(s.volatilidade, false)),
      );
      linha.appendChild(
        criarElemento(
          "td",
          classeSinal(s.drawdownMaximo),
          formatarPercentual(s.drawdownMaximo, false),
        ),
      );
      linha.appendChild(criarElemento("td", "texto", picoVale));
      tbody.appendChild(linha);
    }
    tabela.appendChild(tbody);
  }

  function renderizarTabelaAnual() {
    const tabela = document.getElementById("tabela-anual");
    const anos = dados.resumo.anos;
    const ultimoAno = anos[anos.length - 1];

    const thead = criarElemento("thead");
    const cabecalho = criarElemento("tr");
    cabecalho.appendChild(criarElemento("th", "", "Indicador"));
    for (const ano of anos) {
      cabecalho.appendChild(
        criarElemento("th", "", ano === ultimoAno ? `${ano}*` : ano),
      );
    }
    thead.appendChild(cabecalho);
    tabela.appendChild(thead);

    const tbody = criarElemento("tbody");
    for (const [nome, porAno] of Object.entries(dados.resumo.retornosAnuais)) {
      const linha = criarElemento("tr");
      linha.appendChild(criarElemento("th", "", nome));
      for (const ano of anos) {
        const valor = porAno[ano];
        linha.appendChild(
          criarElemento(
            "td",
            classeSinal(valor),
            formatarPercentual(valor, true),
          ),
        );
      }
      tbody.appendChild(linha);
    }
    tabela.appendChild(tbody);
  }

  const janelas = montarJanelas();
  const { temEcharts, instancias } = inicializarGraficos();

  function atualizarVisao(indiceJanela) {
    const janela = janelas[indiceJanela];
    const resultado = calc.calcularJanela(dados, janela.corte);

    const botoes = document.querySelectorAll("#filtros button");
    botoes.forEach((botao, idx) => {
      const ativo = idx === indiceJanela;
      botao.classList.toggle("ativo", ativo);
      botao.setAttribute("aria-pressed", ativo ? "true" : "false");
    });

    const textoReal =
      resultado.dataBaseReal !== null
        ? ` · Real (fechamentos mensais): ${formatarDataBr(resultado.dataBaseReal)} a ${formatarDataBr(resultado.dataFimReal)}` +
          ` · IPCA acumulado na janela: ${formatarPercentual(resultado.ipcaAcumulado, true)}`
        : " · Retorno real indisponível (IPCA ausente no banco)";

    document.getElementById("info-periodo").textContent =
      `Nominal: ${formatarDataBr(resultado.dataBase)} a ${formatarDataBr(resultado.dataFim)}${textoReal}`;

    document.getElementById("nota-nominal").textContent =
      `Base 100 no fechamento de ${formatarDataBr(resultado.dataBase)}. Role o mouse sobre o gráfico ou use o controle inferior para dar zoom.`;

    renderizarCards(resultado);
    renderizarTabelaRisco(resultado);

    if (!temEcharts) {
      return;
    }

    instancias.nominal.setOption(
      criarOpcaoGrafico(
        resultado.datas,
        resultado.series.map((s) => ({
          nome: s.nome,
          cor: s.cor,
          benchmark: s.benchmark,
          valores: s.nominal.map((v) => Number(v.toFixed(4))),
        })),
        { escala: true, formatoValor: formatarIndice, formatoEixo: "{value}" },
      ),
      true,
    );

    if (resultado.datasMensais.length >= 2) {
      instancias.real.setOption(
        criarOpcaoGrafico(
          resultado.datasMensais,
          resultado.series.map((s) => ({
            nome: s.nome,
            cor: s.cor,
            benchmark: s.benchmark,
            valores: s.real.map((v) => Number(v.toFixed(4))),
          })),
          {
            escala: true,
            formatoValor: formatarIndice,
            formatoEixo: "{value}",
            linhaBase100: true,
          },
        ),
        true,
      );
    } else {
      instancias.real.clear();
      instancias.real.setOption({
        backgroundColor: "#ffffff",
        title: {
          text: "Retorno real indisponível (IPCA ausente no banco)",
          left: "center",
          top: "middle",
          textStyle: { color: "#475569", fontSize: 14, fontFamily: FONTE },
        },
      });
    }

    instancias.drawdown.setOption(
      criarOpcaoGrafico(
        resultado.datas,
        resultado.series
          .filter((s) => !s.benchmark)
          .map((s) => ({
            nome: s.nome,
            cor: s.cor,
            benchmark: false,
            valores: s.drawdownSerie.map((v) => Number((v * 100).toFixed(4))),
          })),
        {
          escala: false,
          max: 0,
          formatoValor: formatarDrawdown,
          formatoEixo: "{value}%",
          area: true,
        },
      ),
      true,
    );
  }

  const barraFiltros = document.getElementById("filtros");
  janelas.forEach((janela, idx) => {
    const botao = criarElemento("button", "", janela.rotulo);
    botao.type = "button";
    botao.addEventListener("click", () => atualizarVisao(idx));
    barraFiltros.appendChild(botao);
  });

  document.getElementById("gerado-em").textContent =
    `Gerado em ${new Date(dados.geradoEm).toLocaleString("pt-BR")} por npm run analise.`;

  renderizarTabelaAnual();
  atualizarVisao(0);
})();
