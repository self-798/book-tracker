(() => {
  const view = document.querySelector('#public-view');
  const interval = { '4h': 14400, '1d': 86400 };
  const panels = {
    live: { file: 'public_live_nav.json', color: '--long' },
    backtest: { file: 'public_backtest_nav.json', color: '--nav' },
    paper: { file: 'public_paper_nav.json', color: '--nav' }
  };
  const PF_PUBLIC_URL = 'https://book-tracker-live.s3.eu-north-1.amazonaws.com/live/pf_public_nav.json';
  let pfData = null, pfLoading = false, pfError = false;
  let strategy = 'KEEL';
  let period = '4h';
  let backtestScale = 'logarithmic';
  let history = 'backtest';

  const field = (name, key) => document.getElementById('public-' + name + '-' + key);
  const day = seconds => new Date(seconds * 1000).toISOString().slice(0, 10);
  const clock = seconds => new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const percent = value => (value * 100).toFixed(2) + '%';

  function draw(name) {
    if (view.hidden) return;
    const panel = panels[name];
    panel.chart?.destroy();
    panel.ddChart?.destroy();
    panel.chart = panel.ddChart = null;
    if (name !== 'live' && name !== history) return;

    const close = interval[period];
    const isPF = strategy === 'PREDICT';
    const rawSeries = isPF ? (pfData?.[name] || []) : (panel.series?.[strategy] || []);
    const points = rawSeries.filter(([stamp], index) => {
      if (isPF && name === 'backtest') return true;
      return (name === 'live' && index === 0) || stamp % close === 0;
    });
    const latest = points.at(-1);
    const canvas = field(name, 'plot');
    const state = field(name, 'state');
    canvas.hidden = !latest || !window.Chart;
    state.hidden = !canvas.hidden;
    field(name, 'dd').hidden = canvas.hidden;
    field(name, 'value').textContent = latest ? latest[1].toFixed(4) : '';
    field(name, 'date').textContent = latest
      ? day(points[0][0]) + ' 至 ' + (period === '4h' && !(isPF && name === 'backtest') ? clock(latest[0]) : day(latest[0]))
      : '';
    if (canvas.hidden) {
      state.textContent = latest ? '图表组件暂时不可用'
        : isPF ? (pfError ? '净值暂时不可用' : name === 'live' ? '实盘上线未满 24 小时，延迟公开净值将于满 24 小时后显示' : '暂无此粒度净值')
        : panel.error ? '净值暂时不可用' : '暂无此粒度净值';
      return;
    }

    const data = points.map(([x, y]) => ({ x: x * 1000, y }));
    let peak = 0;
    let maxDrawdown = 0;
    const drawdowns = data.map(({ x, y }) => {
      peak = Math.max(peak, y);
      const dd = y / peak - 1;
      maxDrawdown = Math.min(maxDrawdown, dd);
      return { x, y: dd };
    });
    field(name, 'max-dd').textContent = '最大回撤 ' + percent(maxDrawdown);
    panel.chart = makeChart(canvas, data, name, false);
    panel.ddChart = makeChart(field(name, 'dd-plot'), drawdowns, name, true);
  }

  function makeChart(canvas, data, name, drawdown) {
    const color = css(drawdown ? '--dd' : panels[name].color);
    const yType = !drawdown && name === 'backtest' ? backtestScale : 'linear';
    const isDailyOnly = strategy === 'PREDICT' && name === 'backtest';
    return new Chart(canvas, {
      type: 'line',
      data: { datasets: [{
        label: strategy, data, borderColor: color, borderWidth: drawdown ? 1.7 : 2,
        backgroundColor: drawdown ? 'rgba(202, 71, 77, .13)' : undefined, fill: drawdown ? 'origin' : false,
        pointRadius: data.length === 1 ? 3 : 0, pointHoverRadius: 4,
        spanGaps: (isDailyOnly ? 86400 : interval[period]) * 1100
      }] },
      options: {
        animation: false, maintainAspectRatio: false, parsing: false, normalized: true,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: {
          x: {
            type: 'linear', grid: { display: false },
            min: data.length > 1 ? data[0].x : undefined, max: data.length > 1 ? data.at(-1).x : undefined,
            ticks: { maxTicksLimit: 5, maxRotation: 0, color: css('--text-2'),
              callback: value => day(value / 1000).slice(name === 'backtest' ? 0 : 5) }
          },
          y: { type: yType, max: drawdown ? 0 : undefined, suggestedMin: drawdown ? -.001 : undefined,
            afterFit: scale => { scale.width = Math.max(63, scale.width); },
            grid: { color: css('--grid') }, ticks: { maxTicksLimit: drawdown ? 4 : 6, color: css('--text-2'),
              ...(drawdown ? { callback: percent } : {}) } }
        },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: {
            title: items => (period === '4h' && !isDailyOnly) ? clock(items[0].parsed.x / 1000) + ' UTC' : day(items[0].parsed.x / 1000) + ' UTC',
            label: item => drawdown ? '回撤 ' + percent(item.parsed.y) : '净值 ' + item.parsed.y.toFixed(4)
          } }
        }
      }
    });
  }

  async function refresh(name) {
    const panel = panels[name];
    if (view.hidden || panel.loading || (name === 'backtest' && panel.series)) return;
    panel.loading = true;
    try {
      const response = await fetch(panel.file, { cache: 'no-cache', signal: timeoutSignal(12000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const { version, series } = await response.json();
      if (version !== 1 || !Array.isArray(series?.KEEL) || !Array.isArray(series?.TIDE)) {
        throw new Error('Invalid public NAV');
      }
      panel.series = series;
      panel.error = false;
    } catch {
      panel.error = true;
    } finally {
      panel.loading = false;
    }
    draw(name);
  }

  for (const [group, setValue, names] of [
    ['public-strategy', value => { strategy = value; }, Object.keys(panels)],
    ['public-period', value => { period = value; }, Object.keys(panels)],
    ['public-history', value => {
      history = value;
      field('backtest', 'panel').hidden = history !== 'backtest';
      field('paper', 'panel').hidden = history !== 'paper';
    }, ['backtest', 'paper']],
    ['public-scale', value => { backtestScale = value; }, ['backtest']]
  ]) {
    const controls = document.querySelectorAll('#' + group + ' button');
    controls.forEach(button => button.addEventListener('click', () => {
      setValue(button.dataset.value);
      controls.forEach(control => control.setAttribute('aria-pressed', String(control === button)));
      names.forEach(draw);
    }));
  }
  async function refreshPF() {
    if (view.hidden || pfLoading) return;
    pfLoading = true;
    try {
      const response = await fetch(PF_PUBLIC_URL, { cache: 'no-cache', signal: timeoutSignal(12000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (data?.version !== 1) throw new Error('Invalid PF public NAV');
      pfData = data;
      pfError = false;
    } catch {
      pfError = true;
    } finally {
      pfLoading = false;
    }
    if (strategy === 'PREDICT') Object.keys(panels).forEach(draw);
  }

  window.redrawPublicNav = () => { if (!view.hidden) Object.keys(panels).forEach(draw); };
  Object.keys(panels).forEach(refresh);
  refreshPF();
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      window.redrawPublicNav = () => { if (!view.hidden) Object.keys(panels).forEach(draw); };
  Object.keys(panels).forEach(refresh);
      refreshPF();
    }
  }, 5 * 60 * 1000);
})();
