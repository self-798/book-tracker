(() => {
  const view = document.querySelector('#public-view');
  const interval = { '4h': 14400, '1d': 86400 };
  const panels = {
    live: { file: 'public_live_nav.json', color: '--long', series: null, chart: null },
    backtest: { file: 'public_backtest_nav.json', color: '--nav', series: null, chart: null }
  };
  let strategy = 'KEEL';
  let period = '4h';
  let backtestScale = 'logarithmic';

  const field = (name, key) => document.getElementById('public-' + name + '-' + key);
  const day = seconds => new Date(seconds * 1000).toISOString().slice(0, 10);
  const clock = seconds => new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ');

  function draw(name) {
    if (view.hidden) return;
    const panel = panels[name];
    const canvas = field(name, 'plot');
    const state = field(name, 'state');
    const close = interval[period];
    const points = (panel.series?.[strategy] || []).filter(([stamp]) => stamp % close === 0);
    const latest = points.at(-1);
    panel.chart?.destroy();
    panel.chart = null;
    canvas.hidden = !latest || !window.Chart;
    state.hidden = !canvas.hidden;
    field(name, 'value').textContent = latest ? latest[1].toFixed(4) : '';
    field(name, 'date').textContent = latest
      ? day(points[0][0]) + ' 至 ' + (period === '4h' ? clock(latest[0]) : day(latest[0]))
      : '';
    if (canvas.hidden) {
      state.textContent = latest ? '图表组件暂时不可用' : panel.error ? '净值暂时不可用' : '暂无此粒度净值';
      return;
    }

    const data = points.map(([x, y]) => ({ x: x * 1000, y }));
    panel.chart = new Chart(canvas, {
      type: 'line',
      data: { datasets: [{
        label: strategy, data, borderColor: css(panel.color), borderWidth: 2,
        pointRadius: data.length === 1 ? 3 : 0, pointHoverRadius: 4, spanGaps: close * 1100
      }] },
      options: {
        animation: false, maintainAspectRatio: false, parsing: false, normalized: true,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: {
          x: {
            type: 'linear', grid: { display: false },
            min: data.length > 1 ? data[0].x : undefined, max: data.length > 1 ? data.at(-1).x : undefined,
            ticks: { maxTicksLimit: 5, maxRotation: 0, color: css('--text-2'),
              callback: value => day(value / 1000).slice(name === 'live' ? 5 : 0) }
          },
          y: { type: name === 'backtest' ? backtestScale : 'linear',
            grid: { color: css('--grid') }, ticks: { maxTicksLimit: 6, color: css('--text-2') } }
        },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: {
            title: items => period === '4h' ? clock(items[0].parsed.x / 1000) + ' UTC' : day(items[0].parsed.x / 1000) + ' UTC',
            label: item => '净值 ' + item.parsed.y.toFixed(4)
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
    ['public-scale', value => { backtestScale = value; }, ['backtest']]
  ]) {
    const controls = document.querySelectorAll('#' + group + ' button');
    controls.forEach(button => button.addEventListener('click', () => {
      setValue(button.dataset.value);
      controls.forEach(control => control.setAttribute('aria-pressed', String(control === button)));
      names.forEach(draw);
    }));
  }
  Object.keys(panels).forEach(refresh);
  setInterval(() => {
    if (document.visibilityState === 'visible') Object.keys(panels).forEach(refresh);
  }, 5 * 60 * 1000);
})();
