/* PREDICT (Tri-Leg: A3 + A2 + V0) dedicated view — exact KEEL/TIDE style, real time axis, no dots, O(N) alignment. */
(() => {
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const fmtU = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : ((+v >= 0 ? '+' : '') + (+v).toFixed(d) + 'U');
  const fmtNum = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : (+v).toFixed(d);
  const fmtPct = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : ((+v >= 0 ? '+' : '') + (+v).toFixed(d) + '%');
  const fmtC = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : ((+v >= 0 ? '+' : '') + (+v).toFixed(d) + '¢');
  // Frame age is measured at the server heartbeat. Client time only expires snapshots.
  function bookView(m, minutes, heartbeat, now) {
    const q = m.book_status || m.bbo || {};
    const state = q.state || (m.bbo ? 'two_sided' : 'waiting');
    const price = x => Number.isFinite(x) ? x.toFixed(2) : '—';
    const labels = {
      two_sided: price(q.bid) + ' / ' + price(q.ask),
      ask_only: '仅卖 ' + price(q.ask),
      bid_only: '仅买 ' + price(q.bid),
      empty: '空簿', crossed: '报价交叉', waiting: '等待首帧'
    };
    const age = q.age_ms;
    const since = now - Number(m.start);
    const lag = now - Date.parse(heartbeat || '') / 1000;
    const result = (color, text, note) => ({color, text, note});
    if (!Number.isFinite(lag) || lag > 120 || lag < -30)
      return result('r', '快照过期', '请检查首尔心跳和设备时间');
    if (Number.isFinite(since) && since >= minutes * 60)
      return result('n', '已换场', '上一场已到期，等待新场次快照');
    if (!Number.isFinite(since) || since < 0 || state === 'waiting')
      return result('y', '等待首帧', '尚未收到本场报价');
    if (!Number.isFinite(age) || age < 0 || age > 3000)
      return result('r', '报价过期', '快照时距上次报价 ' + (Number.isFinite(age) ? age + ' ms' : '未知'));
    const label = labels[state] || '状态未知';
    if (state === 'crossed' || state === 'empty' || !(state in labels))
      return result('r', label, '无有效报价');
    const fresh = '快照时距上次报价 ' + age + ' ms';
    if (state === 'two_sided') return result('g', label, fresh + '，双边报价');
    const late = minutes === 15 && since >= 601;
    const reason = minutes === 5 ? '仅有单边报价' : late ? '本场决策已结束' : '决策时若仍为单边，将跳过该次交易';
    return result(late ? 'n' : 'y', label, fresh + '，' + reason);
  }

  function bookHistory(decs) {
    const seen = new Set();
    let missing = 0, stale = 0;
    for (const d of decs) {
      if (d.start == null || d.m == null || d.m < 3 || d.m > 10) continue;
      const key = d.start + '/' + d.m;
      if (seen.has(key)) continue;
      seen.add(key);
      if (d.skip === 'missing_bbo' && d.has_b15 === false) missing++;
      if (d.skip === 'stale_bbo' && (d.age15_ms > 3000 || d.age15_ms < 0)) stale++;
      if (seen.size === 60) break;
    }
    return seen.size ? '最近 ' + seen.size + ' 个决策时点，15m 缺双边跳过 ' + missing + ' 次，报价过期跳过 ' + stale + ' 次' : '暂无决策记录';
  }

  function skipLabel(d) {
    if (d.skip !== 'missing_bbo') return '';
    if (d.has_b15 !== false) return d.has_m5 === false ? '缺少 5m 参考价' : '缺少有效报价';
    const side = {ask_only:'仅卖', bid_only:'仅买', waiting:'等待首帧', crossed:'报价交叉', empty:'空簿'};
    return '15m ' + (side[d.book15?.state] || '缺双边') + '，跳过' + (d.has_m5 === false ? '，5m 无参考价' : '');
  }
  const fmtAge = s => s == null || !Number.isFinite(s) ? '—' : (s < 120 ? s + ' 秒前' : s < 7200 ? Math.round(s / 60) + ' 分钟前' : Math.round(s / 3600) + ' 小时前');
  const bjFull = ms => {
    const t = typeof ms === 'number' ? ms : Date.parse(ms || '');
    if (!Number.isFinite(t)) return '—';
    return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  };
  const bjTime = iso => {
    const t = typeof iso === 'number' ? iso : Date.parse(iso || '');
    if (!Number.isFinite(t)) return '—';
    return new Date(t + 8 * 3600 * 1000).toISOString().slice(5, 19).replace('T', ' ');
  };
  const bjTick = (ms, spanMs) => {
    if (!Number.isFinite(ms)) return '';
    const s = new Date(ms + 8 * 3600 * 1000).toISOString();
    if (spanMs <= 36 * 3600 * 1000) return s.slice(11, 16);
    if (spanMs <= 14 * 864e5) return s.slice(5, 10) + ' ' + s.slice(11, 16);
    return s.slice(5, 10);
  };
  const toLocalBJ = ms => Number.isFinite(ms) ? new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 16) : '';
  const fromLocalBJ = val => {
    if (!val) return null;
    const t = Date.parse(val + ':00+08:00');
    return Number.isFinite(t) ? t : null;
  };
  const dayLabel = sec => new Date(sec * 1000 + 8 * 3600 * 1000).toISOString().slice(5, 10);
  const ageS = iso => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null;
  };

  const latencyLabels = {
    spot_close_to_recv_ms: '币安现货 1m 收盘→首尔到达',
    tick_close_to_finalize_ms: 'aggTrade 1m 逐笔聚合延迟',
    pf_book_src_to_recv_ms: 'Predict.fun 盘口源→首尔到达',
    decision_lag_ms: '决策唤醒延迟（整分钟后）',
    bbo_age_at_decision_ms: '决策时刻盘口年龄',
    model_compute_ms: '特征 + 三腿模型计算',
    quote_rtt_ms: '币安 get-quote 报价 RTT',
    order_rtt_ms: '币安 place-order 下单 RTT',
    signal_to_ack_ms: '信号触发→下单确认（总耗时）',
    venue_settle_ms: '交易所撮合结算耗时',
    total_e2e_from_close_ms: '现货收盘→下单确认（实测全链路）',
    total_e2e_est_ms: '现货收盘→下单确认（估算全链路）',
  };
  const reasonLabels = {
    edge_below_min: 'edge 不足 2¢',
    stale_bbo: '盘口过期',
    no_bbo: '缺少盘口',
    no_mid5: '缺少 5m 参考价',
    outside_window: '非交易分钟 (m=3..10)',
    round_limit: '本场已达上限',
    prob_below_min: '概率低于阈值',
    v4_vec_unready: '逐笔特征未就绪',
    opposite_leg_conflict: '反向腿冲突拦截',
    halted: '日止损锁定',
    shadow_signal: '影子信号',
    triggered: '已触发下单',
    quote_reject: '报价风控拒单',
  };
  const legShort = lg => !lg ? 'V0' : (lg.includes('A3') ? 'A3' : (lg.includes('A2') ? 'A2' : (lg.includes('V0') || lg.includes('M4a') ? 'V0' : lg)));

  let charts = {};
  const LIVEV = { range: 'all', from: null, to: null, step: 0, pnl: true, dd: true };
  const TRACKV = { range: 'all', from: null, to: null, layout: 'split', tri: true, live: true, a3: true, a2: true, v0: true };
  const MODELV = { range: 'all', dailySrc: 'model', dailyMonth: 'recent30' };
  let HIDDEN_SERIES = {};
  try {
    const o = JSON.parse(localStorage.getItem('pf_live_opts_v2') || '{}');
    if (typeof o.pnl === 'boolean') LIVEV.pnl = o.pnl;
    if (typeof o.dd === 'boolean') LIVEV.dd = o.dd;
    if (typeof o.step === 'number') LIVEV.step = o.step;
  } catch {}
  try {
    const t = JSON.parse(localStorage.getItem('pf_track_opts_v2') || '{}');
    for (const k of ['tri', 'live', 'a3', 'a2', 'v0']) if (typeof t[k] === 'boolean') TRACKV[k] = t[k];
    if (['split', 'legs3', 'single'].includes(t.layout)) TRACKV.layout = t.layout;
    if (['1d', '1w', 'all'].includes(t.range)) TRACKV.range = t.range;
  } catch {}
  try {
    const mv = JSON.parse(localStorage.getItem('pf_model_opts_v1') || '{}');
    if (['all', 'fwd', 'paper', '30d'].includes(mv.range)) MODELV.range = mv.range;
    if (['model', 'paper', 'live'].includes(mv.dailySrc)) MODELV.dailySrc = mv.dailySrc;
    if (typeof mv.dailyMonth === 'string' && (mv.dailyMonth === 'recent30' || /^\d{4}-\d{2}$/.test(mv.dailyMonth))) MODELV.dailyMonth = mv.dailyMonth;
  } catch {}
  try {
    const h = JSON.parse(localStorage.getItem('pf_hidden_series_v1') || '{}');
    if (h && typeof h === 'object') HIDDEN_SERIES = h;
  } catch {}
  let activeDetail = null;
  let lastFeedRef = null;
  let lastTabRef = null;
  const MARKER_OPEN = {};
  let deferredRender = null;
  const fmtBudget = v => v == null || !Number.isFinite(+v) ? '—' : (Number.isInteger(+v) ? (+v) + 'U' : (+v >= 10 ? (+v).toFixed(1) + 'U' : (+v).toFixed(2) + 'U'));
  const chipHtml = (id, key, color, label, val, on) =>
    `<button type="button" class="s-chip${on ? '' : ' off'}" data-chip="${esc(key)}" id="${esc(id)}"><i style="background:${color}"></i><span>${esc(label)}</span>${val != null ? `<span class="sv">${esc(val)}</span>` : ''}</button>`;

  function saveModelOpts() {
    try { localStorage.setItem('pf_model_opts_v1', JSON.stringify(MODELV)); } catch {}
  }

  function saveLiveOpts() {
    try { localStorage.setItem('pf_live_opts_v2', JSON.stringify({ pnl: LIVEV.pnl, dd: LIVEV.dd, step: LIVEV.step })); } catch {}
  }
  function saveTrackOpts() {
    try {
      localStorage.setItem('pf_track_opts_v2', JSON.stringify({
        range: TRACKV.range, layout: TRACKV.layout,
        tri: TRACKV.tri, live: TRACKV.live, a3: TRACKV.a3, a2: TRACKV.a2, v0: TRACKV.v0,
      }));
    } catch {}
  }
  function seriesKey(canvas, ds) {
    return `${canvas?.id || 'c'}::${ds?._key || ds?._kind || ds?.label || ''}`;
  }
  function isSeriesHidden(key) {
    return !!HIDDEN_SERIES[key];
  }
  function setSeriesHidden(key, hidden) {
    if (!key) return;
    if (hidden) HIDDEN_SERIES[key] = true;
    else delete HIDDEN_SERIES[key];
    try { localStorage.setItem('pf_hidden_series_v1', JSON.stringify(HIDDEN_SERIES)); } catch {}
  }
  function applyHiddenState(canvas, datasets) {
    return datasets.map(ds => {
      const k = seriesKey(canvas, ds);
      if (ds.hidden == null && isSeriesHidden(k)) return { ...ds, hidden: true };
      return ds;
    });
  }
  function legendClickHandler(canvas) {
    return (e, legendItem, legend) => {
      const idx = legendItem.datasetIndex;
      const ci = legend.chart;
      const ds = ci.data.datasets[idx];
      const nextVis = !ci.isDatasetVisible(idx);
      ci.setDatasetVisibility(idx, nextVis);
      ci.update();
      setSeriesHidden(seriesKey(canvas, ds), !nextVis);
      if (typeof ds?._onToggle === 'function') ds._onToggle(nextVis);
    };
  }

  let bookTimer;
  function destroyCharts() {
    clearInterval(bookTimer);
    Object.values(charts).forEach(c => { try { c?.destroy?.(); } catch {} });
    charts = {};
  }

  function getFlowMap(feed) {
    const flows = feed?.live_curve?.cash_flows || feed?.curve_stats?.cash_flows || [];
    const m = new Map();
    for (const f of flows) {
      const t = Date.parse(f?.t || '');
      if (Number.isFinite(t)) m.set(t, f);
    }
    return m;
  }

  function formatFlowNote(e) {
    if (!e) return '';
    const amt = +e.amount_usd;
    const cap = +e.capital_usd;
    const kind = amt > 0 ? '资金转入 +' : '资金转出 ';
    const base = `${kind}${Math.abs(amt).toLocaleString('zh-CN', { maximumFractionDigits: 4 })} U · 本金 ${cap.toLocaleString('zh-CN', { maximumFractionDigits: 4 })} U`;
    return e.note ? `${base}（${e.note}）` : base;
  }

  function getEventMarkers(feed) {
    const iters = [];
    const events = new Map();
    for (const it of [...(feed?.model_ref?.allocation_events || []), ...(feed?.iterations || [])]) {
      if (it?.t) events.set(it.t, it);
    }
    for (const it of events.values()) {
      const t = Date.parse(it?.t || '');
      if (Number.isFinite(t) && it.label) {
        iters.push({
          t,
          kind: it.kind === 'launch' ? 'launch' : 'iter',
          title: String(it.label),
          flowText: '',
        });
      }
    }
    const flows = [];
    for (const f of (feed?.live_curve?.cash_flows || feed?.curve_stats?.cash_flows || [])) {
      const t = Date.parse(f?.t || '');
      if (!Number.isFinite(t)) continue;
      const amt = +f.amount_usd;
      const cap = +f.capital_usd;
      const sign = amt >= 0 ? '+' : '';
      const shortFlow = `${sign}${amt.toLocaleString('zh-CN', { maximumFractionDigits: 4 })} U → 本金 ${cap.toLocaleString('zh-CN', { maximumFractionDigits: 4 })} U`;
      flows.push({ t, shortFlow, fullFlow: formatFlowNote(f) });
    }
    const merged = iters.map(x => ({ ...x }));
    for (const fl of flows) {
      const match = merged.find(m => Math.abs(m.t - fl.t) <= 300000);
      if (match) {
        match.kind = 'both';
        match.flowText = fl.shortFlow;
      } else {
        merged.push({ t: fl.t, kind: 'flow', title: fl.fullFlow, flowText: '' });
      }
    }
    merged.sort((a, b) => a.t - b.t);
    const badgeTxt = k => k === 'both' ? '策略+资金' : k === 'launch' ? '实盘上线' : k === 'flow' ? '资金划转' : '策略迭代';
    const badgeCls = k => k === 'flow' ? 'y' : k === 'launch' ? 'g' : '';
    return merged.map(m => ({
      t: m.t,
      kind: m.kind,
      badge: badgeTxt(m.kind),
      badgeCls: badgeCls(m.kind),
      title: m.title,
      flowText: m.flowText,
      label: m.flowText ? `${m.title}（${m.flowText}）` : m.title,
    }));
  }

  function renderMarkerTable(markers, idPrefix) {
    if (!markers.length) return '';
    const isOpen = !!MARKER_OPEN[idPrefix];
    const rows = [...markers].reverse().map(m => `
      <tr>
        <td style="white-space:nowrap">${bjFull(m.t).slice(5, 16)}</td>
        <td style="white-space:nowrap"><span class="badge ${m.badgeCls}">${esc(m.badge)}</span></td>
        <td style="text-align:left;white-space:normal;line-height:1.45">${esc(m.title)}${m.flowText ? `<span style="color:var(--text-2)"> · ${esc(m.flowText)}</span>` : ''}</td>
      </tr>`).join('');
    return `
      <div id="${idPrefix}-panel" ${isOpen ? '' : 'hidden'} style="margin:6px 0 10px">
        <div class="scroll"><table>
          <tr><th>时间（北京）</th><th>类型</th><th>详情</th></tr>
          ${rows}
        </table></div>
      </div>`;
  }

  function bindMarkerToggle(root, markers, idPrefix) {
    const btn = root.querySelector(`#${idPrefix}-toggle`);
    const panel = root.querySelector(`#${idPrefix}-panel`);
    if (!btn || !panel) return;
    btn.textContent = MARKER_OPEN[idPrefix] ? '收起节点 ▴' : `展开节点（${markers.length}）▾`;
    btn.onclick = () => {
      const opening = panel.hidden;
      panel.hidden = !opening;
      MARKER_OPEN[idPrefix] = opening;
      btn.textContent = opening ? '收起节点 ▴' : `展开节点（${markers.length}）▾`;
    };
  }

  function nearestMarkerText(ptT, markers, pts) {
    if (!Number.isFinite(ptT) || !markers?.length || !pts?.length) return '';
    const hits = [];
    for (const m of markers) {
      let best = pts[0], bestD = Math.abs(pts[0].t - m.t);
      for (let i = 1; i < pts.length; i++) {
        const d = Math.abs(pts[i].t - m.t);
        if (d < bestD) { best = pts[i]; bestD = d; }
      }
      if (best.t === ptT && bestD <= 1800000) hits.push(m.label);
    }
    return hits.join(' | ');
  }

  function sampleBuckets(pts, stepSec, keepSet) {
    if (!stepSec || pts.length <= 2) return pts;
    const ms = stepSec * 1000;
    const picked = new Set([pts[0]]);
    let lastBucketPt = pts[0];
    let curB = Math.floor(pts[0].t / ms);
    for (let i = 1; i < pts.length; i++) {
      const b = Math.floor(pts[i].t / ms);
      if (b === curB && lastBucketPt !== pts[0]) {
        picked.delete(lastBucketPt);
        picked.add(pts[i]);
        lastBucketPt = pts[i];
      } else {
        picked.add(pts[i]);
        lastBucketPt = pts[i];
        curB = b;
      }
    }
    if (keepSet && keepSet.size) {
      for (const p of pts) {
        if (keepSet.has(p.t) || p.outcome === 'FLOW') picked.add(p);
      }
    }
    return pts.filter(p => picked.has(p));
  }

  function pfNavStrip(id, series, wa, wb, onSet) {
    const c = document.getElementById(id);
    if (!c || !series.length) return;
    const box = c.parentElement.getBoundingClientRect();
    if (!box.width) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = box.width * dpr;
    c.height = box.height * dpr;
    c.style.width = box.width + 'px';
    c.style.height = box.height + 'px';
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = box.width, h = box.height;
    g.clearRect(0, 0, w, h);
    const t0 = series[0][0], t1 = series[series.length - 1][0];
    let lo = Infinity, hi = -Infinity;
    series.forEach(p => { if (Number.isFinite(p[1])) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } });
    if (!(hi > lo)) hi = lo + 1e-4;
    const pad = (hi - lo) * 0.08;
    lo -= pad; hi += pad;
    const span = Math.max(1, t1 - t0);
    const X = t => (t - t0) / span * w;
    const Y = v => h - 4 - (v - lo) / (hi - lo) * (h - 8);
    g.strokeStyle = cssVar('--grid') || '#ebe9e4';
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, w - 1, h - 1);
    g.strokeStyle = cssVar('--text-2') || '#52514e';
    g.lineWidth = 1.2;
    g.beginPath();
    const st = Math.max(1, Math.floor(series.length / Math.max(1, w * 1.5)));
    let first = true;
    for (let i = 0; i < series.length; i += st) {
      const v = series[i][1];
      if (!Number.isFinite(v)) continue;
      const x = X(series[i][0]), y = Y(v);
      first ? g.moveTo(x, y) : g.lineTo(x, y);
      first = false;
    }
    const last = series[series.length - 1];
    if (last && Number.isFinite(last[1])) g.lineTo(X(last[0]), Y(last[1]));
    g.stroke();
    const a = Math.max(t0, Math.min(t1, wa)), b = Math.max(t0, Math.min(t1, wb));
    const xa = X(a), xb = X(b);
    const acc = cssVar('--long') || '#1baf7a';
    g.fillStyle = acc + '26';
    g.fillRect(xa, 0, Math.max(2, xb - xa), h);
    g.fillStyle = acc;
    g.fillRect(xa - 2, 0, 4, h);
    g.fillRect(xb - 2, 0, 4, h);
    c._nav = { t0, t1, xa, xb, a, b, onSet, min: Math.max(600000, span / 100) };
    if (c._bound) return;
    c._bound = true;
    let drag = null, raf = 0;
    const tAt = e => {
      const n = c._nav, r = c.getBoundingClientRect();
      return n.t0 + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * Math.max(1, n.t1 - n.t0);
    };
    const hit = e => {
      const n = c._nav, x = e.clientX - c.getBoundingClientRect().left;
      return Math.abs(x - n.xa) < 8 ? 'a' : Math.abs(x - n.xb) < 8 ? 'b' : (x > n.xa && x < n.xb) ? 'move' : 'new';
    };
    const fire = (a2, b2) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { try { c._nav.onSet(a2, b2); } catch (err) { console.error(err); } });
    };
    c.addEventListener('pointerdown', e => {
      const n = c._nav;
      if (!n) return;
      drag = { k: hit(e), t: tAt(e), a: n.a, b: n.b };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      const n = c._nav;
      if (!n) return;
      if (!drag) {
        const k = hit(e);
        c.style.cursor = k === 'a' || k === 'b' ? 'ew-resize' : k === 'move' ? 'grab' : 'crosshair';
        return;
      }
      const t = tAt(e);
      let a2 = drag.a, b2 = drag.b;
      if (drag.k === 'a') a2 = Math.min(t, drag.b - n.min);
      else if (drag.k === 'b') b2 = Math.max(t, drag.a + n.min);
      else if (drag.k === 'move') {
        const len = drag.b - drag.a;
        a2 = Math.max(n.t0, Math.min(n.t1 - len, drag.a + (t - drag.t)));
        b2 = a2 + len;
        c.style.cursor = 'grabbing';
      } else {
        a2 = Math.min(drag.t, t);
        b2 = Math.max(drag.t, t);
        if (b2 - a2 < n.min) b2 = Math.min(n.t1, a2 + n.min);
      }
      fire(a2, b2);
    });
    const end = () => { drag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  function makeTimeChart(canvas, datasets, xMin, xMax, opts = {}) {
    if (!canvas || !window.Chart) return null;
    const grid = cssVar('--grid') || '#ebe9e4';
    const tx = cssVar('--text-2') || '#52514e';
    const spanMs = Math.max(1, (xMax ?? 1) - (xMin ?? 0));
    const dsNorm = applyHiddenState(canvas, datasets);
    return new Chart(canvas, {
      type: 'line',
      data: { datasets: dsNorm },
      options: {
        animation: false,
        maintainAspectRatio: false,
        parsing: false,
        normalized: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        plugins: {
          legend: {
            display: opts.showLegend !== undefined ? opts.showLegend : dsNorm.length > 1,
            labels: { color: tx, boxWidth: 12 },
            onClick: legendClickHandler(canvas),
          },
          ...(opts.iterAt?.length ? { iterLine: { at: opts.iterAt } } : {}),
          tooltip: {
            callbacks: {
              title: items => items.length ? bjFull(items[0].parsed.x) + ' 北京' : '',
              label: ctx => opts.tooltipFmt ? opts.tooltipFmt(ctx) : `${ctx.dataset.label || ''}: ${(+ctx.parsed.y).toFixed(4)}`,
              ...(opts.afterLabel ? { afterLabel: opts.afterLabel } : {}),
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            min: xMin,
            max: xMax,
            grid: { display: false },
            ticks: {
              color: tx,
              maxTicksLimit: 7,
              maxRotation: 0,
              callback: v => bjTick(v, spanMs),
            },
          },
          y: {
            max: opts.yMax,
            afterFit: scale => { scale.width = Math.max(58, scale.width); },
            ticks: { color: tx, maxTicksLimit: opts.yTicks || 6, callback: opts.yTick || (v => (+v).toFixed(4)) },
            grid: { color: grid },
          },
        },
      },
    });
  }

  function makeLineChart(canvas, labels, datasets, opts = {}) {
    if (!canvas || !window.Chart) return null;
    const grid = cssVar('--grid') || '#ebe9e4';
    const tx = cssVar('--text-2') || '#52514e';
    const dsNorm = applyHiddenState(canvas, datasets);
    return new Chart(canvas, {
      type: 'line',
      data: { labels, datasets: dsNorm },
      options: {
        animation: false,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: dsNorm.length > 1,
            labels: { color: tx, boxWidth: 12 },
            onClick: legendClickHandler(canvas),
          },
          tooltip: {
            callbacks: {
              label: ctx => opts.tooltipFmt ? opts.tooltipFmt(ctx) : `${ctx.dataset.label || ''}: ${(+ctx.raw).toFixed(4)}`,
            },
          },
        },
        scales: {
          x: { ticks: { color: tx, maxTicksLimit: 7, maxRotation: 0 }, grid: { display: false } },
          y: {
            max: opts.yMax,
            ticks: { color: tx, maxTicksLimit: 6, callback: opts.yTick || (v => v) },
            grid: { color: grid },
          },
        },
      },
    });
  }

  function renderEmpty(el, msg) {
    el.innerHTML = `<div class="card"><h2>PREDICT · 预测市场</h2><div class="note">${esc(msg)}</div></div>`;
  }

  function parseLivePts(feed) {
    const raw = (feed?.live_curve?.points || []).filter(p => p && Number.isFinite(Date.parse(p[0])));
    const mode = feed?.live_curve?.mode || '';
    const isSettled = mode === 'per_15m_round' || mode === 'per_trade';
    const cap0 = +(feed?.initial_capital_usd || 300);
    const pts = [];
    for (const p of raw) {
      const t = Date.parse(p[0]);
      const obj = isSettled ? {
        t,
        eq: +p[1],
        nav: +p[2],
        pnl: +p[3],
        tpnl: +(p[4] || 0),
        outcome: p[5] || '',
        side: p[6] || '',
        mstart: p[7],
        idx: p[8] ?? 0,
        simNav: p[9] != null ? +p[9] : +p[2],
        simPnl: p[10] != null ? +p[10] : +p[3],
        simTpnl: p[11] != null ? +p[11] : +(p[4] || 0),
        roundN: p[12] != null ? +p[12] : 1,
      } : {
        t, eq: +p[1], nav: +p[4], pnl: +p[5], tpnl: 0, outcome: '', side: '', mstart: null, idx: 0,
        simNav: +p[4], simPnl: +p[5], simTpnl: 0, roundN: 1,
      };
      // Deduplicate identical timestamps (keep latest) to keep Chart.js strictly monotonic
      if (pts.length && obj.t === pts[pts.length - 1].t) pts[pts.length - 1] = obj;
      else pts.push(obj);
    }
    pts.sort((a, b) => a.t - b.t);
    let pkNav = -Infinity, pkPnl = 0;
    for (const p of pts) {
      pkNav = Math.max(pkNav, p.nav);
      pkPnl = Math.max(pkPnl, p.pnl);
      p.ddPct = pkNav > 0 ? (p.nav / pkNav - 1) * 100 : 0;
      p.ddU = p.pnl - pkPnl;
      p.ddFixedPct = cap0 > 0 ? (p.ddU / cap0) * 100 : 0;
    }
    return pts;
  }

  function parseNavPairs(raw) {
    return (raw || [])
      .map(p => ({ t: +p[0] * 1000, nav: +p[1] }))
      .filter(p => Number.isFinite(p.t) && Number.isFinite(p.nav))
      .sort((a, b) => a.t - b.t);
  }

  function buildTrackSeries(feed) {
    const src = feed.paper_continuous?.length ? feed.paper_continuous : (feed.model_ref?.paper_m4a_hold_series || []);
    const paperRaw = parseNavPairs(src);
    const a3Raw = parseNavPairs(feed.paper_legs_continuous?.A3_M4a_Hold?.length ? feed.paper_legs_continuous.A3_M4a_Hold : (feed.model_ref?.paper_a3_series || []));
    const v0Raw = parseNavPairs(feed.paper_legs_continuous?.V0_M4a_Hold?.length ? feed.paper_legs_continuous.V0_M4a_Hold : (feed.model_ref?.paper_v0_series || []));
    const a2Raw = parseNavPairs(feed.paper_legs_continuous?.A2_M1_Hold?.length ? feed.paper_legs_continuous.A2_M1_Hold : (feed.model_ref?.paper_a2_series || []));
    const livePts = parseLivePts(feed);
    let liveOnPaper = [];
    if (livePts.length) {
      let baseNav = 1.0;
      if (paperRaw.length) {
        const t0 = livePts[0].t;
        let lastBefore = paperRaw[0];
        for (const p of paperRaw) {
          if (p.t <= t0) lastBefore = p;
          else break;
        }
        baseNav = lastBefore.nav;
      }
      liveOnPaper = livePts.map(p => ({ ...p, trackNav: p.nav * baseNav, baseNav }));
    }
    return { paperRaw, a3Raw, v0Raw, a2Raw, liveOnPaper };
  }

  function drawOverviewTrack(feed) {
    const canvas = document.getElementById('pf-track-plot');
    const ddCanvas = document.getElementById('pf-track-dd');
    if (!canvas) return;
    const { paperRaw, a3Raw, v0Raw, a2Raw, liveOnPaper } = buildTrackSeries(feed);
    const markers = getEventMarkers(feed);
    const dataTimes = [
      ...(paperRaw.length ? [paperRaw[0].t, paperRaw[paperRaw.length - 1].t] : []),
      ...(a3Raw.length ? [a3Raw[0].t, a3Raw[a3Raw.length - 1].t] : []),
      ...(v0Raw.length ? [v0Raw[0].t, v0Raw[v0Raw.length - 1].t] : []),
      ...(a2Raw.length ? [a2Raw[0].t, a2Raw[a2Raw.length - 1].t] : []),
      ...(liveOnPaper.length ? [liveOnPaper[0].t, liveOnPaper[liveOnPaper.length - 1].t] : []),
    ];
    const lastData = dataTimes.length ? Math.max(...dataTimes) : 0;
    const allTimes = [...dataTimes, ...markers.map(m => m.t)];
    if (!allTimes.length) return;
    const first = Math.min(...allTimes), lastMarker = markers.length ? Math.max(...markers.map(m => m.t)) : lastData;
    const last = Math.max(...allTimes);
    const now = Date.now();
    const preset = TRACKV.range && { '1d': now - 864e5, '1w': now - 7 * 864e5, all: first }[TRACKV.range];
    const wa = Math.max(first, TRACKV.range ? preset : (TRACKV.from ?? first));
    const wb = Math.min(last, TRACKV.range ? last : (TRACKV.to ?? last));
    const padRight = (wb >= lastMarker && lastMarker > lastData) ? 3 * 60000 : 0;
    const xMin = wa, xMax = Math.max(wa + 60000, wb + padRight);

    const pWin = paperRaw.filter(p => p.t >= xMin - 864e5 && p.t <= xMax);
    const a3Win = a3Raw.filter(p => p.t >= xMin - 864e5 && p.t <= xMax);
    const v0Win = v0Raw.filter(p => p.t >= xMin - 864e5 && p.t <= xMax);
    const a2Win = a2Raw.filter(p => p.t >= xMin - 864e5 && p.t <= xMax);
    const lWin = liveOnPaper.filter(p => p.t >= xMin - 864e5 && p.t <= xMax);
    const markerTimes = markers.map(m => m.t).filter(t => t >= xMin && t <= xMax);
    const paperLbl = feed.model_ref?.paper_label || '三腿合计纸面';
    const layout = TRACKV.layout || 'split';

    const syncTrackCheckbox = (id, key) => vis => {
      TRACKV[key] = vis;
      saveTrackOpts();
      const cb = document.getElementById(id);
      if (cb) cb.checked = vis;
    };

    const mkTriDs = () => ({
      _kind: 'tri', _key: 'tri', _onToggle: syncTrackCheckbox('pf-tshow-tri', 'tri'),
      label: paperLbl,
      data: pWin.map(p => ({ x: p.t, y: p.nav })),
      borderColor: cssVar('--paper') || '#eb6834',
      borderWidth: 2.1,
      pointRadius: 0,
      pointHoverRadius: 4,
    });
    const mkLiveDs = () => ({
      _kind: 'live', _key: 'live', _onToggle: syncTrackCheckbox('pf-tshow-live', 'live'),
      label: '实盘（15m 结算，衔接第一单起）',
      data: lWin.map(p => ({ x: p.t, y: p.trackNav })),
      borderColor: cssVar('--long') || '#1baf7a',
      borderWidth: 2.1,
      pointRadius: 0,
      pointHoverRadius: 4,
    });
    const mkA3Ds = () => ({
      _kind: 'a3', _key: 'a3', _onToggle: syncTrackCheckbox('pf-tshow-a3', 'a3'),
      label: 'A3_M4a_Hold 纸面 (历史60U)',
      data: a3Win.map(p => ({ x: p.t, y: p.nav })),
      borderColor: '#f59e0b',
      borderWidth: 1.7,
      borderDash: layout === 'single' ? [4, 3] : [],
      pointRadius: 0,
      pointHoverRadius: 4,
    });
    const mkA2Ds = () => ({
      _kind: 'a2', _key: 'a2', _onToggle: syncTrackCheckbox('pf-tshow-a2', 'a2'),
      label: 'A2_M1_Hold 纸面 (历史60U)',
      data: a2Win.map(p => ({ x: p.t, y: p.nav })),
      borderColor: '#8b5cf6',
      borderWidth: 1.7,
      borderDash: layout === 'single' ? [3, 3] : [],
      pointRadius: 0,
      pointHoverRadius: 4,
    });
    const mkV0Ds = () => ({
      _kind: 'v0', _key: 'v0', _onToggle: syncTrackCheckbox('pf-tshow-v0', 'v0'),
      label: 'V0_M4a_Hold 纸面 (固定30U 估算)',
      data: v0Win.map(p => ({ x: p.t, y: p.nav })),
      borderColor: '#2a78d6',
      borderWidth: 1.7,
      borderDash: layout === 'single' ? [5, 4] : [],
      pointRadius: 0,
      pointHoverRadius: 4,
    });

    const mainDs = [];
    if (TRACKV.tri && pWin.length) mainDs.push(mkTriDs());
    if (layout === 'single') {
      if (TRACKV.a3 && a3Win.length) mainDs.push(mkA3Ds());
      if (TRACKV.a2 && a2Win.length) mainDs.push(mkA2Ds());
      if (TRACKV.v0 && v0Win.length) mainDs.push(mkV0Ds());
    }
    if (TRACKV.live && lWin.length) mainDs.push(mkLiveDs());

    for (const k of ['track', 'trackDd', 'trackLegs', 'trackA3', 'trackA2', 'trackV0']) {
      if (charts[k]) { charts[k].destroy(); delete charts[k]; }
    }
    const trackTooltip = c => {
      const k = c.dataset._kind;
      if (k === 'live' && lWin[c.dataIndex]) {
        const p = lWin[c.dataIndex];
        if (p.outcome === 'FLOW') {
          return `资金划转 · 单位净值 ${p.nav.toFixed(4)}（衔接 ${p.trackNav.toFixed(4)}）`;
        }
        return `实盘 R${p.idx} ${p.outcome || '起点'} · 单位净值 ${p.nav.toFixed(4)}（衔接 ${p.trackNav.toFixed(4)}）`;
      }
      if (k === 'a3') return `A3_M4a_Hold 纸面 ${(+c.parsed.y).toFixed(4)}`;
      if (k === 'a2') return `A2_M1_Hold 纸面 ${(+c.parsed.y).toFixed(4)}`;
      if (k === 'v0') return `V0_M4a_Hold 纸面 ${(+c.parsed.y).toFixed(4)}`;
      return `三腿合计纸面 ${(+c.parsed.y).toFixed(4)}`;
    };
    const trackAfterLabel = c => (c.dataset._kind === 'live' && lWin[c.dataIndex]) ? nearestMarkerText(lWin[c.dataIndex].t, markers, lWin) : '';

    charts.track = makeTimeChart(canvas, mainDs, xMin, xMax, {
      iterAt: markerTimes,
      showLegend: false,
      tooltipFmt: trackTooltip,
      afterLabel: trackAfterLabel,
    });

    const legsWrap = document.getElementById('pf-track-legs-wrap');
    const legs3Wrap = document.getElementById('pf-track-legs3-wrap');
    if (legsWrap) legsWrap.hidden = layout !== 'split';
    if (legs3Wrap) legs3Wrap.hidden = layout !== 'legs3';

    if (layout === 'split') {
      const lc = document.getElementById('pf-track-legs-plot');
      const lEmpty = document.getElementById('pf-track-legs-empty');
      const lds = [];
      if (TRACKV.a3 && a3Win.length) lds.push(mkA3Ds());
      if (TRACKV.a2 && a2Win.length) lds.push(mkA2Ds());
      if (TRACKV.v0 && v0Win.length) lds.push(mkV0Ds());
      if (lc?.parentElement) lc.parentElement.hidden = !lds.length;
      if (lEmpty) lEmpty.hidden = !!lds.length;
      if (lc && lds.length) {
        charts.trackLegs = makeTimeChart(lc, lds, xMin, xMax, {
          iterAt: markerTimes,
          showLegend: false,
          tooltipFmt: trackTooltip,
        });
      }
    } else if (layout === 'legs3') {
      const map3 = [
        ['trackA3', 'pf-track-a3', TRACKV.a3 && a3Win.length ? [mkA3Ds()] : []],
        ['trackA2', 'pf-track-a2', TRACKV.a2 && a2Win.length ? [mkA2Ds()] : []],
        ['trackV0', 'pf-track-v0', TRACKV.v0 && v0Win.length ? [mkV0Ds()] : []],
      ];
      let anyShown = false;
      for (const [ck, cid, ds3] of map3) {
        const el3 = document.getElementById(cid);
        const card3 = el3?.closest('.pf-legcard');
        if (card3) card3.hidden = !ds3.length;
        if (el3 && ds3.length) {
          anyShown = true;
          charts[ck] = makeTimeChart(el3, ds3, xMin, xMax, {
            iterAt: markerTimes,
            showLegend: false,
            tooltipFmt: trackTooltip,
          });
        }
      }
      const l3Empty = document.getElementById('pf-track-legs3-empty');
      if (l3Empty) l3Empty.hidden = anyShown;
    }

    const syncChipStates = () => {
      document.querySelectorAll('#pf-main-chips .s-chip, #pf-legs-chips .s-chip, #pf-legs3-chips .s-chip').forEach(btn => {
        const k = btn.dataset.chip;
        if (k && k in TRACKV) btn.classList.toggle('off', !TRACKV[k]);
      });
    };
    syncChipStates();

    let pk = -Infinity;
    const ddData = paperRaw.filter(p => p.t >= xMin && p.t <= xMax).map(p => {
      pk = Math.max(pk, p.nav);
      return { x: p.t, y: pk > 0 ? (p.nav / pk - 1) * 100 : 0 };
    });
    charts.trackDd = makeTimeChart(ddCanvas, [{
      label: '纸面回撤 (%)',
      data: ddData,
      borderColor: cssVar('--dd') || '#e34948',
      backgroundColor: (cssVar('--dd') || '#e34948') + '22',
      fill: 'origin',
      borderWidth: 1.5,
      pointRadius: 0,
      pointHoverRadius: 4,
    }], xMin, xMax, { iterAt: markerTimes, yMax: 0, yTicks: 4, yTick: v => (+v).toFixed(1) + '%', tooltipFmt: c => `回撤 ${(+c.parsed.y).toFixed(2)}%` });

    pfNavStrip('pf-trackstrip', paperRaw.map(p => [p.t, p.nav]), wa, wb, (a2, b2) => {
      TRACKV.range = null;
      TRACKV.from = a2;
      TRACKV.to = b2 >= last - 6e4 ? null : b2;
      document.querySelectorAll('#pf-trange button').forEach(x => x.classList.remove('on'));
      drawOverviewTrack(feed);
    });
    const meta = document.getElementById('pf-track-meta');
    if (meta && paperRaw.length) {
      const nRounds = feed.curve_stats?.n_rounds ?? Math.max(0, liveOnPaper.filter(p => p.outcome !== 'FLOW').length - 1);
      meta.textContent = `区间：${bjFull(xMin)} → ${bjFull(xMax)}（北京时间）· 合计 ${paperRaw.at(-1).nav.toFixed(4)}` +
        (a3Raw.length ? ` · A3 ${a3Raw.at(-1).nav.toFixed(4)}` : '') +
        (a2Raw.length ? ` · A2 ${a2Raw.at(-1).nav.toFixed(4)}` : '') +
        (v0Raw.length ? ` · V0 ${v0Raw.at(-1).nav.toFixed(4)}` : '') +
        (liveOnPaper.length ? ` · 实盘 ${nRounds} 场（独立单位净值 ${liveOnPaper.at(-1).nav.toFixed(4)}）` : '');
    }
  }

  function renderOverview(el, feed, errMsg) {
    const st = feed.status || {};
    const cfg = st.config || {};
    const pf = st.portfolio || {};
    const rk = st.risk || {};
    const cs = feed.curve_stats || {};
    const w = feed.live_wallet || {};
    const dev = feed.backtest_deviation || {};
    const lat = feed.latency_summary || st.latency || {};
    const cap0 = +(w.initial_capital_usd || feed.initial_capital_usd || 300);
    const freeUsdt = +(w.wallet_balance ?? st.free_usdt ?? 0);
    const posVal = +(w.position_value ?? pf.totalCurrentValue ?? 0);
    const equity = +(w.equity ?? (freeUsdt + posVal));
    const pnlSince = cs.n_settled ? +(cs.pnl_u || 0) : (equity - cap0);
    const nav = cs.n_settled ? +(cs.nav || 1) : (cap0 > 0 ? equity / cap0 : 1);
    const dayPnl = +(w.pnl_today ?? rk.daily_pnl ?? 0);
    const dailyStop = +(cfg.daily_stop_usd || 150);
    const hbAge = ageS(st.t || feed.generated_at_utc);
    const m15 = st.markets?.['15m'] || {};
    const m5 = st.markets?.['5m'] || {};
    const decs = feed.decisions || [];
    const lastDec = decs[0] || {};
    const fills = feed.fills || [];
    const redeems = feed.redeems || [];
    const isLive = st.mode === 'LIVE';
    const snapshot = st.t || feed.generated_at_utc;
    const history = bookHistory(decs);
    const now = Date.now() / 1000;
    const q15 = bookView(m15, 15, snapshot, now), q5 = bookView(m5, 5, snapshot, now);
    const lightBook = (n, m, q) => [
      n + 'm 盘口快照', q.color, q.text,
      n + 'm 场次 ' + (m.start || '—') + ' · ' + q.note
    ];
    const spotAge = st.last_spot_age_ms;
    const errCount = Object.keys(st.errors || {}).length;
    const winTxt = cs.n_settled ? `${cs.n_wins}/${cs.n_settled}（${cs.win_rate_pct}%）` : '暂无已结算';

    const e2eP50 = lat.total_e2e_from_close_ms?.p50 ?? lat.total_e2e_est_ms?.p50;
    const ackP50 = lat.signal_to_ack_ms?.p50;
    const gapU = dev.pnl_gap_u;

    const legsCfg = st.legs || [];
    const legSummaryTxt = legsCfg.length > 1
      ? legsCfg.map(x => `${x.name} ${fmtBudget(x.budget_usd)}`).join(' + ')
      : `${st.strategy || '—'} · 单笔 ${fmtBudget(cfg.budget_usd ?? 20)}`;
    const { paperRaw: ovPaper, a3Raw: ovA3, a2Raw: ovA2, v0Raw: ovV0, liveOnPaper: ovLive } = buildTrackSeries(feed);
    const valOrNull = arr => arr.length ? arr.at(-1).nav.toFixed(4) : null;
    const mainLegChips = TRACKV.layout === 'single'
      ? chipHtml('pf-mc-a3', 'a3', '#f59e0b', 'A3 · M4a', valOrNull(ovA3), TRACKV.a3) +
        chipHtml('pf-mc-a2', 'a2', '#8b5cf6', 'A2 · M1', valOrNull(ovA2), TRACKV.a2) +
        chipHtml('pf-mc-v0', 'v0', '#2a78d6', 'V0 · 30U', valOrNull(ovV0), TRACKV.v0)
      : '';
    const legChipsHtml =
      chipHtml('pf-lc-a3', 'a3', '#f59e0b', 'A3 · M4a', valOrNull(ovA3), TRACKV.a3) +
      chipHtml('pf-lc-a2', 'a2', '#8b5cf6', 'A2 · M1', valOrNull(ovA2), TRACKV.a2) +
      chipHtml('pf-lc-v0', 'v0', '#2a78d6', 'V0 · 30U', valOrNull(ovV0), TRACKV.v0);
    const leg3ChipsHtml =
      chipHtml('pf-l3c-a3', 'a3', '#f59e0b', 'A3 · M4a', valOrNull(ovA3), TRACKV.a3) +
      chipHtml('pf-l3c-a2', 'a2', '#8b5cf6', 'A2 · M1', valOrNull(ovA2), TRACKV.a2) +
      chipHtml('pf-l3c-v0', 'v0', '#2a78d6', 'V0 · 30U', valOrNull(ovV0), TRACKV.v0);
    const tickBars = st.tick_bars || 0;
    const tickAge = st.last_tick_age_ms;

    const lights = [
      ['首尔执行器', hbAge == null ? 'n' : hbAge <= 120 ? 'g' : hbAge <= 300 ? 'y' : 'r',
        hbAge == null ? '未知' : hbAge <= 120 ? '运行中' : `滞后 ${fmtAge(hbAge)}`,
        `服务器：${feed.server || 'Seoul'} · 最近心跳 ${bjTime(st.t)}（北京）· 运行 ${Math.round((st.uptime_s || 0) / 60)} 分钟`],
      ['实盘开关', isLive ? 'g' : 'y', isLive ? (legsCfg.length === 3 ? 'LIVE 三腿' : (legsCfg.length === 2 ? 'LIVE 双腿' : (legsCfg.length > 1 ? `LIVE ${legsCfg.length}腿` : 'LIVE 实盘'))) : 'SHADOW 影子',
        `${legSummaryTxt} · exec=${st.exec_mode || '—'} · live_approved=${st.live_approved ? '是' : '否'}`],
      lightBook(15, m15, q15),
      lightBook(5, m5, q5),
      ['币安现货流', spotAge == null ? 'r' : spotAge <= 90000 ? 'g' : 'y',
        spotAge == null ? '无数据' : `${st.spot_bars || 0} 根 1m`,
        `最近 1m 收盘到达 ${spotAge != null ? (spotAge / 1000).toFixed(1) + 's 前' : '—'}`],
      ...(st.need_tick_stream ? [['逐笔特征流', (tickBars >= 1440 && tickAge != null && tickAge <= 15000) ? 'g' : 'y',
        `${tickBars} 根 1m`,
        `btcusdt@aggTrade 实时 5s/15s 聚合 · 最近成交 ${tickAge != null ? tickAge + 'ms 前' : '—'}`]] : []),
      ['日止损护栏', rk.halted ? 'r' : Math.abs(Math.min(0, dayPnl)) > dailyStop * 0.7 ? 'y' : 'g',
        rk.halted ? '已锁定' : `${fmtU(dayPnl)} / -${dailyStop}U`,
        `当日开盘权益 ${rk.day_open_equity != null ? (+rk.day_open_equity).toFixed(2) + 'U' : '—'} · 当前 ${rk.last_equity != null ? (+rk.last_equity).toFixed(2) + 'U' : '—'}`],
      ['自动赎回', errCount > 0 ? 'y' : 'g', `${redeems.length} 次记录`,
        `可用 BNB=${(+st.free_bnb || 0).toFixed(4)}（0 gas）· 在途持仓 ${pf.activePositionsCount ?? 0} 个`],
    ];

    const latestT = lastDec.t;
    const latestPair = latestT ? decs.filter(d => d.t === latestT && d.start === lastDec.start && d.m === lastDec.m) : [];
    const v0Dec = latestPair.find(d => (d.leg || '').includes('V0') || (d.strategy || '') === 'M4a_Shrink_BBO_2c_Hold') || lastDec;
    const a3Dec = latestPair.find(d => (d.leg || '').includes('A3') || (d.strategy || '').includes('A3_M4a'));
    const a2Dec = latestPair.find(d => (d.leg || '').includes('A2') || (d.strategy || '').includes('A2_M1'));

    const sVal = lastDec.S ?? lastDec.spot_s;
    const k15 = m15.k;
    const k5 = m5.k;
    const d15bp = (lastDec.start === m15.start && sVal && k15) ? ((sVal - k15) / k15 * 10000) : null;
    const d5bp = (Math.floor(Date.parse(lastDec.t) / 300000) * 300 === m5.start && sVal && k5) ? ((sVal - k5) / k5 * 10000) : null;

    const evs = [
      ...fills.map(f => ({
        t: f.t_utc,
        kind: f.outcome === 'WIN' ? '结算 WIN' : f.outcome === 'LOSS' ? '结算 LOSS' : (f.outcome || f.status || '成交'),
        badge: f.outcome === 'LOSS' ? 'r' : (f.outcome === 'WIN' ? 'g' : ''),
        msg: f.status !== "FILLED" ? `[${legShort(f.leg)}] ${f.side} · ${esc(f.status)}` : `[单笔 · ${legShort(f.leg)}] ${f.side} ${fmtNum(f.real_usdt, 2)}U @ ${fmtNum(f.real_px, 3)}（净 ${fmtNum(f.real_net_cost, 4)} · vs sim50 ${fmtC(f.diff_net_vs_sim50_dec_c, 2)}）· ${f.trade_pnl_u != null ? fmtU(f.trade_pnl_u, 2) : esc(f.status || '待结算')} · ${f.signal_to_ack_ms != null ? Math.round(f.signal_to_ack_ms) + 'ms' : '—'}`,
      })),
      ...redeems.map(r => ({
        t: r.t,
        kind: '自动赎回',
        badge: 'g',
        msg: `赎回 ${(r.tokenIds || []).length} 个到期 token · RTT ${r.rtt_ms != null ? Math.round(r.rtt_ms) + 'ms' : '—'}`,
      })),
    ].sort((a, b) => Date.parse(b.t || '') - Date.parse(a.t || '')).slice(0, 20);

    el.innerHTML = `
      ${errMsg ? `<div class="note" style="color:var(--dd)">${esc(errMsg)}</div>` : ''}
      <div class="card">
        <div class="row"><h2 style="margin:0">系统状态（首尔预测市场节点）</h2><span class="sub">心跳 ${bjTime(st.t)}（北京）</span></div>
        <div class="lights" id="pf-lights">${lights.map(([k, c, v], i) => `<button type="button" class="light${activeDetail === i ? ' on' : ''}" data-i="${i}"><span class="dot ${c}"></span><div><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div></button>`).join('')}</div>
        <div class="note" id="pf-book-info"></div>
        <div class="note" id="pf-light-detail">${esc(activeDetail != null && lights[activeDetail] ? lights[activeDetail][3] : '点任意一项查看详情。')}</div>
      </div>

      <div class="card">
        <div class="tiles" style="margin:0">
          <div class="tile"><div class="k">钱包余额 / 总权益</div><div class="v">${equity.toFixed(2)}U</div><div class="n">可用 ${freeUsdt.toFixed(2)}U · 在途 ${posVal.toFixed(2)}U</div></div>
          <div class="tile"><div class="k">实盘单位净值（第一单起）</div><div class="v">${nav.toFixed(4)}</div><div class="n">${fmtU(pnlSince)}（${fmtPct((nav - 1) * 100, 2)} · 本金 ${cap0.toFixed(0)}U）</div></div>
          <div class="tile"><div class="k">已结算胜率</div><div class="v">${cs.n_settled ? `${cs.win_rate_pct}%` : '—'}</div><div class="n">${esc(winTxt)} · ${cs.n_rounds ?? 0} 场</div></div>
          <div class="tile"><div class="k">总回测偏差（实盘 − 纸面）</div><div class="v">${gapU != null ? fmtU(gapU, 3) : '—'}</div><div class="n">净成本均差 ${dev.mean_diff_net_c != null ? fmtC(dev.mean_diff_net_c, 2) : '—'} · 拒单 ${dev.n_quote_rejected ?? 0}</div></div>
          <div class="tile"><div class="k">汇总 ms 延迟（E2E / 下单）</div><div class="v">${e2eP50 != null ? Math.round(e2eP50) + 'ms' : (ackP50 != null ? Math.round(ackP50) + 'ms' : '—')}</div><div class="n">信号→确认 p50 ${ackP50 != null ? Math.round(ackP50) + 'ms' : '—'}（基准 1000ms）</div></div>
          <div class="tile"><div class="k">今日盈亏</div><div class="v">${fmtU(dayPnl)}</div><div class="n">日止损 −${dailyStop}U</div></div>
        </div>
      </div>

      <div class="card">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <h2 style="margin:0">跟踪以来（真实 L2 纸面 + 实盘）</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-left:auto">
            <div class="seg" id="pf-tlayout">
              <button type="button" data-l="split" class="${TRACKV.layout === 'split' ? 'on' : ''}">主图+分腿</button>
              <button type="button" data-l="legs3" class="${TRACKV.layout === 'legs3' ? 'on' : ''}">每腿单图</button>
              <button type="button" data-l="single" class="${TRACKV.layout === 'single' ? 'on' : ''}">合并同图</button>
            </div>
            <div class="seg" id="pf-trange">
              <button type="button" data-t="1d" class="${TRACKV.range === '1d' ? 'on' : ''}">1 天</button>
              <button type="button" data-t="1w" class="${TRACKV.range === '1w' ? 'on' : ''}">1 周</button>
              <button type="button" data-t="all" class="${TRACKV.range === 'all' ? 'on' : ''}">纸面以来</button>
            </div>
          </div>
        </div>
        <div class="row" style="margin-bottom:6px;gap:8px;align-items:center">
          <div class="s-chips" id="pf-main-chips">
            ${chipHtml('pf-mc-tri', 'tri', 'var(--paper)', feed.model_ref?.paper_label || '三腿合计纸面', valOrNull(ovPaper), TRACKV.tri)}
            ${mainLegChips}
            ${chipHtml('pf-mc-live', 'live', 'var(--long)', '实盘（15m 结算）', valOrNull(ovLive), TRACKV.live)}
          </div>
          ${getEventMarkers(feed).length ? `<button type="button" id="pf-tev-toggle" class="lnk" style="margin-left:auto;white-space:nowrap">展开节点（${getEventMarkers(feed).length}）▾</button>` : ''}
        </div>
        ${renderMarkerTable(getEventMarkers(feed), 'pf-tev')}
        <div class="sub" id="pf-track-meta" style="margin-bottom:6px"></div>
        <div class="chart"><canvas id="pf-track-plot"></canvas></div>
        <div id="pf-track-legs-wrap" class="pf-subbox" ${TRACKV.layout === 'split' ? '' : 'hidden'}>
          <div class="row" style="margin-bottom:8px;gap:8px;align-items:center">
            <div><span style="font-size:13.5px;font-weight:600">分腿纸面净值</span><span class="sub" style="margin-left:8px">独立纵轴 · 点右侧标签可隐藏并自动记住</span></div>
            <div class="s-chips" id="pf-legs-chips">${legChipsHtml}</div>
          </div>
          <div class="chart small" style="height:205px"><canvas id="pf-track-legs-plot"></canvas></div>
          <div id="pf-track-legs-empty" class="note" hidden>已隐藏全部分腿，点击上方 A3 / A2 / V0 标签可恢复显示。</div>
        </div>
        <div id="pf-track-legs3-wrap" class="pf-subbox" ${TRACKV.layout === 'legs3' ? '' : 'hidden'}>
          <div class="row" style="margin-bottom:8px;gap:8px;align-items:center">
            <div><span style="font-size:13.5px;font-weight:600">分腿纸面净值</span><span class="sub" style="margin-left:8px">每腿独立单图 · 点右侧标签可隐藏并自动记住</span></div>
            <div class="s-chips" id="pf-legs3-chips">${leg3ChipsHtml}</div>
          </div>
          <div class="pf-legs3">
            <div class="pf-legcard"><div class="row" style="margin:0 0 6px"><span style="font-size:13px;font-weight:600;color:#f59e0b">A3 · M4a 纸面</span><span class="sub">${valOrNull(ovA3) ?? '—'}</span></div><div class="chart small" style="height:165px"><canvas id="pf-track-a3"></canvas></div></div>
            <div class="pf-legcard"><div class="row" style="margin:0 0 6px"><span style="font-size:13px;font-weight:600;color:#8b5cf6">A2 · M1 纸面</span><span class="sub">${valOrNull(ovA2) ?? '—'}</span></div><div class="chart small" style="height:165px"><canvas id="pf-track-a2"></canvas></div></div>
            <div class="pf-legcard"><div class="row" style="margin:0 0 6px"><span style="font-size:13px;font-weight:600;color:#2a78d6">V0 · 30U 估算</span><span class="sub">${valOrNull(ovV0) ?? '—'}</span></div><div class="chart small" style="height:165px"><canvas id="pf-track-v0"></canvas></div></div>
          </div>
          <div id="pf-track-legs3-empty" class="note" hidden>已隐藏全部分腿，点击上方 A3 / A2 / V0 标签可恢复显示。</div>
        </div>
        <div class="sub" style="margin:10px 0 4px">纸面回撤</div>
        <div class="chart small"><canvas id="pf-track-dd"></canvas></div>
        <div class="sub" style="margin:10px 0 4px">拖动选择区间：拖窗口中间平移，拖两边改起点 / 终点，空白处按住拖一段重新框选</div>
        <div style="position:relative;height:52px;touch-action:none"><canvas id="pf-trackstrip"></canvas></div>
      </div>

      <div class="card">
        <div class="row"><h2 style="margin:0">15m / 5m 场次快照</h2><span id="pf-phase" class="badge"></span></div>
        <div class="bar" style="margin:8px 0 14px"><i id="pf-phase-bar"></i></div>
        <div class="kv">
          <div><span>上次决策 BTC (S)</span><b>${sVal ? (+sVal).toFixed(2) : '—'}</b></div>
          <div><span>15m 起价 (K15)</span><b id="pf-strike15">${k15 ? (+k15).toFixed(2) : '—'} ${d15bp != null ? `(${d15bp >= 0 ? '+' : ''}${d15bp.toFixed(1)}bp)` : ''}</b></div>
          <div><span>5m 起价 (K5)</span><b id="pf-strike5">${k5 ? (+k5).toFixed(2) : '—'} ${d5bp != null ? `(${d5bp >= 0 ? '+' : ''}${d5bp.toFixed(1)}bp)` : ''}</b></div>
          <div><span>15m 盘口 (Up)</span><b id="pf-quote15">${esc(q15.text)}</b></div>
          <div><span>5m 盘口 (Up)</span><b id="pf-quote5">${esc(q5.text)}</b></div>
          <div><span>最新决策时间</span><b>${lastDec.t ? bjTime(lastDec.t) : '—'} (m=${lastDec.m ?? '—'} · lag ${lastDec.lag_ms ?? '—'}ms)</b></div>
          ${a3Dec ? `<div><span>A3_M4a_Hold（M1/M4a）</span><b>${a3Dec.m1_up != null ? (+a3Dec.m1_up).toFixed(3) : '—'} / ${a3Dec.m4a_up != null ? (+a3Dec.m4a_up).toFixed(3) : '—'} · edge ${a3Dec.edge != null ? fmtC(a3Dec.edge * 100, 2) : '—'}${a3Dec.triggered ? ' (触发)' : ''}</b></div>` : ''}
          ${a2Dec ? `<div><span>A2_M1_Hold（M1/base/传导）</span><b>${a2Dec.m1_up != null ? (+a2Dec.m1_up).toFixed(3) : '—'} / ${a2Dec.base_h != null ? (+a2Dec.base_h).toFixed(3) : '—'} · ${a2Dec.req_trans_ok === true ? '传导✓' : a2Dec.req_trans_ok === false ? '传导✗' : esc(reasonLabels[a2Dec.skip] || '—')} · edge ${a2Dec.edge != null ? fmtC(a2Dec.edge * 100, 2) : '—'}${a2Dec.triggered ? ' (触发)' : ''}</b></div>` : ''}
          <div><span>${a2Dec || a3Dec ? 'V0_M4a_Hold（M1/M4a）' : '最新决策'}</span><b>${v0Dec.m1_up == null && v0Dec.skip ? esc(skipLabel(v0Dec) || reasonLabels[v0Dec.skip] || v0Dec.skip) : `${v0Dec.m1_up != null ? (+v0Dec.m1_up).toFixed(3) : '—'} / ${v0Dec.m4a_up != null ? (+v0Dec.m4a_up).toFixed(3) : '—'} · edge ${v0Dec.edge != null ? fmtC(v0Dec.edge * 100, 2) : '—'}${v0Dec.triggered ? ' (触发)' : ''}`}</b></div>
        </div>
      </div>

      <div class="card">
        <h2>最近实盘事件（成交结算与自动赎回）</h2>
        <div class="scroll"><table>
          <tr><th>时间（北京）</th><th>类型</th><th>详情</th></tr>
          ${evs.length ? evs.map(e => `<tr><td>${bjTime(e.t)}</td><td><span class="badge ${e.badge}">${esc(e.kind)}</span></td><td style="text-align:left;white-space:normal">${esc(e.msg)}</td></tr>`).join('') : '<tr><td colspan="3" style="text-align:center;color:var(--muted)">暂无实盘成交或赎回事件</td></tr>'}
        </table></div>
      </div>
    `;

    // Expire old market snapshots between feed polls, including after a tab resumes.
    let lastPhase;
    function updateBooks() {
      const t = Date.now() / 1000;
      const seconds = Math.floor(t % 900);
      const minute = Math.floor(seconds / 60);
      const phase = el.querySelector('#pf-phase');
      phase.textContent = seconds < 180 ? '等待第 3 分钟' : seconds > 600 ? '本场决策已结束' : '决策窗口 · 第 ' + minute + ' 分钟';
      phase.className = 'badge' + (seconds >= 180 && seconds <= 600 ? ' g' : '');
      el.querySelector('#pf-phase-bar').style.width = (seconds / 9).toFixed(1) + '%';
      const age = ageS(snapshot);
      const phaseKey = [minute, seconds > 600, age == null || age > 120, age > 300, t - Date.parse(snapshot)/1000 > 120, t - Date.parse(snapshot)/1000 < -30].join('/');
      if (phaseKey === lastPhase && !(age > 120)) return;
      lastPhase = phaseKey;
      for (const [i, n, m] of [[2, 15, m15], [3, 5, m5]]) {
        const q = bookView(m, n, snapshot, t);
        lights[i] = lightBook(n, m, q);
        const btn = el.querySelector('#pf-lights [data-i="' + i + '"]');
        btn.querySelector('.dot').className = 'dot ' + q.color;
        btn.querySelector('.v').textContent = q.text;
        el.querySelector('#pf-quote' + n).textContent = q.text;
        const strike = el.querySelector('#pf-strike' + n);
        strike.hidden = !(m.start <= t && t < m.start + n * 60);
        if (activeDetail === i) el.querySelector('#pf-light-detail').textContent = lights[i][3];
        if (n === 15) {
          el.querySelector('#pf-book-info').textContent = '15m · ' + q.note + '。' + history + '。';
        }
      }
      const hb = el.querySelector('#pf-lights [data-i="0"]');
      if (age != null && age > 120) {
        hb.querySelector('.dot').className = 'dot ' + (age > 300 ? 'r' : 'y');
        hb.querySelector('.v').textContent = '滞后 ' + fmtAge(age);
      }
    }
    updateBooks();
    bookTimer = setInterval(() => {
      if (document.visibilityState === 'visible') updateBooks();
    }, 1000);
    el.querySelectorAll('#pf-lights button').forEach(btn => {
      btn.onclick = () => {
        activeDetail = +btn.dataset.i;
        el.querySelectorAll('#pf-lights button').forEach(x => x.classList.toggle('on', x === btn));
        const d = el.querySelector('#pf-light-detail');
        if (d) d.textContent = lights[activeDetail]?.[3] || '';
      };
    });
    el.querySelectorAll('#pf-tlayout button').forEach(b => {
      b.onclick = () => {
        TRACKV.layout = b.dataset.l;
        saveTrackOpts();
        destroyCharts();
        renderOverview(el, feed, errMsg);
      };
    });
    el.querySelectorAll('#pf-trange button').forEach(b => {
      b.onclick = () => {
        TRACKV.range = b.dataset.t; TRACKV.from = TRACKV.to = null;
        saveTrackOpts();
        el.querySelectorAll('#pf-trange button').forEach(x => x.classList.toggle('on', x === b));
        drawOverviewTrack(feed);
      };
    });
    const chipCanvasMap = {
      tri: ['pf-track-plot'],
      a3: ['pf-track-plot', 'pf-track-legs-plot', 'pf-track-a3'],
      a2: ['pf-track-plot', 'pf-track-legs-plot', 'pf-track-a2'],
      v0: ['pf-track-plot', 'pf-track-legs-plot', 'pf-track-v0'],
      live: ['pf-track-plot'],
    };
    el.querySelectorAll('#pf-main-chips .s-chip, #pf-legs-chips .s-chip, #pf-legs3-chips .s-chip').forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.chip;
        if (!(key in TRACKV)) return;
        const nextVis = !TRACKV[key];
        TRACKV[key] = nextVis;
        saveTrackOpts();
        for (const cid of chipCanvasMap[key] || []) setSeriesHidden(`${cid}::${key}`, !nextVis);
        drawOverviewTrack(feed);
      };
    });
    bindMarkerToggle(el, getEventMarkers(feed), 'pf-tev');
    drawOverviewTrack(feed);
  }

  function drawLiveChartsOnly(feed) {
    const pts = parseLivePts(feed);
    if (!pts.length) return;
    const cap0 = +(feed.initial_capital_usd || 300);
    const markers = getEventMarkers(feed);
    const first = pts[0].t;
    const lastData = pts[pts.length - 1].t;
    const lastMarker = markers.length ? Math.max(...markers.map(m => m.t)) : lastData;
    const last = Math.max(lastData, lastMarker);
    const now = Date.now();
    const preset = LIVEV.range && { '1d': now - 864e5, '1w': now - 7 * 864e5, '1m': now - 30 * 864e5, all: first }[LIVEV.range];
    const wa = Math.max(first, LIVEV.range ? preset : (LIVEV.from ?? first));
    const wb = Math.min(last, LIVEV.range ? last : (LIVEV.to ?? last));
    const padRight = (wb >= lastMarker && lastMarker > lastData) ? 3 * 60000 : 0;
    const xMin = wa, xMax = Math.max(wa + 60000, wb + padRight);

    const lf = document.getElementById('pf-lfrom'), lt = document.getElementById('pf-lto');
    if (lf && document.activeElement !== lf) lf.value = toLocalBJ(xMin);
    if (lt && document.activeElement !== lt) lt.value = toLocalBJ(xMax);

    const flowMap = getFlowMap(feed);
    const markerTimes = markers.map(m => m.t).filter(t => t >= xMin && t <= xMax);
    const Pwin = pts.filter(p => p.t >= xMin && p.t <= xMax);
    const showP = sampleBuckets(Pwin.length ? Pwin : [pts[pts.length - 1]], LIVEV.step, flowMap);

    const pnlBox = document.getElementById('pf-livepnl-box');
    const ddBox = document.getElementById('pf-livedd-box');
    if (pnlBox) pnlBox.style.display = LIVEV.pnl ? '' : 'none';
    if (ddBox) ddBox.style.display = LIVEV.dd ? '' : 'none';

    charts.liveNav && charts.liveNav.destroy();
    charts.livePnl && charts.livePnl.destroy();
    charts.liveDd && charts.liveDd.destroy();

    const longCol = cssVar('--long') || '#1baf7a';
    const ddCol = cssVar('--dd') || '#e34948';
    charts.liveNav = makeTimeChart(document.getElementById('pf-livenav'), [{
      label: '单位净值',
      data: showP.map(p => ({ x: p.t, y: p.nav })),
      borderColor: longCol,
      borderWidth: 2,
      pointRadius: 0,
      pointHoverRadius: 4,
    }], xMin, xMax, {
      iterAt: markerTimes,
      tooltipFmt: c => {
        const p = showP[c.dataIndex];
        if (!p) return '';
        if (p.outcome === 'FLOW') {
          return `资金划转 · 净值 ${p.nav.toFixed(5)} · 权益 ${p.eq.toFixed(2)}U`;
        }
        return p.idx === 0
          ? `起点 · 净值 1.0000（权益 ${p.eq.toFixed(2)}U）`
          : `净值 ${p.nav.toFixed(5)}（${fmtPct((p.nav - 1) * 100, 2)}）· 权益 ${p.eq.toFixed(2)}U · 本场 ${fmtU(p.tpnl, 2)} (${p.roundN || 1}单)`;
      },
      afterLabel: c => nearestMarkerText(showP[c.dataIndex]?.t, markers, showP),
    });
    if (LIVEV.pnl) {
      charts.livePnl = makeTimeChart(document.getElementById('pf-livepnl'), [{
        label: '累计盈亏',
        data: showP.map(p => ({ x: p.t, y: p.pnl })),
        borderColor: longCol,
        backgroundColor: longCol + '22',
        fill: 'origin',
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 4,
      }], xMin, xMax, {
        iterAt: markerTimes,
        yTicks: 5,
        yTick: v => (+v).toFixed(1) + 'U',
        tooltipFmt: c => `累计盈亏 ${fmtU(c.parsed.y, 3)}${showP[c.dataIndex]?.mstart ? " · 全场 " + fmtU(showP[c.dataIndex].tpnl) : ""}`,
      });
    }
    if (LIVEV.dd) {
      charts.liveDd = makeTimeChart(document.getElementById('pf-livedd'), [{
        label: '回撤',
        data: showP.map(p => ({ x: p.t, y: p.ddPct })),
        borderColor: ddCol,
        backgroundColor: ddCol + '22',
        fill: 'origin',
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 4,
      }], xMin, xMax, {
        iterAt: markerTimes,
        yMax: 0,
        yTicks: 4,
        yTick: v => (+v).toFixed(2) + '%',
        tooltipFmt: c => {
          const p = showP[c.dataIndex];
          return `回撤 ${(+c.parsed.y).toFixed(3)}%（${fmtU(p?.ddU ?? 0, 2)} · 固定${cap0.toFixed(0)}U口径 ${(p?.ddFixedPct ?? 0).toFixed(2)}%）`;
        },
      });
    }
    const stripPts = pts.map(p => [p.t, p.nav]);
    if (last > lastData) stripPts.push([last, pts[pts.length - 1].nav]);
    pfNavStrip('pf-livestrip', stripPts, wa, wb, (a2, b2) => {
      LIVEV.range = null;
      LIVEV.from = a2;
      LIVEV.to = b2 >= last - 6e4 ? null : b2;
      document.querySelectorAll('#pf-lrange button').forEach(x => x.classList.remove('on'));
      drawLiveChartsOnly(feed);
    });
  }

  const fillPrefs = { IOC:true, TWAP:true, 其他:true, 逐笔:false };
  try {
    const saved = JSON.parse(localStorage.getItem('pf_fill_view_v1'));
    for (const k of Object.keys(fillPrefs)) if (typeof saved?.[k] === 'boolean') fillPrefs[k] = saved[k];
  } catch {}

  function executionRows(feed) {
    const slices = new Map((feed.orders || []).filter(o => o.order_id).map(o => [String(o.order_id), o.exec_slice]));
    return (feed.fills || []).map(f => {
      const slice = String(f.exec_slice || slices.get(String(f.order_id)) || '').toLowerCase();
      const method = slice === 'ioc' ? 'IOC' : slice.startsWith('twap') ? 'TWAP' : '其他';
      return {...f, method};
    });
  }

  function executionSummary(rows) {
    const groups = new Map();
    for (const f of rows) {
      const key = JSON.stringify([f.market_start, f.m, f.leg, f.side, f.method]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(f);
    }
    return [...groups.values()].map(group => {
      const hits = group.filter(f => f.status === 'FILLED');
      const sum = key => hits.reduce((v,f) => v + Number(f[key]), 0);
      const cash = sum('real_usdt'), shares = sum('real_shares');
      const settled = hits.length && hits.every(f => f.trade_pnl_u != null);
      return {f:group[0], sent:group.length, hit:hits.length, cash, shares,
        failed:group.filter(f => ['FAILED','CANCELLED','EXPIRED'].includes(f.status)).length,
        net:shares > 0 ? cash / shares : null,
        pnl:settled ? sum('trade_pnl_u') : null,
        gap:settled && hits.every(f => f.pnl_gap_u != null) ? sum('pnl_gap_u') : null};
    });
  }

  function executionTable(feed, settleBadge) {
    const rows = executionRows(feed).filter(f => fillPrefs[f.method]);
    if (!rows.length) return '<div class="note">当前筛选下没有订单</div>';
    if (!fillPrefs.逐笔) return `<table>
      <tr><th>末笔（北京）</th><th>腿</th><th>方式</th><th>方向</th><th>分组净利</th><th>成交 / 发单</th><th>失败或撤销</th><th>成交额 U</th><th>净份额</th><th>净均价</th><th>回测差</th><th>场次:m</th></tr>
      ${executionSummary(rows).map(({f,sent,hit,cash,shares,failed,net,pnl,gap}) => `<tr>
        <td>${bjTime(f.t_utc)}</td><td>${esc(legShort(f.leg))}</td><td><b>${f.method}</b></td><td>${esc(f.side)}</td>
        <td>${pnl != null ? settleBadge({...f,outcome:pnl >= 0 ? 'WIN':'LOSS',trade_pnl_u:pnl}) : hit ? '待结算' : failed === sent ? '未成交' : '待确认'}</td>
        <td>${hit} / ${sent}</td><td>${failed}</td><td>${fmtNum(cash)}</td><td>${fmtNum(shares)}</td>
        <td>${fmtNum(net,4)}</td><td>${fmtU(gap,3)}</td><td>${f.market_start}:${f.m}</td></tr>`).join('')}
    </table>`;
    return `<table>
          <tr><th>时间（北京）</th><th>腿</th><th>方式</th><th>成交额 U</th><th>场次:m</th><th>方向</th><th>结算 / 盈亏</th><th>单笔回测差</th><th>ask1</th><th>sim50 价/净</th><th>Quote 净</th><th>真实价/净</th><th>偏差 ¢ (bps)</th><th>漂移</th><th>耗时</th></tr>
          ${rows.length ? rows.map(f => `<tr>
            <td>${bjTime(f.t_utc)}</td>
            <td><span class="badge">${esc(legShort(f.leg))}</span></td><td>${f.method}</td><td>${f.status === "FILLED" ? fmtNum(f.real_usdt) : "—"}</td>
            <td>${f.market_start}:${f.m}</td>
            <td>${esc(f.side)}</td>
            <td>${settleBadge(f)}</td>
            <td>${f.pnl_gap_u != null ? fmtU(f.pnl_gap_u, 3) : '—'}</td>
            <td>${fmtNum(f.ask1_dec, 2)}</td>
            <td>${fmtNum(f.sim50_dec_px, 3)} / ${fmtNum(f.sim50_dec_net, 4)}</td>
            <td>${fmtNum(f.quote_net_cost, 4)}</td>
            <td>${f.status === "FILLED" ? fmtNum(f.real_px, 3) + " / " + fmtNum(f.real_net_cost, 4) : "—"}</td>
            <td>${fmtC(f.diff_net_vs_sim50_dec_c, 2)} ${f.diff_net_vs_sim50_dec_bps != null ? `(${f.diff_net_vs_sim50_dec_bps >= 0 ? '+' : ''}${Math.round(f.diff_net_vs_sim50_dec_bps)})` : ''}</td>
            <td>${fmtC(f.book_drift_exec_c, 2)}</td>
            <td>${f.signal_to_ack_ms != null ? Math.round(f.signal_to_ack_ms) + 'ms' : '—'}</td>
          </tr>`).join('') : '<tr><td colspan="13" style="text-align:center;color:var(--muted)">暂无成交归因记录</td></tr>'}
        </table>`;
  }

  function renderLive(el, feed) {
    const recent = parseLivePts(feed).filter(p => p.mstart && p.outcome !== 'FLOW').slice(-2).reverse();
    const cap0 = +(feed.initial_capital_usd || 300);
    const cs = feed.curve_stats || {};
    const w = feed.live_wallet || {};
    const dev = feed.backtest_deviation || {};
    const lat = feed.latency_summary || feed.status?.latency || {};
    const fills = feed.fills || [];
    const st = feed.status || {};
    const pf = st.portfolio || {};
    const settleBadge = f => {
      if (f.outcome === 'WIN') return `<span class="badge g">WIN ${fmtU(f.trade_pnl_u, 2)}</span>`;
      if (f.outcome === 'LOSS') return `<span class="badge r">LOSS ${fmtU(f.trade_pnl_u, 2)}</span>`;
      if (f.outcome === 'OPEN') return '<span class="badge y">待结算</span>';
      return `<span class="badge">${esc(f.outcome || f.status || '—')}</span>`;
    };
    const wBal = +(w.wallet_balance ?? st.free_usdt ?? 0);
    const wPos = +(w.position_value ?? pf.totalCurrentValue ?? 0);
    const wEq = +(w.equity ?? (wBal + wPos));
    const wUnreal = +(w.unrealized_pnl ?? pf.totalUnrealizedPnl ?? 0);
    const wReal = +(w.realized_pnl ?? pf.totalRealizedPnl ?? 0);
    const wCost = +(w.cost_basis ?? pf.totalCostBasis ?? 0);
    const wToday = +(w.pnl_today ?? st.risk?.daily_pnl ?? 0);
    const wSince = +(w.pnl_since_live ?? (wEq - cap0));
    const wObs = w.observed_at_utc || feed.generated_at_utc;
    const wAgeMin = Math.round((ageS(wObs) || 0) / 60);
    const positions = w.positions || [];

    const lSpot = lat.spot_close_to_recv_ms;
    const lBook = lat.pf_book_src_to_recv_ms;
    const lModel = lat.model_compute_ms;
    const lQuote = lat.quote_rtt_ms;
    const lOrder = lat.order_rtt_ms;
    const lAck = lat.signal_to_ack_ms;
    const lE2E = lat.total_e2e_from_close_ms || lat.total_e2e_est_ms;

    el.innerHTML = `
      <div class="card">
        <div class="row">
          <h2 style="margin:0">实盘净值与盈亏</h2>
          <div class="seg" id="pf-lrange">
            <button type="button" data-l="1d" class="${LIVEV.range === '1d' ? 'on' : ''}">1 天</button>
            <button type="button" data-l="1w" class="${LIVEV.range === '1w' ? 'on' : ''}">1 周</button>
            <button type="button" data-l="1m" class="${LIVEV.range === '1m' ? 'on' : ''}">1 个月</button>
            <button type="button" data-l="all" class="${LIVEV.range === 'all' ? 'on' : ''}">上线以来</button>
          </div>
        </div>
        <div class="row tctl">
          <div class="seg" id="pf-lstep" aria-label="采样间隔">
            <button type="button" data-s="0" class="${LIVEV.step === 0 ? 'on' : ''}">原始</button>
            <button type="button" data-s="3600" class="${LIVEV.step === 3600 ? 'on' : ''}">1 小时</button>
            <button type="button" data-s="14400" class="${LIVEV.step === 14400 ? 'on' : ''}">4 小时</button>
            <button type="button" data-s="86400" class="${LIVEV.step === 86400 ? 'on' : ''}">1 天</button>
          </div>
          <div class="tdates">
            <label>起 <input type="datetime-local" id="pf-lfrom" step="60"></label>
            <label>止 <input type="datetime-local" id="pf-lto" step="60"></label>
            <span class="sub">北京时间</span>
            <button id="pf-lreset" class="lnk" type="button">重置</button>
          </div>
        </div>
        <div class="tdates" style="margin:-2px 0 8px">
          <label style="cursor:pointer"><input type="checkbox" id="pf-lshow-pnl" ${LIVEV.pnl ? 'checked' : ''}> U 盈亏</label>
          <label style="cursor:pointer"><input type="checkbox" id="pf-lshow-dd" ${LIVEV.dd ? 'checked' : ''}> 回撤</label>
        </div>
        <div class="sub">上线 ${bjFull(cs.first_fill_utc || feed.go_live_utc)} · 已结算 ${cs.n_rounds ?? 0} 场（${cs.n_settled ?? 0} 单，${cs.n_wins ?? 0}胜${cs.n_losses ?? 0}负${cs.win_rate_pct != null ? ' · 胜率 ' + cs.win_rate_pct + '%' : ''}）· 单位净值 ${fmtNum(cs.nav ?? 1, 4)}（${fmtPct(((cs.nav ?? 1) - 1) * 100, 2)}）· 累计 ${fmtU(cs.pnl_u ?? 0)} · 净值最大回撤 ${fmtPct(cs.mdd_unit_pct ?? 0, 2)} · 权益 ${wEq.toFixed(2)}U</div>
        <div class="row" style="margin:10px 0 4px;gap:8px;align-items:center">
          <div class="sub">单位净值（基金算法：出入金按当时净值申购或赎回份额，净值不受影响）${getEventMarkers(feed).length ? '<span style="margin-left:8px"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--accent);margin-right:4px;vertical-align:1px"></i>底部圆点 = 策略迭代 / 资金划转</span>' : ''}</div>
          ${getEventMarkers(feed).length ? `<button type="button" id="pf-ev-toggle" class="lnk" style="white-space:nowrap">展开节点（${getEventMarkers(feed).length}）▾</button>` : ''}
        </div>
        ${renderMarkerTable(getEventMarkers(feed), 'pf-ev')}
        <div class="chart"><canvas id="pf-livenav"></canvas></div>
        <div id="pf-livepnl-box"><div class="sub" style="margin:10px 0 4px">累计盈亏（U，上线以来）</div>
        <div class="chart small"><canvas id="pf-livepnl"></canvas></div></div>
        <div id="pf-livedd-box"><div class="sub" style="margin:10px 0 4px">回撤（单位净值相对上线以来最高点；提示框内为对应 U）</div>
        <div class="chart small"><canvas id="pf-livedd"></canvas></div></div>
        <div class="sub" style="margin:10px 0 4px">拖动选择区间：拖窗口中间平移，拖两边改起点 / 终点，空白处按住拖一段重新框选</div>
        <div style="position:relative;height:52px;touch-action:none"><canvas id="pf-livestrip"></canvas></div>
        <div class="note">每 15 分钟场次到期结算更新一次（从第一单开始，同一场次内多笔订单合并为该场结算点，避免盘中估值噪点与重复时间戳）。与纸面模型的对比见"概览"的"跟踪以来"图。时间为北京时间。</div>
      </div>

      <div class="card">
        <div class="row"><h2 style="margin:0">实盘账户（币安预测市场 BSC 钱包）</h2><span class="sub">更新于 ${bjFull(wObs)}（${wAgeMin} 分钟前）· 实盘自 ${bjFull(w.live_since_utc || feed.go_live_utc)} 起</span></div>
        <div class="tiles" style="margin:0">
          <div class="tile"><div class="k">钱包余额</div><div class="v">${wBal.toFixed(2)}U</div><div class="n">可用 ${wBal.toFixed(2)}U · BNB ${(+w.free_bnb || 0).toFixed(4)}</div></div>
          <div class="tile"><div class="k">账户权益</div><div class="v">${wEq.toFixed(2)}U</div><div class="n">在途估值 ${wPos.toFixed(2)}U（成本 ${wCost.toFixed(2)}U）</div></div>
          <div class="tile"><div class="k">今日盈亏</div><div class="v">${fmtU(wToday)}</div><div class="n">北京 08:00 起</div></div>
          <div class="tile"><div class="k">上线以来盈亏</div><div class="v">${fmtU(wSince)}</div><div class="n">本金 ${cap0.toFixed(0)}U · 单位净值 ${fmtNum(cs.nav ?? 1, 4)}</div></div>
          <div class="tile"><div class="k">已实现 / 未实现</div><div class="v">${fmtU(wReal, 2)}</div><div class="n">未实现 ${fmtU(wUnreal, 2)} · 挂单 ${w.open_orders_count ?? 0}</div></div>
        </div>
        <h3 style="font-size:14px;margin:18px 0 6px">当前在途持仓（${positions.length}）</h3>
        <div class="scroll"><table>
          <tr><th>开仓时间（北京）</th><th>策略腿</th><th>场次:m</th><th>方向</th><th>投入（U）</th><th>份额</th><th>成交价</th><th>净成本</th></tr>
          ${positions.length ? positions.map(p => `<tr><td>${bjTime(p.t_utc)}</td><td><span class="badge">${esc(legShort(p.leg))}</span></td><td>${p.market_start}:${p.m}</td><td>${esc(p.side)}</td><td>${fmtNum(p.budget_usd, 2)}</td><td>${fmtNum(p.shares, 4)}</td><td>${fmtNum(p.entry_px, 3)}</td><td>${fmtNum(p.net_cost, 4)}</td></tr>`).join('') : '<tr><td colspan="8">当前无持仓</td></tr>'}
        </table></div>
      </div>

      <div class="card">
        <div class="row"><h2 style="margin:0">实盘绩效、汇总 ms 延迟 & 总回测偏差</h2><span class="sub">跨重启持久化汇总（fills + orders + decisions + 实时 WS）</span></div>
        <h3 style="font-size:14px;margin:4px 0 8px">实盘核心绩效（全量已结算，基金净值口径）</h3>
        <div class="tiles" style="margin:0 0 14px">
          <div class="tile"><div class="k">胜率（按单 / 按场）</div><div class="v">${cs.win_rate_pct != null ? cs.win_rate_pct + '%' : '—'}</div><div class="n">${cs.n_wins ?? 0}胜${cs.n_losses ?? 0}负 · 场次 ${cs.round_win_rate_pct != null ? cs.round_win_rate_pct + '%' : '—'} (${cs.n_rounds ?? 0}场)</div></div>
          <div class="tile"><div class="k">盈亏比 / 盈利因子 (PF)</div><div class="v">${cs.payoff_ratio != null ? (+cs.payoff_ratio).toFixed(2) + ':1' : '—'}</div><div class="n">PF ${cs.profit_factor != null ? (+cs.profit_factor).toFixed(2) : '—'} · 均盈 ${cs.avg_win_u != null ? fmtU(cs.avg_win_u, 2) : '—'} / 均亏 ${cs.avg_loss_u != null ? '-' + fmtNum(cs.avg_loss_u, 2) + 'U' : '—'}</div></div>
          <div class="tile"><div class="k">实盘年化（单利）</div><div class="v">${cs.ann_ret_pct != null ? fmtPct(cs.ann_ret_pct, 1) : '—'}</div><div class="n">累计 ${fmtPct(((cs.nav ?? 1) - 1) * 100, 2)} · 运行 ${cs.elapsed_days != null ? (+cs.elapsed_days).toFixed(2) + '天' : '—'}${cs.elapsed_days != null && cs.elapsed_days < 14 ? '（短样本）' : ''}${cs.cagr_pct != null ? ' · 复利 ' + fmtPct(cs.cagr_pct, 1) : ''}</div></div>
          <div class="tile"><div class="k">最大回撤（净值 / 金额）</div><div class="v">${fmtPct(cs.mdd_unit_pct ?? 0, 2)}</div><div class="n">金额 ${fmtU(cs.mdd_fixed_u ?? 0, 2)} · 纸面 ${fmtPct(cs.mdd_sim_unit_pct ?? 0, 2)}${cs.calmar != null ? ' · 卡玛 ' + cs.calmar : ''}</div></div>
          <div class="tile"><div class="k">单笔期望 / 实花 ROI</div><div class="v">${cs.expectancy_u != null ? fmtU(cs.expectancy_u, 3) : '—'}</div><div class="n">实花 ROI ${cs.spent_roi_pct != null ? fmtPct(cs.spent_roi_pct, 2) : '—'} · 成交 ${cs.total_spent_u != null ? fmtNum(cs.total_spent_u, 1) + 'U' : '—'}</div></div>
        </div>
        <h3 style="font-size:14px;margin:4px 0 8px">全链路延迟汇总（ms，基准 1000ms）</h3>
        <div class="tiles" style="margin:0 0 14px">
          <div class="tile"><div class="k">全链路 E2E（收盘→ACK）</div><div class="v">${lE2E?.p50 != null ? Math.round(lE2E.p50) + 'ms' : '—'}</div><div class="n">${lE2E ? `n=${lE2E.n} · p90 ${Math.round(lE2E.p90)}ms` : '等待样本'}</div></div>
          <div class="tile"><div class="k">信号→确认（总下单耗时）</div><div class="v">${lAck?.p50 != null ? Math.round(lAck.p50) + 'ms' : '—'}</div><div class="n">${lAck ? `n=${lAck.n} · p90 ${Math.round(lAck.p90)} · max ${Math.round(lAck.max)}` : '—'}</div></div>
          <div class="tile"><div class="k">报价 RTT（get-quote）</div><div class="v">${lQuote?.p50 != null ? Math.round(lQuote.p50) + 'ms' : '—'}</div><div class="n">${lQuote ? `p90 ${Math.round(lQuote.p90)} · max ${Math.round(lQuote.max)}` : '—'}</div></div>
          <div class="tile"><div class="k">下单 RTT（place-order）</div><div class="v">${lOrder?.p50 != null ? Math.round(lOrder.p50) + 'ms' : '—'}</div><div class="n">${lOrder ? `p90 ${Math.round(lOrder.p90)} · max ${Math.round(lOrder.max)}` : '—'}</div></div>
          <div class="tile"><div class="k">现货→首尔 / 盘口→首尔</div><div class="v">${lSpot?.p50 != null ? Math.round(lSpot.p50) + 'ms' : '—'}</div><div class="n">盘口 p50 ${lBook?.p50 != null ? Math.round(lBook.p50) + 'ms' : '—'} · 模型 ${lModel?.p50 != null ? lModel.p50.toFixed(1) + 'ms' : '—'}</div></div>
        </div>
        <h3 style="font-size:14px;margin:10px 0 8px">总回测偏差汇总（实盘 vs 50% L2 模拟）</h3>
        <div class="tiles" style="margin:0">
          <div class="tile"><div class="k">总净利偏差（实盘 − 纸面）</div><div class="v">${dev.pnl_gap_u != null ? fmtU(dev.pnl_gap_u, 3) : '—'}</div><div class="n">实盘 ${fmtU(dev.real_cum_pnl_u, 2)} vs 纸面 ${fmtU(dev.sim50_cum_pnl_u, 2)}</div></div>
          <div class="tile"><div class="k">总净值偏差</div><div class="v">${dev.nav_gap_pct != null ? fmtPct(dev.nav_gap_pct, 3) : '—'}</div><div class="n">实盘 ${fmtNum(dev.real_nav, 4)} vs 纸面 ${fmtNum(dev.sim50_nav, 4)}</div></div>
          <div class="tile"><div class="k">成交均价差 / 净成本差</div><div class="v">${dev.mean_diff_net_c != null ? fmtC(dev.mean_diff_net_c, 2) : '—'}</div><div class="n">d_px ${fmtC(dev.mean_diff_px_c, 2)} · ${dev.mean_diff_net_bps != null ? (dev.mean_diff_net_bps >= 0 ? '+' : '') + dev.mean_diff_net_bps + ' bps' : '—'}</div></div>
          <div class="tile"><div class="k">延迟漂移 / 到达撮合差</div><div class="v">${dev.mean_drift_c != null ? fmtC(dev.mean_drift_c, 2) : '—'}</div><div class="n">arr_err ${fmtC(dev.mean_arr_err_c, 2)} · vs Quote ${fmtC(dev.mean_vs_quote_c, 2)}</div></div>
          <div class="tile"><div class="k">报价护栏拒单追踪</div><div class="v">${dev.n_quote_rejected ?? 0} 次</div><div class="n">避损 ${dev.quote_reject_lost ?? 0} 场 · 错失 ${dev.quote_reject_won ?? 0} 场</div></div>
        </div>
        <div class="note">净成本差/盈亏偏差以负滑点或正净利差代表实盘优于 50% L2 模拟假设。</div>
        ${Object.keys(feed.leg_stats || {}).length ? `
        <h3 style="font-size:14px;margin:14px 0 8px">分腿实盘绩效</h3>
        <div class="scroll"><table>
          <tr><th>策略腿</th><th>已结算</th><th>胜 / 负</th><th>在途</th><th>胜率</th><th>盈亏比 / PF</th><th>实盘盈亏</th><th>sim50 纸面</th><th>偏差</th><th>均净成本差</th></tr>
          ${Object.entries(feed.leg_stats).map(([ln, ls]) => `<tr>
            <td><b>${esc(ln)}</b></td>
            <td>${ls.n_settled}</td>
            <td>${ls.n_wins} / ${ls.n_losses}</td>
            <td>${ls.n_open}</td>
            <td>${ls.win_rate_pct != null ? ls.win_rate_pct + '%' : '—'}</td>
            <td>${ls.payoff_ratio != null ? (+ls.payoff_ratio).toFixed(2) + ':1' : '—'} / ${ls.profit_factor != null ? (+ls.profit_factor).toFixed(2) : '—'}</td>
            <td>${fmtU(ls.real_pnl_u, 2)}</td>
            <td>${fmtU(ls.sim50_pnl_u, 2)}</td>
            <td>${fmtU(ls.pnl_gap_u, 3)}</td>
            <td>${ls.mean_diff_net_c != null ? fmtC(ls.mean_diff_net_c, 2) : '—'}</td>
          </tr>`).join('')}
        </table></div>` : ''}
      </div>

      <div class="card">
        <div style="margin-bottom:14px">${recent.map((p,i) => `<div style="margin:6px 0">${i ? '上一场' : '最近结算'} · ${bjTime(p.t)} 到期 · 全场净利 <b>${fmtU(p.tpnl)}</b> · ${p.roundN} 笔成交</div>`).join('')}</div>
        <div class="row"><h2 style="margin:0">实盘成交与模拟偏差</h2>
          <span class="sub">最近 ${fills.length} 笔发单</span></div>
        <div class="row" id="pf-exec-options" style="margin:12px 0;gap:16px;flex-wrap:wrap">
          ${Object.keys(fillPrefs).map(k => `<label style="cursor:pointer"><input type="checkbox" value="${k}" ${fillPrefs[k] ? 'checked':''}> ${k}</label>`).join('')}
        </div>
        <div class="sub" style="margin-bottom:10px">按场次、决策分钟、腿、方向和执行方式汇总。仅成交单计入净利，未发出的切片不计。其他含缺少执行标记的历史单。仅统计当前窗口，最早一组可能不完整。</div>
        <div class="scroll" id="pf-exec-table">${executionTable(feed, settleBadge)}</div>
      </div>
    `;

    el.querySelector('#pf-exec-options').onchange = e => {
      fillPrefs[e.target.value] = e.target.checked;
      try { localStorage.setItem('pf_fill_view_v1',JSON.stringify(fillPrefs)); } catch {}
      el.querySelector('#pf-exec-table').innerHTML = executionTable(feed, settleBadge);
    };
    el.querySelectorAll('#pf-lrange button').forEach(b => {
      b.onclick = () => {
        LIVEV.range = b.dataset.l; LIVEV.from = LIVEV.to = null;
        el.querySelectorAll('#pf-lrange button').forEach(x => x.classList.toggle('on', x === b));
        drawLiveChartsOnly(feed);
      };
    });
    el.querySelectorAll('#pf-lstep button').forEach(b => {
      b.onclick = () => {
        LIVEV.step = +b.dataset.s; saveLiveOpts();
        el.querySelectorAll('#pf-lstep button').forEach(x => x.classList.toggle('on', x === b));
        drawLiveChartsOnly(feed);
      };
    });
    const onDate = () => {
      LIVEV.from = fromLocalBJ(el.querySelector('#pf-lfrom').value);
      LIVEV.to = fromLocalBJ(el.querySelector('#pf-lto').value);
      LIVEV.range = null;
      el.querySelectorAll('#pf-lrange button').forEach(x => x.classList.remove('on'));
      drawLiveChartsOnly(feed);
    };
    el.querySelector('#pf-lfrom').onchange = onDate;
    el.querySelector('#pf-lto').onchange = onDate;
    el.querySelector('#pf-lreset').onclick = () => {
      LIVEV.step = 0; LIVEV.range = 'all'; LIVEV.from = LIVEV.to = null; saveLiveOpts();
      el.querySelectorAll('#pf-lstep button').forEach(x => x.classList.toggle('on', x.dataset.s === '0'));
      el.querySelectorAll('#pf-lrange button').forEach(x => x.classList.toggle('on', x.dataset.l === 'all'));
      drawLiveChartsOnly(feed);
    };
    el.querySelector('#pf-lshow-pnl').onchange = e => { LIVEV.pnl = e.target.checked; saveLiveOpts(); drawLiveChartsOnly(feed); };
    el.querySelector('#pf-lshow-dd').onchange = e => { LIVEV.dd = e.target.checked; saveLiveOpts(); drawLiveChartsOnly(feed); };
    bindMarkerToggle(el, getEventMarkers(feed), 'pf-ev');
    drawLiveChartsOnly(feed);
  }

  function aggNavByUtcDay(rawPts, segLabel, todayUtc) {
    if (!rawPts?.length) return [];
    const byDay = new Map();
    for (const p of rawPts) {
      const day = new Date(p.t).toISOString().slice(0, 10);
      byDay.set(day, p.nav);
    }
    const days = [...byDay.keys()].sort();
    const out = [];
    let prevNav = rawPts[0].nav > 0 ? rawPts[0].nav : 1.0;
    for (const day of days) {
      const endNav = byDay.get(day);
      const ret = prevNav > 0 ? endNav / prevNav - 1 : 0;
      out.push({
        day,
        nav: endNav,
        ret,
        seg: day === todayUtc ? 'INTRADAY' : segLabel,
        intraday: day === todayUtc,
      });
      prevNav = endNav;
    }
    return out;
  }

  function compoundOrFixedTotal(rows) {
    let sumFixed = 0, prodUnit = 1;
    for (const r of rows) {
      const ret = +r.ret || 0;
      if (r.fixed) sumFixed += ret;
      else prodUnit *= (1 + ret);
    }
    return (1 + sumFixed) * prodUnit - 1;
  }

  function calcDailyMetrics(rows) {
    if (!rows?.length) return null;
    const rets = rows.map(r => +r.ret || 0);
    const n = rets.length;
    const total = compoundOrFixedTotal(rows);
    const mean = rets.reduce((a, b) => a + b, 0) / n;
    const ann = mean * 365;
    let std = 0;
    if (n > 1) std = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1));
    const sharpe = std > 1e-12 ? (mean / std) * Math.sqrt(365) : null;
    let eq = 1, pk = 1, mdd = 0, cumFixed = 0, prodUnit = 1;
    const allFixed = rows.every(r => r.fixed);
    for (const r of rows) {
      const ret = +r.ret || 0;
      if (allFixed) {
        cumFixed += ret;
        eq = 1 + cumFixed;
      } else if (r.fixed) {
        cumFixed += ret;
        eq = (1 + cumFixed) * prodUnit;
      } else {
        prodUnit *= (1 + ret);
        eq = (1 + cumFixed) * prodUnit;
      }
      pk = Math.max(pk, eq);
      if (pk > 0) mdd = Math.min(mdd, eq / pk - 1);
    }
    const wins = rets.filter(r => r > 0).length;
    const losses = rets.filter(r => r < 0).length;
    return {
      days: n,
      ret_pct: total * 100,
      ann_ret_pct: ann * 100,
      sharpe: sharpe != null ? Math.round(sharpe * 100) / 100 : null,
      mdd_pct: mdd * 100,
      wins,
      losses,
      win_day_pct: (wins / n) * 100,
      best_pct: Math.max(...rets) * 100,
      worst_pct: Math.min(...rets) * 100,
    };
  }

  function buildModelDailyState(feed) {
    const m = feed.model_ref || {};
    const capRef = +(m.capital_usd || 3500);
    const bd = m.backtest_daily || [];
    const bLegs = m.backtest_legs || {};
    const todayUtc = new Date().toISOString().slice(0, 10);
    const { paperRaw, a3Raw, a2Raw, v0Raw } = buildTrackSeries(feed);
    const livePts = parseLivePts(feed);

    const lastBtDay = bd.length ? (bd[bd.length - 1][2] || dayLabel(bd[bd.length - 1][0])) : '2026-12-15';
    const btEndNav = bd.length ? +bd[bd.length - 1][1] : 1.0;

    // Backtest daily rows (fixed-notional additive return = pnl_u / capRef)
    const btRows = bd.slice(1).map(r => ({
      day: r[2] || new Date(+r[0] * 1000).toISOString().slice(0, 10),
      nav: +r[1],
      ret: +r[3],
      pnl_u: r[5] != null ? +r[5] : (+r[3]) * capRef,
      seg: r[4] || 'FWD',
      intraday: false,
      fixed: true,
    }));

    // Paper daily rows (live-updated from paper_continuous)
    const paperPure = aggNavByUtcDay(paperRaw, 'PAPER', todayUtc);
    const paperExt = [];
    const paperBase = paperRaw.length && paperRaw[0].nav > 0 ? paperRaw[0].nav : 1.0;
    let prevExtNav = btEndNav;
    for (const r of paperPure) {
      if (r.day <= lastBtDay) continue;
      const stitchedNav = btEndNav * (r.nav / paperBase);
      paperExt.push({
        day: r.day,
        nav: stitchedNav,
        ret: r.ret,
        pnl_u: (stitchedNav - prevExtNav) * capRef,
        seg: r.seg,
        intraday: r.intraday,
      });
      prevExtNav = stitchedNav;
    }

    const modelRows = [...btRows, ...paperExt];

    // Leg daily stitched series (aligned by day onto modelRows)
    const stitchLeg = (legKey, rawSeries) => {
      const legBt = bLegs[legKey]?.daily_nav || [];
      const dayMap = new Map();
      for (let i = 1; i < bd.length; i++) {
        const dStr = bd[i][2] || new Date(+bd[i][0] * 1000).toISOString().slice(0, 10);
        if (legBt[i] != null) dayMap.set(dStr, +legBt[i]);
      }
      const legEnd = legBt.length ? +legBt[legBt.length - 1] : 1.0;
      const legPure = aggNavByUtcDay(rawSeries, 'PAPER', todayUtc);
      const lBase = rawSeries.length && rawSeries[0].nav > 0 ? rawSeries[0].nav : 1.0;
      for (const r of legPure) {
        if (r.day <= lastBtDay) continue;
        dayMap.set(r.day, legEnd * (r.nav / lBase));
      }
      return { dayMap, metrics: calcDailyMetrics(legPure.filter(r => r.day > lastBtDay)) };
    };
    const legsDaily = {
      A3_M4a_Hold: stitchLeg('A3_M4a_Hold', a3Raw),
      A2_M1_Hold: stitchLeg('A2_M1_Hold', a2Raw),
      V0_M4a_Hold: stitchLeg('V0_M4a_Hold', v0Raw),
    };

    // Live daily rows (fund-unit NAV from parseLivePts)
    const livePnlByDay = new Map();
    const liveEndByDay = new Map();
    for (const p of livePts) {
      const dStr = new Date(p.t).toISOString().slice(0, 10);
      liveEndByDay.set(dStr, p.nav);
      if (p.outcome !== 'FLOW' && p.mstart) {
        livePnlByDay.set(dStr, (livePnlByDay.get(dStr) || 0) + (+p.tpnl || 0));
      }
    }
    const liveDays = [...liveEndByDay.keys()].sort();
    const liveRows = [];
    let prevL = 1.0;
    for (const dStr of liveDays) {
      const en = liveEndByDay.get(dStr);
      liveRows.push({
        day: dStr,
        nav: en,
        ret: prevL > 0 ? en / prevL - 1 : 0,
        pnl_u: livePnlByDay.get(dStr) ?? 0,
        seg: dStr === todayUtc ? 'INTRADAY' : 'LIVE',
        intraday: dStr === todayUtc,
      });
      prevL = en;
    }

    const paperMetrics = calcDailyMetrics(paperExt);
    const fullClosedPaper = paperExt.filter(r => !r.intraday);
    const lastClosedDay = fullClosedPaper.length ? fullClosedPaper[fullClosedPaper.length - 1].day : lastBtDay;
    const todayPaper = paperExt.find(r => r.intraday) || null;
    return {
      capRef, lastBtDay, lastClosedDay, todayUtc, todayPaper,
      btRows, paperExt, paperPure, modelRows, liveRows,
      legsDaily, paperMetrics,
    };
  }

  function daysInMonth(ym) {
    const [y, mo] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, mo, 0)).getUTCDate();
  }

  function renderPfDailyHeat(tableEl, allRows, monthsToShow) {
    if (!tableEl) return;
    if (!monthsToShow.length) { tableEl.innerHTML = '<tr><td>暂无数据</td></tr>'; return; }
    const maxDay = monthsToShow.length === 1 ? daysInMonth(monthsToShow[0]) : 31;
    const mapByYm = new Map();
    const allVis = [];
    for (const r of allRows) {
      const ym = r.day.slice(0, 7);
      const d = +r.day.slice(8, 10);
      if (!mapByYm.has(ym)) mapByYm.set(ym, new Map());
      mapByYm.get(ym).set(d, r);
      if (monthsToShow.includes(ym)) allVis.push(Math.abs(r.ret));
    }
    const scale = Math.max(0.05, ...allVis, 0.01);
    const longCol = cssVar('--long') || '#1baf7a';
    const shortCol = cssVar('--short') || '#e34948';
    const header = '<tr><th>年月</th>' + Array.from({ length: maxDay }, (_, i) => `<th>${i + 1}</th>`).join('') + '<th>当月合计</th></tr>';
    const body = monthsToShow.map(ym => {
      const dm = mapByYm.get(ym) || new Map();
      const dim = daysInMonth(ym);
      const monthItems = [];
      let mPnl = 0;
      const cells = Array.from({ length: maxDay }, (_, i) => {
        const d = i + 1;
        if (d > dim) return '<td style="color:var(--muted);opacity:.35"></td>';
        const item = dm.get(d);
        if (!item) return '<td style="color:var(--muted)">—</td>';
        monthItems.push(item);
        mPnl += (+item.pnl_u || 0);
        const a = Math.min(1, Math.abs(item.ret) / scale);
        const col = item.ret >= 0 ? longCol : shortCol;
        const alphaHex = Math.round((0.12 + a * 0.48) * 255).toString(16).padStart(2, '0');
        const tip = `${item.day}${item.intraday ? ' (盘中)' : ''} · ${(item.ret >= 0 ? '+' : '') + (item.ret * 100).toFixed(2)}% · ${fmtU(item.pnl_u, 1)} · ${item.seg}`;
        return `<td title="${esc(tip)}" style="background:${col}${alphaHex};white-space:nowrap;font-variant-numeric:tabular-nums">${(item.ret * 100).toFixed(1)}${item.intraday ? '*' : ''}</td>`;
      }).join('');
      const totPct = monthItems.length ? compoundOrFixedTotal(monthItems) * 100 : null;
      const totCell = totPct == null ? '<td>—</td>' : `<td title="当月累计 ${fmtU(mPnl, 1)}"><b>${totPct >= 0 ? '+' : ''}${totPct.toFixed(1)}%</b></td>`;
      return `<tr><td style="white-space:nowrap"><b>${esc(ym)}</b></td>${cells}${totCell}</tr>`;
    }).join('');
    tableEl.innerHTML = header + body;
  }

  function drawPfDailyCard(root, state) {
    const srcRows = MODELV.dailySrc === 'paper'
      ? state.paperPure
      : MODELV.dailySrc === 'live'
        ? state.liveRows
        : state.modelRows;
    const months = [...new Set(srcRows.map(r => r.day.slice(0, 7)))].sort().reverse();
    if (MODELV.dailyMonth !== 'recent30' && !months.includes(MODELV.dailyMonth)) {
      MODELV.dailyMonth = months[0] || 'recent30';
    }
    const sel = root.querySelector('#pf-mdmonth');
    if (sel) {
      sel.innerHTML = months.map(ym => `<option value="${ym}"${MODELV.dailyMonth === ym ? ' selected' : ''}>${ym}</option>`).join('');
      sel.disabled = !months.length;
    }
    const recentBtn = root.querySelector('#pf-mdrecent');
    if (recentBtn) recentBtn.classList.toggle('on', MODELV.dailyMonth === 'recent30');
    const prevBtn = root.querySelector('#pf-mdprev');
    const nextBtn = root.querySelector('#pf-mdnext');
    const curIdx = MODELV.dailyMonth === 'recent30' ? 0 : months.indexOf(MODELV.dailyMonth);
    if (prevBtn) prevBtn.disabled = !months.length || curIdx >= months.length - 1;
    if (nextBtn) nextBtn.disabled = !months.length || MODELV.dailyMonth === 'recent30' || curIdx <= 0;

    let barRows = [];
    let heatMonths = [];
    if (MODELV.dailyMonth === 'recent30') {
      barRows = srcRows.slice(-30);
      heatMonths = [...new Set(barRows.map(r => r.day.slice(0, 7)))].sort().reverse();
    } else {
      barRows = srcRows.filter(r => r.day.slice(0, 7) === MODELV.dailyMonth);
      heatMonths = [MODELV.dailyMonth];
    }

    const sumEl = root.querySelector('#pf-md-summary');
    if (sumEl) {
      const mt = calcDailyMetrics(barRows);
      if (mt) {
        const srcTag = MODELV.dailySrc === 'paper' ? '纸面' : MODELV.dailySrc === 'live' ? '实盘' : '模型（回测+纸面）';
        sumEl.textContent = `${srcTag} · ${barRows[0].day} → ${barRows[barRows.length - 1].day}（${mt.days} 天）· 累计 ${fmtPct(mt.ret_pct, 2)} · 盈利 ${mt.wins} 天 / 亏损 ${mt.losses} 天（胜率 ${mt.win_day_pct.toFixed(1)}%）· 最佳 ${fmtPct(mt.best_pct, 2)} · 最差 ${fmtPct(mt.worst_pct, 2)}`;
      } else {
        sumEl.textContent = '当前数据源暂无日结记录';
      }
    }

    charts.pfDailyBar && charts.pfDailyBar.destroy();
    const bCanvas = root.querySelector('#pf-daily-bar');
    if (bCanvas && window.Chart && barRows.length) {
      const tx = cssVar('--text-2') || '#52514e';
      const grid = cssVar('--grid') || '#ebe9e4';
      const longCol = cssVar('--long') || '#1baf7a';
      const shortCol = cssVar('--short') || '#e34948';
      charts.pfDailyBar = new Chart(bCanvas, {
        type: 'bar',
        data: {
          labels: barRows.map(r => r.day.slice(5) + (r.intraday ? '*' : '')),
          datasets: [{
            label: '日收益率 (%)',
            data: barRows.map(r => +(r.ret * 100).toFixed(3)),
            backgroundColor: barRows.map(r => r.ret >= 0 ? (r.intraday ? longCol + '99' : longCol) : (r.intraday ? shortCol + '99' : shortCol)),
            borderRadius: 2,
          }],
        },
        options: {
          animation: false,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: items => {
                  const r = barRows[items[0].dataIndex];
                  return `${r.day}${r.intraday ? '（盘中实时）' : ''} · ${r.seg}`;
                },
                label: c => {
                  const r = barRows[c.dataIndex];
                  return `日收益 ${(r.ret >= 0 ? '+' : '') + (r.ret * 100).toFixed(2)}%（${fmtU(r.pnl_u, 1)}）`;
                },
              },
            },
          },
          scales: {
            x: { ticks: { color: tx, maxRotation: 0, maxTicksLimit: 16 }, grid: { display: false } },
            y: { ticks: { color: tx, callback: v => (+v).toFixed(1) + '%' }, grid: { color: grid } },
          },
        },
      });
    }
    renderPfDailyHeat(root.querySelector('#pf-daily-heat'), srcRows, heatMonths);
  }

  function drawPfModelNavChart(root, state, bLegs, isTriRef, totalLbl) {
    const canvas = root.querySelector('#pf-bt-plot');
    if (!canvas) return;
    let rows = state.modelRows;
    if (MODELV.range === 'fwd') rows = state.modelRows.filter(r => r.day >= '2026-10-23');
    else if (MODELV.range === 'paper') rows = state.paperExt;
    else if (MODELV.range === '30d') rows = state.modelRows.slice(-30);
    if (!rows.length) rows = state.modelRows.slice(-2);

    const normBase = (MODELV.range === 'paper' && rows.length) ? (rows[0].nav / (1 + rows[0].ret) || 1.0) : 1.0;
    const labels = rows.map(r => r.day + (r.intraday ? '*' : ''));
    const btData = [], paperClosed = [], paperIntra = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const nv = r.nav / normBase;
      const next = rows[i + 1];
      const isP = r.seg === 'PAPER' || r.seg === 'INTRADAY';
      const isI = r.seg === 'INTRADAY';
      btData.push(!isP ? nv : null);
      paperClosed.push((r.seg === 'PAPER' || (next && next.seg === 'PAPER')) ? nv : null);
      paperIntra.push((isI || (next && next.seg === 'INTRADAY')) ? nv : null);
    }

    const ds = [
      { _key: 'bt', label: '回测 (IS+FWD)', data: btData, borderColor: cssVar('--nav') || '#2a78d6', borderWidth: 2.2, pointRadius: 0, pointHoverRadius: 4, spanGaps: false },
      { _key: 'paper', label: '按日纸面记录', data: paperClosed, borderColor: cssVar('--paper') || '#eb6834', borderWidth: 2.4, pointRadius: rows.length <= 45 ? 2.5 : 0, pointHoverRadius: 5, spanGaps: false },
      { _key: 'intra', label: '今日盘中纸面', data: paperIntra, borderColor: cssVar('--paper') || '#eb6834', borderDash: [5, 4], borderWidth: 2.2, pointRadius: 3, pointHoverRadius: 5, spanGaps: false },
    ];
    const legCols = [
      ['A3_M4a_Hold', 'a3', 'A3 分腿', '#f59e0b', [4, 3]],
      ['A2_M1_Hold', 'a2', 'A2 分腿', cssVar('--long') || '#1baf7a', [3, 3]],
      ['V0_M4a_Hold', 'v0', 'V0 分腿', '#8b5cf6', [5, 4]],
    ];
    for (const [lk, key, shortLbl, col, dash] of legCols) {
      const ld = state.legsDaily[lk];
      if (!ld?.dayMap?.size) continue;
      const rawVals = rows.map(r => ld.dayMap.get(r.day) ?? null);
      if (rawVals.every(v => v == null)) continue;
      const lBase = (MODELV.range === 'paper') ? (rawVals.find(v => v != null) || 1.0) : 1.0;
      ds.push({
        _key: key,
        label: shortLbl,
        data: rawVals.map(v => v == null ? null : v / lBase),
        borderColor: col,
        borderWidth: 1.5,
        borderDash: dash,
        pointRadius: 0,
        pointHoverRadius: 4,
        spanGaps: true,
      });
    }
    charts.bt && charts.bt.destroy();
    charts.bt = makeLineChart(canvas, labels, ds, {
      tooltipFmt: c => {
        if (c.raw == null) return null;
        const r = rows[c.dataIndex];
        return `${c.dataset.label}: ${(+c.raw).toFixed(4)}（${r.seg} · 日 ${(r.ret >= 0 ? '+' : '') + (r.ret * 100).toFixed(2)}%）`;
      },
    });
  }

  function renderModel(el, feed) {
    const m = feed.model_ref;
    if (!m) {
      el.innerHTML = '<div class="card"><h2>模型参考</h2><div class="note">暂无 model_ref.json 数据。</div></div>';
      return;
    }
    const state = buildModelDailyState(feed);
    const capRef = state.capRef;
    const bm = m.backtest_metrics || {};
    const bLegs = m.backtest_legs || {};
    const strats = m.paper_strategies || [];
    const pm = state.paperMetrics;

    const metricCard = (label, x) => x ? `
      <div class="tile"><div class="k">${esc(label)}（${x.days}天）</div><div class="v">${fmtPct(x.ret_pct, 1)}</div>
      <div class="n">${fmtU(x.pnl_u, 1)} · 年化 ${fmtPct(x.ann_ret_pct, 0)} · 夏普 ${x.sharpe} · MDD ${fmtPct(x.mdd_pct, 1)}</div></div>` : '';

    const paperTile = pm ? `
      <div class="tile"><div class="k">纸面日结（12-20起 · ${pm.days}天）</div><div class="v">${fmtPct(pm.ret_pct, 1)}</div>
      <div class="n">胜率 ${pm.win_day_pct.toFixed(0)}% (${pm.wins}W${pm.losses}L) · 夏普 ${pm.sharpe ?? '—'} · MDD ${fmtPct(pm.mdd_pct, 1)}</div></div>` : '';

    const legRow = (label, mx, legKey, highlight) => {
      if (!mx?.ALL) return '';
      const lpm = legKey ? state.legsDaily[legKey]?.metrics : pm;
      return `
      <tr>
        <td>${highlight ? '<b>' + esc(label) + '</b>' : esc(label)}</td>
        <td>${fmtU(mx.IS?.pnl_u, 1)} (${fmtPct(mx.IS?.ret_pct, 1)})</td>
        <td>${mx.IS?.sharpe ?? '—'}</td>
        <td>${fmtU(mx.FWD?.pnl_u, 1)} (${fmtPct(mx.FWD?.ret_pct, 1)})</td>
        <td>${mx.FWD?.sharpe ?? '—'}</td>
        <td>${highlight ? '<b>' + fmtU(mx.ALL.pnl_u, 1) + '</b>' : fmtU(mx.ALL.pnl_u, 1)} (${fmtPct(mx.ALL.ret_pct, 1)})</td>
        <td>${mx.ALL.sharpe}</td>
        <td>${fmtU(mx.ALL.mdd_u, 1)} (${fmtPct(mx.ALL.mdd_pct, 1)})</td>
        <td>${lpm ? `${fmtPct(lpm.ret_pct, 1)} (${lpm.days}d)` : '—'}</td>
        <td>${lpm ? `${lpm.sharpe ?? '—'} / ${fmtPct(lpm.mdd_pct, 1)}` : '—'}</td>
      </tr>`;
    };

    const srcBadge = s => {
      if (s.role === 'live_portfolio') return '<span class="badge g">原双腿</span>';
      if (s.role === 'live_leg_1') return '<span class="badge g">实盘腿 (V0)</span>';
      if (s.role === 'live_leg_2') return '<span class="badge g">实盘腿 (A2)</span>';
      if (s.role === 'live_leg_3' || s.strategy === 'A3_M4a_AFML_2c_Hold') return '<span class="badge g">实盘腿 (A3)</span>';
      if (s.source === 'local_v2_live_l2') return '<span class="badge">本地L2</span>';
      return '<span class="badge">AFML回放</span>';
    };
    const isTriRef = Boolean(bLegs.A3_M4a_Hold);
    const totalLbl = isTriRef ? 'Tri-Leg 合计 (历史60+60+5U)' : 'Dual-Leg 合计 (50U+50U 估算)';
    const statusLine = `完整日截至 ${state.lastClosedDay}（UTC）` +
      (state.todayPaper ? ` · 今日盘中纸面 ${fmtPct(state.todayPaper.ret * 100, 2)}（*）` : '') +
      ' · 每日自动随首尔真实 L2 纸面流续接更新（不自动改实盘模型权重）';

    el.innerHTML = `
      <div class="card">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <h2 style="margin:0">${esc(m.strategy_name)} · 模型日净值（每日自动续接）</h2>
          <div class="seg" id="pf-mrange" style="margin-left:auto">
            <button type="button" data-r="all" class="${MODELV.range === 'all' ? 'on' : ''}">全部</button>
            <button type="button" data-r="fwd" class="${MODELV.range === 'fwd' ? 'on' : ''}">FWD+纸面</button>
            <button type="button" data-r="paper" class="${MODELV.range === 'paper' ? 'on' : ''}">纸面以来</button>
            <button type="button" data-r="30d" class="${MODELV.range === '30d' ? 'on' : ''}">近 30 天</button>
          </div>
        </div>
        <div class="note" style="margin-top:0;margin-bottom:12px">${esc(m.sizing_label)}</div>
        <div class="tiles" style="margin:0 0 14px">
          ${metricCard('IS 样本内', bm.IS)}
          ${metricCard('FWD 样本外', bm.FWD)}
          ${metricCard('回测合计', bm.ALL)}
          ${paperTile}
        </div>
        <div class="chart"><canvas id="pf-bt-plot"></canvas></div>
        <div class="note">${esc(statusLine)}</div>
      </div>

      <div class="card">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <h2 style="margin:0">每日收益</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-left:auto">
            <div class="seg" id="pf-mdsrc">
              <button type="button" data-s="model" class="${MODELV.dailySrc === 'model' ? 'on' : ''}">模型（回测+纸面）</button>
              <button type="button" data-s="paper" class="${MODELV.dailySrc === 'paper' ? 'on' : ''}">纸面</button>
              <button type="button" data-s="live" class="${MODELV.dailySrc === 'live' ? 'on' : ''}">实盘</button>
            </div>
            <div class="seg"><button type="button" id="pf-mdrecent" class="${MODELV.dailyMonth === 'recent30' ? 'on' : ''}">近 30 天</button></div>
            <div style="display:flex;gap:4px;align-items:center">
              <button type="button" id="pf-mdprev" class="lnk" title="上一月">‹</button>
              <select id="pf-mdmonth" aria-label="选择月份" style="padding:3px 6px"></select>
              <button type="button" id="pf-mdnext" class="lnk" title="下一月">›</button>
            </div>
          </div>
        </div>
        <div class="sub" id="pf-md-summary" style="margin:6px 0 8px"></div>
        <div class="chart small" style="height:175px"><canvas id="pf-daily-bar"></canvas></div>
        <div class="scroll" style="margin-top:12px"><table class="heat" id="pf-daily-heat"></table></div>
        <div class="note">按 UTC 自然日（北京 08:00 切日）统计，* 表示今日盘中未收盘。实盘日收益按基金单位净值计算（已剔除出入金）；模型续接段随首尔加密流每日自动追加。</div>
      </div>

      ${Object.keys(bLegs).length ? `
      <div class="card">
        <h2>106 天回测与纸面日结分腿对比（${capRef.toFixed(0)}U 基准 · 1000ms）</h2>
        <div class="scroll"><table>
          <tr><th>组合 / 腿</th><th>IS 盈亏</th><th>IS S</th><th>FWD 盈亏</th><th>FWD S</th><th>ALL 盈亏</th><th>ALL S</th><th>ALL MDD</th><th>纸面日结</th><th>纸面 S / MDD</th></tr>
          ${legRow(totalLbl, bm, null, true)}
          ${Object.entries(bLegs).map(([lk, lg]) => legRow(lg.label, lg.metrics, lk, false)).join('')}
        </table></div>
      </div>` : ''}

      <div class="card">
        <div class="row" style="gap:8px;align-items:center">
          <h2 style="margin:0">L2 纸面净值估算</h2>
          <span class="sub">${isTriRef ? '三腿合计 + A3 / A2 / V0 分腿' : '双腿合计 + V0 / A2 分腿'} · ${capRef.toFixed(0)}U 本金 · 12-20 起</span>
        </div>
        <div class="sub" style="margin:6px 0 6px">组合合计纸面</div>
        <div class="chart small" style="height:200px"><canvas id="pf-paper-total-plot"></canvas></div>
        <div class="pf-subbox">
          <div class="row" style="margin-bottom:8px;gap:8px;align-items:center">
            <div><span style="font-size:13.5px;font-weight:600">分腿纸面净值</span><span class="sub" style="margin-left:8px">独立纵轴 · 点右侧标签可隐藏并自动记住</span></div>
            <div class="s-chips" id="pf-model-legs-chips"></div>
          </div>
          <div class="chart small" style="height:205px"><canvas id="pf-paper-legs-plot"></canvas></div>
          <div id="pf-paper-legs-empty" class="note" hidden>已隐藏全部分腿，点击上方 A3 / A2 / V0 标签可恢复显示。</div>
        </div>
        <div class="note">组合历史本金 ${capRef.toFixed(0)} U，实盘启动后衔接实际预算的模拟净值。A2、A3 的 60U 仅指历史模型，续接段使用各笔当时预算。V0 独立纸面固定每笔 30 U、本金 3,500 U，续接段按原预算等比例折算模拟盈亏，未重新模拟盘口深度。</div>
      </div>

      <div class="card">
        <h2>真实 L2 盘口多策略纸面排行榜（IOC20 · 1000ms）</h2>
        <div class="scroll"><table>
          <tr><th>策略</th><th>角色 / 来源</th><th>结算</th><th>成交</th><th>止损</th><th>净盈亏</th><th>单笔</th><th>ROI</th><th>成交率</th><th>滑点</th><th>MDD</th><th>截至 (UTC)</th></tr>
          ${strats.map(s => `<tr>
            <td><b>${esc(s.strategy)}</b></td>
            <td>${srcBadge(s)}</td>
            <td>${s.settled}</td>
            <td>${s.filled}</td>
            <td>${s.stopped}</td>
            <td>${fmtU(s.net, 2)}</td>
            <td>${fmtU(s.per_filled, 2)}</td>
            <td>${fmtPct(s.roi_pct, 2)}</td>
            <td>${fmtNum(s.fill_pct, 1)}%</td>
            <td>${s.avg_slip_c != null ? fmtC(s.avg_slip_c, 3) : '—'}</td>
            <td>${fmtU(s.mdd, 2)}</td>
            <td>${esc((s.window_end || '').slice(5, 16).replace('T', ' '))}</td>
          </tr>`).join('')}
        </table></div>
        <div class="note">注：排行榜统一采用真实 Predict.fun L2 盘口 IOC20（1000ms 延迟、半量深度）模拟，保留每笔 20 U 的原始回放结果，未按 50 U 放大。</div>
      </div>
    `;

    drawPfModelNavChart(el, state, bLegs, isTriRef, totalLbl);
    drawPfDailyCard(el, state);

    el.querySelectorAll('#pf-mrange button').forEach(b => {
      b.onclick = () => {
        MODELV.range = b.dataset.r;
        saveModelOpts();
        el.querySelectorAll('#pf-mrange button').forEach(x => x.classList.toggle('on', x === b));
        drawPfModelNavChart(el, state, bLegs, isTriRef, totalLbl);
      };
    });
    el.querySelectorAll('#pf-mdsrc button').forEach(b => {
      b.onclick = () => {
        MODELV.dailySrc = b.dataset.s;
        saveModelOpts();
        el.querySelectorAll('#pf-mdsrc button').forEach(x => x.classList.toggle('on', x === b));
        drawPfDailyCard(el, state);
      };
    });
    const recBtn = el.querySelector('#pf-mdrecent');
    if (recBtn) recBtn.onclick = () => { MODELV.dailyMonth = 'recent30'; saveModelOpts(); drawPfDailyCard(el, state); };
    const mSel = el.querySelector('#pf-mdmonth');
    if (mSel) mSel.onchange = e => { MODELV.dailyMonth = e.target.value; saveModelOpts(); drawPfDailyCard(el, state); };
    const getMonths = () => {
      const sr = MODELV.dailySrc === 'paper' ? state.paperPure : MODELV.dailySrc === 'live' ? state.liveRows : state.modelRows;
      return [...new Set(sr.map(r => r.day.slice(0, 7)))].sort().reverse();
    };
    const pBtn = el.querySelector('#pf-mdprev');
    if (pBtn) pBtn.onclick = () => {
      const ms = getMonths(); if (!ms.length) return;
      const i = MODELV.dailyMonth === 'recent30' ? 0 : ms.indexOf(MODELV.dailyMonth);
      MODELV.dailyMonth = ms[Math.min(ms.length - 1, i + 1)];
      saveModelOpts(); drawPfDailyCard(el, state);
    };
    const nBtn = el.querySelector('#pf-mdnext');
    if (nBtn) nBtn.onclick = () => {
      const ms = getMonths(); if (!ms.length) return;
      const i = ms.indexOf(MODELV.dailyMonth);
      if (i > 0) { MODELV.dailyMonth = ms[i - 1]; saveModelOpts(); drawPfDailyCard(el, state); }
    };

    const { paperRaw, a3Raw, a2Raw, v0Raw } = buildTrackSeries(feed);
    const pTotalCanvas = el.querySelector('#pf-paper-total-plot');
    const pCanvas = el.querySelector('#pf-paper-legs-plot');
    const pTimes = [
      ...(paperRaw.length ? [paperRaw[0].t, paperRaw.at(-1).t] : []),
      ...(a3Raw.length ? [a3Raw[0].t, a3Raw.at(-1).t] : []),
      ...(a2Raw.length ? [a2Raw[0].t, a2Raw.at(-1).t] : []),
      ...(v0Raw.length ? [v0Raw[0].t, v0Raw.at(-1).t] : []),
    ];
    if (pTimes.length) {
      const pMin = Math.min(...pTimes), pMax = Math.max(pMin + 60000, Math.max(...pTimes));
      const pFmt = c => `${c.dataset.label}: ${(+c.parsed.y).toFixed(4)}（${fmtU(((+c.parsed.y) - 1) * capRef, 2)}）`;
      if (pTotalCanvas && paperRaw.length) {
        charts.paperTotal = makeTimeChart(pTotalCanvas, [
          { _key: 'tri', label: totalLbl, data: paperRaw.map(p => ({ x: p.t, y: p.nav })), borderColor: cssVar('--paper') || '#eb6834', borderWidth: 2.2, pointRadius: 0, pointHoverRadius: 4 },
        ], pMin, pMax, { showLegend: false, tooltipFmt: pFmt });
      }
      if (pCanvas) {
        const legMeta = [
          { key: 'a3', lbl: 'A3 · M4a', full: 'A3_M4a_Hold (历史60U)', color: '#f59e0b', raw: a3Raw },
          { key: 'a2', lbl: 'A2 · M1', full: 'A2_M1_Hold (历史60U)', color: '#8b5cf6', raw: a2Raw },
          { key: 'v0', lbl: 'V0 · 30U', full: 'V0_M4a_Hold (固定30U 估算)', color: '#2a78d6', raw: v0Raw },
        ].filter(x => x.raw.length);
        const chipsBox = el.querySelector('#pf-model-legs-chips');
        const emptyBox = el.querySelector('#pf-paper-legs-empty');
        const drawModelLegs = () => {
          charts.paperLegs && charts.paperLegs.destroy();
          const visDs = legMeta
            .filter(x => !isSeriesHidden(`pf-paper-legs-plot::${x.key}`))
            .map(x => ({
              _key: x.key,
              label: x.full,
              data: x.raw.map(p => ({ x: p.t, y: p.nav })),
              borderColor: x.color,
              borderWidth: 1.8,
              pointRadius: 0,
              pointHoverRadius: 4,
            }));
          if (chipsBox) {
            chipsBox.innerHTML = legMeta
              .map(x => chipHtml(`pf-mlc-${x.key}`, x.key, x.color, x.lbl, x.raw.at(-1).nav.toFixed(4), !isSeriesHidden(`pf-paper-legs-plot::${x.key}`)))
              .join('');
            chipsBox.querySelectorAll('.s-chip').forEach(btn => {
              btn.onclick = () => {
                const k = `pf-paper-legs-plot::${btn.dataset.chip}`;
                setSeriesHidden(k, !isSeriesHidden(k));
                drawModelLegs();
              };
            });
          }
          if (pCanvas.parentElement) pCanvas.parentElement.hidden = !visDs.length;
          if (emptyBox) emptyBox.hidden = !!visDs.length;
          if (visDs.length) {
            charts.paperLegs = makeTimeChart(pCanvas, visDs, pMin, pMax, { showLegend: false, tooltipFmt: pFmt });
          }
        };
        drawModelLegs();
      }
    }
  }

  function renderExec(el, feed) {
    const decs = feed.decisions || [];
    const lat = feed.latency_summary || feed.status?.latency || {};
    const latKeys = Object.keys(lat);

    el.innerHTML = `
      <div class="card">
        <h2>首尔全链路延迟分位汇总（ms，跨重启持久化）</h2>
        <div class="scroll"><table>
          <tr><th>链路环节</th><th>样本</th><th>最新</th><th>p50</th><th>p90</th><th>p99</th><th>max</th></tr>
          ${latKeys.length ? latKeys.map(k => {
            const v = lat[k];
            return `<tr>
              <td>${esc(latencyLabels[k] || k)}</td>
              <td>${v.n}</td>
              <td>${fmtNum(v.last, 1)}</td>
              <td><b>${fmtNum(v.p50, 1)}</b></td>
              <td>${fmtNum(v.p90, 1)}</td>
              <td>${fmtNum(v.p99, 1)}</td>
              <td>${fmtNum(v.max, 1)}</td>
            </tr>`;
          }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--muted)">暂无延迟样本</td></tr>'}
        </table></div>
      </div>

      <div class="card">
        <h2>最近分钟级决策流（decisions.jsonl · 最新 ${decs.length} 条）</h2>
        <div class="scroll"><table>
          <tr><th>时间（北京）</th><th>腿</th><th>m</th><th>lag</th><th>S</th><th>K15</th><th>bid/ask</th><th>mid5</th><th>prob_s</th><th>edge</th><th>cap</th><th>状态</th></tr>
          ${decs.length ? decs.map(d => {
            const trig = !!d.triggered || d.reason === 'triggered' || d.reason === 'shadow_signal';
            const k15d = d.K15 ?? d.k15;
            const m5Tag = d.mid5_src && d.mid5_src !== 'two_sided' ? ' *' : '';
            const probShow = d.prob_s ?? d.m4a_up;
            let lbl = trig ? '已触发' : (skipLabel(d) || reasonLabels[d.skip || d.reason] || d.skip || d.reason || (d.req_trans_ok === false ? '传导未过' : (d.edge != null && d.edge < 0.02 ? 'edge<2¢' : '未触发')));
            return `<tr>
              <td>${bjTime(d.t)}</td>
              <td><span class="badge">${esc(d.skip === 'missing_bbo' || d.skip === 'stale_bbo' ? '场次' : legShort(d.leg || d.strategy))}</span></td>
              <td>${d.m ?? '—'}</td>
              <td>${d.lag_ms != null ? d.lag_ms + 'ms' : '—'}</td>
              <td>${d.S != null ? (+d.S).toFixed(1) : '—'}</td>
              <td>${k15d != null ? (+k15d).toFixed(1) : '—'}</td>
              <td>${d.bid15 != null && d.ask15 != null ? `${(+d.bid15).toFixed(2)}/${(+d.ask15).toFixed(2)}` : d.book15 ? esc(fmtNum(d.book15.bid) + '/' + fmtNum(d.book15.ask)) : '—'}</td>
              <td title="${esc(d.mid5_src || '')}">${d.mid5 != null ? (+d.mid5).toFixed(3) + m5Tag : '—'}</td>
              <td>${probShow != null ? (+probShow).toFixed(3) : '—'}</td>
              <td>${d.edge != null ? fmtC(d.edge * 100, 2) : '—'}</td>
              <td>${d.cap != null ? (+d.cap).toFixed(2) : '—'}</td>
              <td><span class="badge ${trig ? 'g' : ''}">${esc(lbl)}</span></td>
            </tr>`;
          }).join('') : '<tr><td colspan="12" style="text-align:center;color:var(--muted)">暂无决策记录</td></tr>'}
        </table></div>
        <div class="note">* 表示 5m 单边极端盘口（bid≥0.90 或 ask≤0.10）采用中点回退估值。</div>
      </div>
    `;
  }

  function renderRisk(el, feed) {
    const st = feed.status || {};
    const cfg = st.config || {};
    const pf = st.portfolio || {};
    const rk = st.risk || {};
    const cap0 = +(feed.initial_capital_usd || 300);
    const freeUsdt = +(st.free_usdt || 0);
    const posVal = +(pf.totalCurrentValue || 0);
    const equity = freeUsdt + posVal;
    const dayPnl = +(rk.daily_pnl || 0);
    const dailyStop = +(cfg.daily_stop_usd || 150);
    const lossUsed = Math.max(0, -dayPnl);
    const lossPct = Math.min(100, dailyStop > 0 ? (lossUsed / dailyStop) * 100 : 0);
    const lockPct = Math.min(100, equity > 0 ? (posVal / equity) * 100 : 0);
    const errs = Object.entries(st.errors || {});

    el.innerHTML = `
      <div class="card">
        <h2>${cap0.toFixed(0)}U 资金与仓位约束</h2>
        <div class="kv">
          <div><span>当前本金</span><b>${cap0.toFixed(2)}U</b></div>
          <div><span>当前总权益</span><b>${equity.toFixed(2)}U</b></div>
          <div><span>可用 USDT</span><b>${freeUsdt.toFixed(2)}U</b></div>
          <div><span>在途持仓估值</span><b>${posVal.toFixed(2)}U（${lockPct.toFixed(1)}%）</b></div>
          <div><span>复利与切片上限</span><b>${(cfg.sizing_mode || cfg.ioc_cap_usd != null || cfg.twap_cap_usd != null) ? `${esc(cfg.sizing_mode || 'BAND10PREDICT')}（IOC≤${cfg.ioc_cap_usd ?? 100}U · TWAP≤${cfg.twap_cap_usd ?? 500}U）` : `${fmtBudget(cfg.budget_usd ?? 20)} / ${fmtBudget(cfg.max_order_usd ?? 25)}`}</b></div>
          <div><span>活跃策略腿</span><b>${(st.legs || []).length > 1 ? st.legs.map(x => `${x.name}(${fmtBudget(x.budget_usd)})`).join(' + ') : (st.strategy || '—')}</b></div>
          <div><span>多腿执行护栏</span><b>${(st.legs || []).length > 1 ? '串行下单 · 反向腿冲突拦截' : '单腿顺序执行'}</b></div>
          <div><span>每 15m 场次上限</span><b>${cfg.max_per_15m == null ? '不限' : cfg.max_per_15m + ' 笔'}</b></div>
          <div><span>最小 edge / 概率门槛</span><b>${((cfg.min_edge ?? 0.02) * 100).toFixed(1)}¢ / ${((cfg.prob_min ?? 0.5) * 100).toFixed(0)}%</b></div>
          <div><span>出场模式</span><b>${cfg.hold_to_expiry ? '持有到期' : '60s 止损'}</b></div>
        </div>
        <div style="margin-top:16px">
          <div class="row" style="margin-bottom:4px"><span>在途资金占用</span><b>${posVal.toFixed(2)} / ${equity.toFixed(2)}U（${lockPct.toFixed(1)}%）</b></div>
          <div class="bar"><i style="width:${lockPct.toFixed(1)}%"></i></div>
        </div>
      </div>

      <div class="card">
        <div class="row"><h2 style="margin:0">当日硬止损护栏</h2><span class="badge ${rk.halted ? 'r' : lossPct > 70 ? 'y' : 'g'}">${rk.halted ? '已触发锁定' : '正常监控中'}</span></div>
        <div class="row" style="margin-bottom:4px"><span>今日已亏 / 硬止损上限</span><b>${lossUsed.toFixed(2)}U / ${dailyStop.toFixed(2)}U（${lossPct.toFixed(1)}%）</b></div>
        <div class="bar"><i class="${lossPct > 80 ? 'r' : lossPct > 50 ? 'y' : ''}" style="width:${lossPct.toFixed(1)}%"></i></div>
        <div class="kv" style="margin-top:14px">
          <div><span>LIVE_APPROVED 开关</span><b>${st.live_approved ? 'LIVE（已启用）' : 'SHADOW（未启用）'}</b></div>
          <div><span>自动赎回</span><b>${st.free_bnb != null ? `启用（BNB ${(+st.free_bnb).toFixed(4)}）` : '—'}</b></div>
          <div><span>统计日期 (UTC)</span><b>${esc(rk.day || '—')}</b></div>
          <div><span>锁定原因</span><b>${esc(rk.halt_reason || '无')}</b></div>
        </div>
      </div>

      <div class="card">
        <h2>最近错误记录</h2>
        ${errs.length ? `<div class="scroll"><table><tr><th>模块</th><th>时间（北京）</th><th>类型</th><th>信息</th></tr>${errs.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${bjTime(v.t)}</td><td>${esc(v.type)}</td><td style="text-align:left;white-space:normal">${esc(v.msg)}</td></tr>`).join('')}</table></div>` : '<div class="note">当前无错误记录。</div>'}
      </div>
    `;
  }

  window.addEventListener('resize', () => {
    const app = document.getElementById('pf-app');
    if (!app || app.hidden || !lastFeedRef) return;
    if (lastTabRef === 'live') drawLiveChartsOnly(lastFeedRef);
    else if (lastTabRef === 'overview') drawOverviewTrack(lastFeedRef);
  });

  window.PFView = {
    destroy: destroyCharts,
    render(tab, feed, errMsg) {
      const el = document.getElementById('pf-app');
      if (!el) return;
      const ae = document.activeElement;
      if (tab === lastTabRef && ae && el.contains(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'SELECT')) {
        deferredRender = { tab, feed, errMsg };
        if (!ae._pfBlurBound) {
          ae._pfBlurBound = true;
          ae.addEventListener('blur', () => {
            ae._pfBlurBound = false;
            const d = deferredRender;
            deferredRender = null;
            if (d) window.PFView.render(d.tab, d.feed, d.errMsg);
          }, { once: true });
        }
        return;
      }
      const prevScrolls = tab === lastTabRef ? [...el.querySelectorAll('.scroll')].map(s => [s.scrollTop, s.scrollLeft]) : [];
      lastFeedRef = feed;
      lastTabRef = tab;
      destroyCharts();
      if (!feed) {
        renderEmpty(el, errMsg || '正在加载首尔节点加密数据（live/pf_live.enc.json）…');
        return;
      }
      if (tab === 'live') renderLive(el, feed);
      else if (tab === 'model') renderModel(el, feed);
      else if (tab === 'exec') renderExec(el, feed);
      else if (tab === 'risk') renderRisk(el, feed);
      else renderOverview(el, feed, errMsg);
      if (prevScrolls.length) {
        const curScrolls = el.querySelectorAll('.scroll');
        for (let i = 0; i < Math.min(prevScrolls.length, curScrolls.length); i++) {
          curScrolls[i].scrollTop = prevScrolls[i][0];
          curScrolls[i].scrollLeft = prevScrolls[i][1];
        }
      }
    },
    accountSummary(feed) {
      if (!feed?.status) return null;
      const st = feed.status;
      const w = feed.live_wallet || {};
      const cs = feed.curve_stats || {};
      const cap0 = +(w.initial_capital_usd || feed.initial_capital_usd || 300);
      const freeUsdt = +(w.wallet_balance ?? st.free_usdt ?? 0);
      const posVal = +(w.position_value ?? st.portfolio?.totalCurrentValue ?? 0);
      const equity = +(w.equity ?? (freeUsdt + posVal));
      const dayPnl = +(w.pnl_today ?? st.risk?.daily_pnl ?? 0);
      const sincePnl = cs.n_settled ? +(cs.pnl_u || 0) : (equity - cap0);
      const age = ageS(feed.generated_at_utc);
      return {
        capital_u: cap0,
        equity_u: equity,
        free_usdt: freeUsdt,
        pos_val_u: posVal,
        pnl_today_u: dayPnl,
        pnl_since_u: sincePnl,
        nav: +(cs.nav ?? (cap0 > 0 ? equity / cap0 : 1)),
        ret_pct: (cs.nav ?? 1) - 1,
        daily_stop_usd: +(st.config?.daily_stop_usd || 150),
        halted: !!st.risk?.halted,
        mode: st.mode || 'SHADOW',
        stale: age == null || age > 300,
        age_s: age,
      };
    },
    /* Single O(N_acct + N_pf) two-pointer alignment — prevents drawAcctCharts() freeze */
    alignSeries(feed, acctPoints) {
      const pts = parseLivePts(feed);
      const out = new Array(acctPoints.length);
      if (!pts.length) {
        for (let i = 0; i < acctPoints.length; i++) out[i] = { eq: 0, pnl: 0, active: false };
        return out;
      }
      const t0 = pts[0].t;
      let j = 0;
      for (let i = 0; i < acctPoints.length; i++) {
        const ts = acctPoints[i][0];
        if (ts < t0) {
          out[i] = { eq: 0, pnl: 0, active: false };
          continue;
        }
        while (j + 1 < pts.length && pts[j + 1].t <= ts) j++;
        out[i] = { eq: pts[j].eq, pnl: pts[j].pnl, active: true };
      }
      return out;
    },
  };
})();
