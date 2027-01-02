(() => {
  const view = document.querySelector('#public-view');
  const interval = { '4h': 14400, '1d': 86400 };
  const panels = {
    live: { file: 'public_live_nav.json', color: '--long' },
    backtest: { file: 'public_backtest_nav.json', color: '--nav' },
    paper: { file: 'public_paper_nav.json', color: '--nav' }
  };
  const PF_PUBLIC_V2_URL = 'https://book-tracker-live.s3.eu-north-1.amazonaws.com/live/pf_public_v2.json';
  const PF_PUBLIC_URL = 'https://book-tracker-live.s3.eu-north-1.amazonaws.com/live/pf_public_nav.json';
  const MANDATES = {
    KEEL: '主流永续（BTC/ETH/BNB）多周期趋势与均值回归 · 实盘约 12× 账户杠杆单位净值 · 回测/纸面为 1× 模型净值',
    TIDE: '主流永续（BTC/ETH/BNB）日内多因子事件组合 · 实盘为记账保证金单位净值 · 回测/纸面为 1× 模型净值',
    PREDICT: 'BTC 15m 预测市场微观结构三腿策略（A3+A2+V0）· 实盘/纸面为剔除出入金单位净值 · 回测为固定 3,500U 基准'
  };
  let pfData = null, pfLoading = false, pfError = false;
  let strategy = 'KEEL';
  let period = '4h';
  let backtestScale = 'logarithmic';
  let scaleUserPicked = false;
  let history = 'backtest';

  const field = (name, key) => document.getElementById('public-' + name + '-' + key);
  const scaleButtons = document.querySelectorAll('#public-scale button');
  const day = seconds => new Date(seconds * 1000).toISOString().slice(0, 10);
  const clock = seconds => new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const percent = value => (value * 100).toFixed(2) + '%';
  const signedPercent = value => (value > 0 ? '+' : '') + (value * 100).toFixed(2) + '%';

  let mandateEl = document.getElementById('public-mandate');
  if (!mandateEl) {
    const controlsEl = view.querySelector('.public-controls');
    if (controlsEl) {
      mandateEl = document.createElement('div');
      mandateEl.id = 'public-mandate';
      mandateEl.className = 'sub';
      mandateEl.style.margin = '10px 0 0';
      controlsEl.after(mandateEl);
    }
  }
  const updateMandate = () => { if (mandateEl) mandateEl.textContent = MANDATES[strategy] || ''; };

  function ensureKpisEl(name) {
    let el = field(name, 'kpis');
    if (!el) {
      const plotWrap = field(name, 'plot')?.closest('.public-plot');
      if (plotWrap?.parentNode) {
        el = document.createElement('div');
        el.id = 'public-' + name + '-kpis';
        el.className = 'public-kpis';
        el.hidden = true;
        plotWrap.before(el);
      }
    }
    return el;
  }

  function renderKpis(name, items) {
    const el = ensureKpisEl(name);
    if (!el) return;
    if (!items) {
      el.hidden = true;
      el.replaceChildren();
      return;
    }
    const frag = document.createDocumentFragment();
    for (const { label, value, sub, cls } of items) {
      const card = document.createElement('div');
      card.className = 'public-kpi';
      const k = document.createElement('div');
      k.className = 'k';
      k.textContent = label;
      const v = document.createElement('div');
      v.className = cls ? 'v ' + cls : 'v';
      v.textContent = value;
      card.append(k, v);
      if (sub) {
        const s = document.createElement('div');
        s.className = 's';
        s.textContent = sub;
        card.append(s);
      }
      frag.append(card);
    }
    el.replaceChildren(frag);
    el.hidden = false;
  }

  function resampleBucketLast(rawSeries, close, keepFirstAnchor) {
    if (!Array.isArray(rawSeries) || rawSeries.length === 0) return [];
    const out = [];
    let lastBucket = null;
    for (let i = 0; i < rawSeries.length; i++) {
      const pt = rawSeries[i];
      if (!Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      if (keepFirstAnchor && out.length === 0) {
        out.push(pt);
        continue;
      }
      const bucket = Math.floor(pt[0] / close);
      if (bucket === lastBucket && out.length > (keepFirstAnchor ? 1 : 0)) {
        out[out.length - 1] = pt;
      } else {
        out.push(pt);
        lastBucket = bucket;
      }
    }
    return out;
  }

  const isFixedBaseBacktest = (isPF, name) =>
    isPF && name === 'backtest' && Boolean(pfData?.backtest_fixed_base || pfData?.version === 1);

  const effectiveBacktestScale = isPF =>
    (isFixedBaseBacktest(isPF, 'backtest') && !scaleUserPicked) ? 'linear' : backtestScale;

  function computeKpis(points, fixedBase, maxDrawdown) {
    if (!points || points.length === 0) return null;
    const start = points[0][1];
    const end = points.at(-1)[1];
    const days = Math.max(0, (points.at(-1)[0] - points[0][0]) / 86400);
    const total = fixedBase ? (end - start) : (start > 0 ? end / start - 1 : 0);
    const ann = days >= 30
      ? (fixedBase ? (total * 365 / days) : (start > 0 ? Math.pow(Math.max(1e-6, end / start), 365 / days) - 1 : 0))
      : null;

    const daily = resampleBucketLast(points, 86400, false);
    const dailyReturns = [];
    for (let i = 1; i < daily.length; i++) {
      const prev = daily[i - 1][1];
      const cur = daily[i][1];
      const r = fixedBase ? (cur - prev) : (prev > 0 ? cur / prev - 1 : 0);
      if (Number.isFinite(r)) dailyReturns.push(r);
    }

    let sharpe = null;
    if (dailyReturns.length >= 5) {
      const n = dailyReturns.length;
      const mean = dailyReturns.reduce((sum, r) => sum + r, 0) / n;
      const variance = dailyReturns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (n - 1);
      const std = Math.sqrt(variance);
      if (std > 0) sharpe = (mean / std) * Math.sqrt(365);
    }

    const wins = dailyReturns.filter(r => r > 0).length;
    const winRate = dailyReturns.length > 0 ? (wins / dailyReturns.length * 100).toFixed(1) + '%' : '—';
    const calmar = (ann !== null && maxDrawdown < 0 && Number.isFinite(ann))
      ? '卡玛 ' + (ann / Math.abs(maxDrawdown)).toFixed(2)
      : '';
    const daysText = Math.round(days) + ' 天';

    return [
      { label: '累计收益', value: signedPercent(total), cls: total > 0 ? 'pos' : total < 0 ? 'neg' : '' },
      { label: '年化收益', value: ann !== null && Number.isFinite(ann) ? signedPercent(ann) : '短样本', cls: ann > 0 ? 'pos' : ann < 0 ? 'neg' : '' },
      { label: '夏普 (√365)', value: sharpe !== null && Number.isFinite(sharpe) ? sharpe.toFixed(2) : '—', cls: sharpe > 0 ? 'pos' : sharpe < 0 ? 'neg' : '' },
      { label: '最大回撤', value: percent(maxDrawdown), sub: calmar, cls: maxDrawdown < 0 ? 'neg' : '' },
      { label: '日胜率 · 天数', value: winRate, sub: daysText }
    ];
  }

  function draw(name) {
    if (view.hidden) return;
    const panel = panels[name];
    panel.chart?.destroy();
    panel.ddChart?.destroy();
    panel.chart = panel.ddChart = null;
    if (name !== 'live' && name !== history) return;

    const close = interval[period];
    const isPF = strategy === 'PREDICT';
    const isDailyOnly = isPF && name === 'backtest';
    const fixedBase = isFixedBaseBacktest(isPF, name);
    const yScale = effectiveBacktestScale(isPF);

    if (name === 'backtest') {
      scaleButtons.forEach(control => control.setAttribute('aria-pressed', String(control.dataset.value === yScale)));
      const titleEl = field('backtest', 'title');
      if (titleEl) {
        titleEl.textContent = isPF
          ? (pfData?.backtest_fixed_base ? '样本外回测净值（FWD · 固定本金）' : '回测净值（IS+FWD · 固定本金）')
          : '样本外回测净值';
      }
    }

    const rawSeries = isPF ? (pfData?.[name] || []) : (panel.series?.[strategy] || []);
    const points = isDailyOnly
      ? rawSeries.filter(pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
      : resampleBucketLast(rawSeries, close, name === 'live');
    const latest = points.at(-1);
    const canvas = field(name, 'plot');
    const state = field(name, 'state');
    canvas.hidden = !latest || !window.Chart;
    state.hidden = !canvas.hidden;
    field(name, 'dd').hidden = canvas.hidden;
    field(name, 'value').textContent = latest ? latest[1].toFixed(4) : '';
    field(name, 'date').textContent = latest
      ? day(points[0][0]) + ' 至 ' + (period === '4h' && !isDailyOnly ? clock(latest[0]) : day(latest[0])) + (isDailyOnly ? '（日频）' : '')
      : '';
    if (canvas.hidden) {
      renderKpis(name, null);
      const isLoading = isPF ? pfLoading : Boolean(panel.loading);
      const isError = isPF ? pfError : Boolean(panel.error);
      const hasData = isPF ? pfData !== null : Boolean(panel.series);
      state.textContent = latest ? '图表组件暂时不可用'
        : (isLoading || (!hasData && !isError)) ? '加载净值…'
        : isError ? '净值暂时不可用'
        : (isPF && name === 'live') ? '实盘上线未满 24 小时，延迟公开净值将于满 24 小时后显示'
        : '暂无此粒度净值';
      return;
    }

    const data = points.map(([x, y]) => ({ x: x * 1000, y }));
    let peak = fixedBase ? 1 : 0;
    let maxDrawdown = 0;
    const drawdowns = data.map(({ x, y }) => {
      peak = Math.max(peak, y);
      const dd = fixedBase ? (y - peak) : (peak > 0 ? y / peak - 1 : 0);
      maxDrawdown = Math.min(maxDrawdown, dd);
      return { x, y: dd };
    });
    field(name, 'max-dd').textContent = '最大回撤 ' + percent(maxDrawdown);
    renderKpis(name, computeKpis(points, fixedBase, maxDrawdown));
    panel.chart = makeChart(canvas, data, name, false, yScale);
    panel.ddChart = makeChart(field(name, 'dd-plot'), drawdowns, name, true, yScale);
  }

  function makeChart(canvas, data, name, drawdown, yScale) {
    const color = css(drawdown ? '--dd' : panels[name].color);
    const yType = !drawdown && name === 'backtest' ? yScale : 'linear';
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
    if (name === 'live' || name === history) draw(name);
  }

  async function fetchPF(url) {
    const response = await fetch(url, { cache: 'no-cache', signal: timeoutSignal(12000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (data?.version !== 1 && data?.version !== 2) throw new Error('Invalid PF public NAV');
    return data;
  }

  async function refreshPF() {
    if (view.hidden || pfLoading) return;
    pfLoading = true;
    try {
      let data;
      try {
        data = await fetchPF(PF_PUBLIC_V2_URL);
      } catch {
        data = await fetchPF(PF_PUBLIC_URL);
      }
      pfData = data;
      pfError = false;
    } catch {
      pfError = true;
    } finally {
      pfLoading = false;
    }
    if (strategy === 'PREDICT') Object.keys(panels).forEach(draw);
  }

  function retryMissingOrErrored() {
    if (view.hidden || document.visibilityState !== 'visible') return;
    for (const name of Object.keys(panels)) {
      const panel = panels[name];
      if (panel.error || !panel.series) refresh(name);
    }
    if (pfError || !pfData) refreshPF();
  }

  for (const [group, setValue, names] of [
    ['public-strategy', value => { strategy = value; updateMandate(); }, Object.keys(panels)],
    ['public-period', value => { period = value; }, Object.keys(panels)],
    ['public-history', value => {
      history = value;
      field('backtest', 'panel').hidden = history !== 'backtest';
      field('paper', 'panel').hidden = history !== 'paper';
    }, ['backtest', 'paper']],
    ['public-scale', value => { backtestScale = value; scaleUserPicked = true; }, ['backtest']]
  ]) {
    const controls = document.querySelectorAll('#' + group + ' button');
    controls.forEach(button => button.addEventListener('click', () => {
      setValue(button.dataset.value);
      controls.forEach(control => control.setAttribute('aria-pressed', String(control === button)));
      names.forEach(draw);
    }));
  }

  updateMandate();
  window.redrawPublicNav = () => {
    if (view.hidden) return;
    Object.keys(panels).forEach(draw);
    retryMissingOrErrored();
  };
  window.addEventListener('online', retryMissingOrErrored);
  document.addEventListener('visibilitychange', retryMissingOrErrored);

  function startInitialFetches() {
    if (view.hidden) return;
    Object.keys(panels).forEach(refresh);
    refreshPF();
  }
  let hasSiteKey = false;
  try { hasSiteKey = Boolean(localStorage.getItem('v6_site_key')); } catch {}
  if (hasSiteKey) {
    setTimeout(startInitialFetches, 1000);
  } else {
    startInitialFetches();
  }

  setInterval(() => {
    if (document.visibilityState === 'visible' && !view.hidden) {
      Object.keys(panels).forEach(refresh);
      refreshPF();
    }
  }, 5 * 60 * 1000);
})();
