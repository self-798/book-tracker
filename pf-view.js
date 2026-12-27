/* PREDICT (M4a_Shrink_BBO_2c_Hold) dedicated view — reuses KEEL/TIDE CSS tokens & components. */
(() => {
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const fmtU = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : ((+v >= 0 ? '+' : '') + (+v).toFixed(d) + 'U');
  const fmtNum = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : (+v).toFixed(d);
  const fmtPct = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : ((+v >= 0 ? '+' : '') + (+v).toFixed(d) + '%');
  const fmtC = (v, d = 2) => (v == null || !Number.isFinite(+v)) ? '—' : ((+v >= 0 ? '+' : '') + (+v).toFixed(d) + '¢');
  const fmtAge = s => s == null || !Number.isFinite(s) ? '—' : (s < 120 ? s + ' 秒前' : s < 7200 ? Math.round(s / 60) + ' 分钟前' : Math.round(s / 3600) + ' 小时前');
  const bjTime = iso => {
    const t = Date.parse(iso || '');
    if (!Number.isFinite(t)) return '—';
    const d = new Date(t + 8 * 3600 * 1000);
    return d.toISOString().slice(5, 19).replace('T', ' ');
  };
  const bjShort = iso => {
    const t = Date.parse(iso || '');
    if (!Number.isFinite(t)) return '—';
    const d = new Date(t + 8 * 3600 * 1000);
    return d.toISOString().slice(11, 19);
  };
  const dayLabel = sec => {
    const d = new Date(sec * 1000 + 8 * 3600 * 1000);
    return d.toISOString().slice(5, 10);
  };
  const ageS = iso => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null;
  };
  const latencyLabels = {
    spot_close_to_recv_ms: '币安现货 1m 收盘→首尔到达',
    pf_book_src_to_recv_ms: 'Predict.fun 盘口源→首尔到达',
    decision_lag_ms: '决策唤醒延迟（整分钟后）',
    bbo_age_at_decision_ms: '决策时刻盘口年龄',
    model_compute_ms: '特征 + M4a 模型计算',
    quote_rtt_ms: '币安 get-quote 报价 RTT',
    order_rtt_ms: '币安 place-order 下单 RTT',
    signal_to_ack_ms: '信号触发→下单确认（总耗时）',
    total_e2e_from_close_ms: '现货收盘→下单确认（全链路）',
  };
  const reasonLabels = {
    edge_below_min: 'edge 不足 2¢',
    stale_bbo: '盘口过期',
    no_bbo: '缺少盘口',
    no_mid5: '缺少 5m 参考价',
    outside_window: '非交易分钟 (m=3..10)',
    round_limit: '本场已达上限 (1笔)',
    prob_below_min: '概率低于阈值',
    halted: '日止损锁定',
    shadow_signal: '影子信号',
    triggered: '已触发下单',
    quote_reject: '报价风控拒单',
  };

  let charts = {};
  let liveRange = 'all';
  let activeDetail = null;

  function destroyCharts() {
    Object.values(charts).forEach(c => { try { c?.destroy?.(); } catch {} });
    charts = {};
  }

  function makeLineChart(canvas, labels, datasets, opts = {}) {
    if (!canvas || !window.Chart) return null;
    const grid = cssVar('--grid') || '#ebe9e4';
    const tx = cssVar('--text-2') || '#52514e';
    return new Chart(canvas, {
      type: 'line',
      data: { labels, datasets },
      options: {
        animation: false,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: datasets.length > 1, labels: { color: tx, boxWidth: 12 } },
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

  function renderOverview(el, feed, errMsg) {
    const st = feed.status || {};
    const cfg = st.config || {};
    const pf = st.portfolio || {};
    const rk = st.risk || {};
    const eq = st.exec_quality || {};
    const lat = st.latency || {};
    const cap0 = +(feed.initial_capital_usd || 300);
    const cs = feed.curve_stats || {};
    const freeUsdt = +(st.free_usdt || 0);
    const posVal = +(pf.totalCurrentValue || 0);
    const equity = freeUsdt + posVal;
    const pnlSince = cs.n_settled ? +(cs.pnl_u || 0) : (equity - cap0);
    const nav = cs.n_settled ? +(cs.nav || 1) : (cap0 > 0 ? equity / cap0 : 1);
    const winTxt = cs.n_settled ? `${cs.n_wins}/${cs.n_settled}（${cs.win_rate_pct}%）` : '暂无已结算';
    const dayPnl = +(rk.daily_pnl || 0);
    const dailyStop = +(cfg.daily_stop_usd || 150);
    const hbAge = ageS(st.t || feed.generated_at_utc);
    const m15 = st.markets?.['15m'] || {};
    const m5 = st.markets?.['5m'] || {};
    const decs = feed.decisions || [];
    const lastDec = decs[0] || {};
    const fills = feed.fills || [];
    const redeems = feed.redeems || [];
    const isLive = st.mode === 'LIVE';
    const bbo15Age = m15.bbo?.age_ms;
    const bbo5Age = m5.bbo?.age_ms;
    const spotAge = st.last_spot_age_ms;
    const errs = st.errors || {};
    const errCount = Object.keys(errs).length;

    const lights = [
      ['首尔执行器', hbAge == null ? 'n' : hbAge <= 120 ? 'g' : hbAge <= 300 ? 'y' : 'r',
        hbAge == null ? '未知' : hbAge <= 120 ? '运行中' : `滞后 ${fmtAge(hbAge)}`,
        `服务器：${feed.server || 'Seoul'} · 最近心跳 ${bjTime(st.t)}（北京）· 运行 ${Math.round((st.uptime_s || 0) / 60)} 分钟`],
      ['实盘开关', isLive ? 'g' : 'y', isLive ? 'LIVE 实盘' : 'SHADOW 影子',
        `strategy=${st.strategy || '—'} · exec=${st.exec_mode || '—'} · live_approved=${st.live_approved ? '是' : '否'} · 单笔 ${cfg.budget_usd ?? 5}U`],
      ['15m 盘口流', bbo15Age == null ? 'r' : bbo15Age <= 5000 ? 'g' : 'y',
        bbo15Age == null ? '无盘口' : `${m15.bbo.bid.toFixed(2)} / ${m15.bbo.ask.toFixed(2)}`,
        `15m 场次 ${m15.start || '—'} · K15=${m15.k ?? '—'} · 年龄 ${bbo15Age ?? '—'}ms`],
      ['5m 盘口流', bbo5Age == null ? 'y' : bbo5Age <= 5000 ? 'g' : 'y',
        bbo5Age == null ? '无双边' : `${m5.bbo.bid.toFixed(2)} / ${m5.bbo.ask.toFixed(2)}`,
        `5m 场次 ${m5.start || '—'} · K5=${m5.k ?? '—'} · 年龄 ${bbo5Age ?? '—'}ms`],
      ['币安现货流', spotAge == null ? 'r' : spotAge <= 90000 ? 'g' : 'y',
        spotAge == null ? '无数据' : `${st.spot_bars || 0} 根 1m`,
        `最近 1m 收盘到达 ${spotAge != null ? (spotAge / 1000).toFixed(1) + 's 前' : '—'}`],
      ['日止损护栏', rk.halted ? 'r' : Math.abs(Math.min(0, dayPnl)) > dailyStop * 0.7 ? 'y' : 'g',
        rk.halted ? '已锁定' : `${fmtU(dayPnl)} / -${dailyStop}U`,
        `当日开盘权益 ${rk.day_open_equity != null ? (+rk.day_open_equity).toFixed(2) + 'U' : '—'} · 当前 ${rk.last_equity != null ? (+rk.last_equity).toFixed(2) + 'U' : '—'}${rk.halt_reason ? ' · ' + rk.halt_reason : ''}`],
      ['自动赎回', errCount > 0 ? 'y' : 'g', `${redeems.length} 次记录`,
        `可用 BNB=${(+st.free_bnb || 0).toFixed(4)}（Predict.fun 0 gas）· 在途持仓 ${pf.activePositionsCount ?? 0} 个`],
    ];

    const sVal = lastDec.S ?? lastDec.spot_s;
    const k15 = m15.k ?? lastDec.K15 ?? lastDec.k15;
    const k5 = m5.k ?? lastDec.K5 ?? lastDec.k5;
    const d15bp = (sVal && k15) ? ((sVal - k15) / k15 * 10000) : null;
    const d5bp = (sVal && k5) ? ((sVal - k5) / k5 * 10000) : null;
    const curMin = Math.floor((Date.now() / 1000 % 900) / 60);
    const inWin = curMin >= 3 && curMin <= 10;
    const e2eP50 = lat.signal_to_ack_ms?.p50;
    const dNetMean = eq.mean_diff_net_vs_sim50_c;
    const dNetBps = (eq.n_filled && fills.length)
      ? fills.filter(f => f.diff_net_vs_sim50_dec_bps != null).reduce((a, f, _, arr) => a + f.diff_net_vs_sim50_dec_bps / arr.length, 0)
      : null;

    // Combined timeline (fills + redeems)
    const evs = [
      ...fills.map(f => ({
        t: f.t_utc,
        kind: '实盘成交',
        badge: f.status === 'FILLED' ? 'g' : 'y',
        msg: `${f.side} ${fmtNum(f.real_usdt, 2)}U @ ${fmtNum(f.real_px, 3)}（净 ${fmtNum(f.real_net_cost, 4)} · vs sim50 ${fmtC(f.diff_net_vs_sim50_dec_c, 2)}）· m=${f.m} · ${f.signal_to_ack_ms != null ? Math.round(f.signal_to_ack_ms) + 'ms' : '—'}`,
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
        <div class="lights" id="pf-lights">${lights.map(([k, c, v], i) => `<button type="button" class="light" data-i="${i}"><span class="dot ${c}"></span><div><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div></button>`).join('')}</div>
        <div class="note" id="pf-light-detail">${esc(activeDetail != null && lights[activeDetail] ? lights[activeDetail][3] : '点任意一项查看详情。')}</div>
      </div>

      <div class="card">
        <div class="tiles" style="margin:0">
          <div class="tile"><div class="k">钱包总权益</div><div class="v">${equity.toFixed(2)}U</div><div class="n">可用 ${freeUsdt.toFixed(2)}U · 在途 ${posVal.toFixed(2)}U</div></div>
          <div class="tile"><div class="k">已结算净值（按单）</div><div class="v">${nav.toFixed(4)}</div><div class="n">${fmtU(pnlSince)}（${fmtPct((nav - 1) * 100, 2)} · 本金 ${cap0}U）</div></div>
          <div class="tile"><div class="k">已结算胜率</div><div class="v">${cs.n_settled ? `${cs.win_rate_pct}%` : '—'}</div><div class="n">${esc(winTxt)} · 在途 ${cs.n_open ?? (pf.activePositionsCount ?? 0)} 笔</div></div>
          <div class="tile"><div class="k">今日盈亏</div><div class="v">${fmtU(dayPnl)}</div><div class="n">日止损 −${dailyStop}U</div></div>
          <div class="tile"><div class="k">真实 vs sim50 偏差</div><div class="v">${dNetMean != null ? fmtC(dNetMean, 2) : '—'}</div><div class="n">${dNetBps != null ? (dNetBps >= 0 ? '+' : '') + Math.round(dNetBps) + ' bps（负值=价格改善）' : '等待成交'}</div></div>
          <div class="tile"><div class="k">信号→确认中位延迟</div><div class="v">${e2eP50 != null ? Math.round(e2eP50) + 'ms' : '—'}</div><div class="n">模型 ${lat.model_compute_ms?.p50 != null ? lat.model_compute_ms.p50.toFixed(1) + 'ms' : '—'} · 报价 ${lat.quote_rtt_ms?.p50 != null ? Math.round(lat.quote_rtt_ms.p50) + 'ms' : '—'}</div></div>
        </div>
      </div>

      <div class="card">
        <div class="row"><h2 style="margin:0">当前 15m / 5m 场次实时博弈</h2><span class="badge ${inWin ? 'g' : ''}">${inWin ? `决策窗口 m=${curMin} / 14` : `等待窗口 m=${curMin} / 14（交易 m=3..10）`}</span></div>
        <div class="bar" style="margin:8px 0 14px"><i style="width:${Math.min(100, Math.max(4, ((curMin + 1) / 15) * 100)).toFixed(1)}%"></i></div>
        <div class="kv">
          <div><span>BTC 现价 (S)</span><b>${sVal ? (+sVal).toFixed(2) : '—'}</b></div>
          <div><span>15m 起价 (K15)</span><b>${k15 ? (+k15).toFixed(2) : '—'} ${d15bp != null ? `(${d15bp >= 0 ? '+' : ''}${d15bp.toFixed(1)}bp)` : ''}</b></div>
          <div><span>5m 起价 (K5)</span><b>${k5 ? (+k5).toFixed(2) : '—'} ${d5bp != null ? `(${d5bp >= 0 ? '+' : ''}${d5bp.toFixed(1)}bp)` : ''}</b></div>
          <div><span>15m 盘口 (Up)</span><b>${m15.bbo ? `${m15.bbo.bid.toFixed(2)} / ${m15.bbo.ask.toFixed(2)}` : '—'}</b></div>
          <div><span>5m 盘口 (Up)</span><b>${m5.bbo ? `${m5.bbo.bid.toFixed(2)} / ${m5.bbo.ask.toFixed(2)}` : '—'}</b></div>
          <div><span>最新决策时间</span><b>${lastDec.t ? bjTime(lastDec.t) : '—'} (m=${lastDec.m ?? '—'})</b></div>
          <div><span>M1 先验 / M4a 收缩</span><b>${lastDec.m1_up != null ? (+lastDec.m1_up).toFixed(3) : '—'} / ${lastDec.m4a_up != null ? (+lastDec.m4a_up).toFixed(3) : '—'}</b></div>
          <div><span>edge vs 2¢ 门槛</span><b>${lastDec.edge != null ? fmtC(lastDec.edge * 100, 2) : '—'} · ${lastDec.triggered ? '已触发下单' : esc(reasonLabels[lastDec.reason] || lastDec.reason || (lastDec.edge != null && lastDec.edge < 0.02 ? 'edge 不足 2¢' : '未触发'))}</b></div>
        </div>
        <div class="note">M4a_Shrink_BBO_2c_Hold · IOC 5U · Cap2¢ · 每场最多 1 笔 · 持有到期（不设 60s 止损）。5m 单边极端盘口（bid≥0.90 / ask≤0.10）自动启用中点回退估值。</div>
      </div>

      <div class="card">
        <h2>最近实盘事件（成交与自动赎回）</h2>
        <div class="scroll"><table>
          <tr><th>时间（北京）</th><th>类型</th><th>详情</th></tr>
          ${evs.length ? evs.map(e => `<tr><td>${bjTime(e.t)}</td><td><span class="badge ${e.badge}">${esc(e.kind)}</span></td><td style="text-align:left;white-space:normal">${esc(e.msg)}</td></tr>`).join('') : '<tr><td colspan="3" style="text-align:center;color:var(--muted)">暂无实盘成交或赎回事件</td></tr>'}
        </table></div>
      </div>
    `;
    el.querySelectorAll('#pf-lights button').forEach(btn => {
      btn.onclick = () => {
        activeDetail = +btn.dataset.i;
        const d = el.querySelector('#pf-light-detail');
        if (d) d.textContent = lights[activeDetail]?.[3] || '';
      };
    });
  }

  function renderLive(el, feed) {
    const cap0 = +(feed.initial_capital_usd || 300);
    const isPerTrade = feed.live_curve?.mode === 'per_trade';
    const ptsAll = (feed.live_curve?.points || []).filter(p => Number.isFinite(Date.parse(p[0])));
    const nowMs = Date.now();
    const pts = liveRange === '24h' ? ptsAll.filter((p, i) => i === 0 || Date.parse(p[0]) >= nowMs - 864e5)
      : liveRange === '7d' ? ptsAll.filter((p, i) => i === 0 || Date.parse(p[0]) >= nowMs - 7 * 864e5)
      : ptsAll;
    const cs = feed.curve_stats || {};
    const fills = feed.fills || [];
    const eq = feed.status?.exec_quality || {};
    const settleBadge = f => {
      if (f.outcome === 'WIN') return `<span class="badge g">WIN ${fmtU(f.trade_pnl_u, 2)}</span>`;
      if (f.outcome === 'LOSS') return `<span class="badge r">LOSS ${fmtU(f.trade_pnl_u, 2)}</span>`;
      if (f.outcome === 'OPEN') return '<span class="badge y">待结算</span>';
      return `<span class="badge">${esc(f.outcome || f.status || '—')}</span>`;
    };
    const subParts = [
      `上线 ${bjTime(feed.go_live_utc)}`,
      cs.n_settled != null ? `已结算 ${cs.n_settled} 笔（${cs.n_wins}胜${cs.n_losses}负${cs.win_rate_pct != null ? ` · 胜率 ${cs.win_rate_pct}%` : ''} · 待结算 ${cs.n_open || 0}）` : null,
      `净值 ${fmtNum(cs.nav ?? 1, 4)}`,
      `累计 ${fmtU(cs.pnl_u ?? 0)}`,
      `固定名义最大回撤 ${fmtU(cs.mdd_fixed_u ?? 0)}（${fmtPct(cs.mdd_fixed_pct ?? 0)}）`,
    ].filter(Boolean).join(' · ');

    el.innerHTML = `
      <div class="card">
        <div class="row">
          <div><h2 style="margin:0">实盘净值与盈亏（按单结算更新 · 300U 固定名义本金）</h2><div class="sub">${subParts}</div></div>
          <div class="seg" id="pf-lrange">
            <button type="button" data-r="24h" class="${liveRange === '24h' ? 'on' : ''}">24小时</button>
            <button type="button" data-r="7d" class="${liveRange === '7d' ? 'on' : ''}">7天</button>
            <button type="button" data-r="all" class="${liveRange === 'all' ? 'on' : ''}">全部</button>
          </div>
        </div>
        <div class="chart"><canvas id="pf-live-nav-plot"></canvas></div>
        <div class="chart small" style="margin-top:12px"><canvas id="pf-live-dd-plot"></canvas></div>
        <div class="note">每笔订单到期结算后更新一个净值点（消除盘中估值与赎回前跳动），净值 = 1 + 累计已结算盈亏 / ${cap0}U；回撤分母按初始本金 ${cap0}U 计算。</div>
      </div>

      <div class="card">
        <div class="row"><h2 style="margin:0">真实撮合 vs 50% L2 模拟滑点归因（fills_reconcile）</h2>
        <span class="sub">共 ${eq.n_filled || 0} 笔 · 均值 d_px ${fmtC(eq.mean_diff_px_vs_sim50_c)} · d_net ${fmtC(eq.mean_diff_net_vs_sim50_c)} · 漂移 ${fmtC(eq.mean_book_drift_exec_c)} · 撮合差 ${fmtC(eq.mean_diff_net_vs_sim50_arr_c)}</span></div>
        <div class="scroll"><table>
          <tr><th>时间（北京）</th><th>场次:m</th><th>方向</th><th>结算 / 盈亏</th><th>ask1</th><th>sim50 价/净</th><th>Quote 净</th><th>真实价/净</th><th>总偏差 ¢ (bps)</th><th>延迟漂移</th><th>撮合差</th><th>耗时</th></tr>
          ${fills.length ? fills.map(f => `<tr>
            <td>${bjTime(f.t_utc)}</td>
            <td>${f.market_start}:${f.m}</td>
            <td>${esc(f.side)}</td>
            <td>${settleBadge(f)}</td>
            <td>${fmtNum(f.ask1_dec, 2)}</td>
            <td>${fmtNum(f.sim50_dec_px, 3)} / ${fmtNum(f.sim50_dec_net, 4)}</td>
            <td>${fmtNum(f.quote_net_cost, 4)}</td>
            <td><b>${fmtNum(f.real_px, 3)}</b> / ${fmtNum(f.real_net_cost, 4)}</td>
            <td>${fmtC(f.diff_net_vs_sim50_dec_c, 2)} ${f.diff_net_vs_sim50_dec_bps != null ? `(${f.diff_net_vs_sim50_dec_bps >= 0 ? '+' : ''}${Math.round(f.diff_net_vs_sim50_dec_bps)})` : ''}</td>
            <td>${fmtC(f.book_drift_exec_c, 2)}</td>
            <td>${fmtC(f.diff_net_vs_sim50_arr_c, 2)}</td>
            <td>${f.signal_to_ack_ms != null ? Math.round(f.signal_to_ack_ms) + 'ms' : '—'}</td>
          </tr>`).join('') : '<tr><td colspan="12" style="text-align:center;color:var(--muted)">暂无成交归因记录</td></tr>'}
        </table></div>
        <div class="note">负值（如 −1.00¢）表示实盘成交优于 50% L2 模拟假设。总偏差 = 延迟盘口漂移（drift）+ 到达时撮合模型差（arr_err）。</div>
      </div>
    `;

    el.querySelectorAll('#pf-lrange button').forEach(b => {
      b.onclick = () => { liveRange = b.dataset.r; renderLive(el, feed); };
    });

    if (pts.length) {
      const labels = pts.map(p => (isPerTrade && p[8] != null) ? (p[8] === 0 ? '起点' : `#${p[8]} ${bjShort(p[0]).slice(0, 5)}`) : bjTime(p[0]));
      const navIdx = isPerTrade ? 2 : 4;
      const navData = pts.map(p => +p[navIdx]);
      let peak = cap0;
      const ddFixed = pts.map(p => {
        const eqv = +p[1];
        peak = Math.max(peak, eqv);
        return ((eqv - peak) / cap0) * 100.0;
      });
      charts.liveNav = makeLineChart(
        el.querySelector('#pf-live-nav-plot'),
        labels,
        [{
          label: '已结算净值',
          data: navData,
          borderColor: cssVar('--long') || '#1baf7a',
          backgroundColor: cssVar('--long') || '#1baf7a',
          borderWidth: 2,
          pointRadius: pts.length <= 60 ? 3.5 : 1.5,
          pointHoverRadius: 5,
        }],
        {
          tooltipFmt: c => {
            const p = pts[c.dataIndex];
            if (isPerTrade && p[8] > 0) {
              return `#${p[8]} ${p[6]} ${p[5]} ${fmtU(p[4], 2)} → 权益 ${(+p[1]).toFixed(2)}U（净值 ${(+p[2]).toFixed(4)}）`;
            }
            return `净值 ${(+c.raw).toFixed(4)}（${(+p[1]).toFixed(2)}U）`;
          },
        }
      );
      charts.liveDd = makeLineChart(
        el.querySelector('#pf-live-dd-plot'),
        labels,
        [{
          label: '固定名义回撤 (%)',
          data: ddFixed,
          borderColor: cssVar('--dd') || '#e34948',
          backgroundColor: (cssVar('--dd') || '#e34948') + '22',
          fill: 'origin',
          borderWidth: 1.5,
          pointRadius: pts.length <= 60 ? 2.5 : 0,
        }],
        { yMax: 0, yTick: v => v + '%', tooltipFmt: c => `回撤 ${(+c.raw).toFixed(2)}%` }
      );
    }
  }

  function renderModel(el, feed) {
    const m = feed.model_ref;
    if (!m) {
      el.innerHTML = '<div class="card"><h2>模型参考</h2><div class="note">暂无 model_ref.json 数据。</div></div>';
      return;
    }
    const bm = m.backtest_metrics || {};
    const bd = m.backtest_daily || [];
    const monthly = m.backtest_monthly_pct || {};
    const strats = m.paper_strategies || [];

    const metricCard = (label, x) => x ? `
      <div class="tile"><div class="k">${esc(label)}（${x.days}天）</div><div class="v">${fmtPct(x.ret_pct, 1)}</div>
      <div class="n">${fmtU(x.pnl_u, 1)} · 年化 ${fmtPct(x.ann_ret_pct, 0)} · 夏普 ${x.sharpe} · MDD ${fmtPct(x.mdd_pct, 1)}</div></div>` : '';

    el.innerHTML = `
      <div class="card">
        <div class="row"><h2 style="margin:0">${esc(m.strategy_name)} · 106 天冻结回测（1000ms）</h2><span class="sub">${esc(m.backtest_window)}</span></div>
        <div class="note" style="margin-top:0;margin-bottom:12px">${esc(m.sizing_label)}</div>
        <div class="tiles" style="margin:0 0 14px">
          ${metricCard('IS 样本内', bm.IS)}
          ${metricCard('FWD 样本外', bm.FWD)}
          ${metricCard('全样本合计', bm.ALL)}
        </div>
        <div class="chart"><canvas id="pf-bt-plot"></canvas></div>
        <div class="note">按 300U 初始本金固定名义累计净值（1 + 累计盈亏 / 300U）；IS = 09-01 ~ 10-22，FWD = 10-23 ~ 12-15（严禁据此重拟合）。</div>
      </div>

      <div class="card">
        <h2>回测月度收益（固定名义占 300U 本金）</h2>
        <div class="scroll"><table>
          <tr>${Object.keys(monthly).map(k => `<th>${esc(k)}</th>`).join('')}</tr>
          <tr>${Object.values(monthly).map(v => `<td><b>${fmtPct(v, 1)}</b></td>`).join('')}</tr>
        </table></div>
      </div>

      <div class="card">
        <h2>真实 L2 盘口多策略纸面排行榜（IOC20 · 1000ms）</h2>
        <div class="scroll"><table>
          <tr><th>策略</th><th>来源</th><th>结算</th><th>成交</th><th>止损</th><th>净盈亏</th><th>单笔</th><th>ROI</th><th>成交率</th><th>滑点</th><th>MDD</th></tr>
          ${strats.map(s => `<tr>
            <td><b>${esc(s.strategy)}</b></td>
            <td><span class="badge ${s.source === 'local_v2_live_l2' ? 'g' : ''}">${s.source === 'local_v2_live_l2' ? '本地L2' : 'AFML回放'}</span></td>
            <td>${s.settled}</td>
            <td>${s.filled}</td>
            <td>${s.stopped}</td>
            <td>${fmtU(s.net, 2)}</td>
            <td>${fmtU(s.per_filled, 2)}</td>
            <td>${fmtPct(s.roi_pct, 2)}</td>
            <td>${fmtNum(s.fill_pct, 1)}%</td>
            <td>${s.avg_slip_c != null ? fmtC(s.avg_slip_c, 3) : '—'}</td>
            <td>${fmtU(s.mdd, 2)}</td>
          </tr>`).join('')}
        </table></div>
        <div class="note">注：排行榜口径为真实 Predict.fun L2 盘口 20U 单笔模拟（实盘当前使用 5U 单笔 = 0.25× 缩放）。</div>
      </div>
    `;

    if (bd.length) {
      charts.bt = makeLineChart(
        el.querySelector('#pf-bt-plot'),
        bd.map(r => r[2] || dayLabel(r[0])),
        [{ label: 'M4a_Hold 固定名义净值', data: bd.map(r => r[1]), borderColor: cssVar('--nav') || '#2a78d6', borderWidth: 2, pointRadius: 0 }],
        { tooltipFmt: c => `净值 ${(+c.raw).toFixed(4)}（${bd[c.dataIndex][4]} · ${fmtU(bd[c.dataIndex][5], 2)}）` }
      );
    }
  }

  function renderExec(el, feed) {
    const decs = feed.decisions || [];
    const lat = feed.status?.latency || {};
    const latKeys = Object.keys(lat);

    el.innerHTML = `
      <div class="card">
        <h2>首尔全链路延迟分位（ms）</h2>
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
          <tr><th>时间（北京）</th><th>m</th><th>S</th><th>K15</th><th>bid/ask</th><th>mid5</th><th>M4a</th><th>edge</th><th>cap</th><th>状态</th></tr>
          ${decs.length ? decs.map(d => {
            const trig = !!d.triggered || d.reason === 'triggered' || d.reason === 'shadow_signal';
            const k15d = d.K15 ?? d.k15;
            const m5Tag = d.mid5_src && d.mid5_src !== 'two_sided' ? ' *' : '';
            const lbl = trig ? '已触发' : (reasonLabels[d.reason] || d.reason || (d.edge != null && d.edge < 0.02 ? 'edge<2¢' : '未触发'));
            return `<tr>
              <td>${bjTime(d.t)}</td>
              <td>${d.m ?? '—'}</td>
              <td>${d.S != null ? (+d.S).toFixed(1) : '—'}</td>
              <td>${k15d != null ? (+k15d).toFixed(1) : '—'}</td>
              <td>${d.bid15 != null && d.ask15 != null ? `${(+d.bid15).toFixed(2)}/${(+d.ask15).toFixed(2)}` : '—'}</td>
              <td title="${esc(d.mid5_src || '')}">${d.mid5 != null ? (+d.mid5).toFixed(3) + m5Tag : '—'}</td>
              <td>${d.m4a_up != null ? (+d.m4a_up).toFixed(3) : '—'}</td>
              <td>${d.edge != null ? fmtC(d.edge * 100, 2) : '—'}</td>
              <td>${d.cap != null ? (+d.cap).toFixed(2) : '—'}</td>
              <td><span class="badge ${trig ? 'g' : ''}">${esc(lbl)}</span></td>
            </tr>`;
          }).join('') : '<tr><td colspan="10" style="text-align:center;color:var(--muted)">暂无决策记录</td></tr>'}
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
        <h2>300U 资金与仓位约束</h2>
        <div class="kv">
          <div><span>初始本金</span><b>${cap0.toFixed(2)}U</b></div>
          <div><span>当前总权益</span><b>${equity.toFixed(2)}U</b></div>
          <div><span>可用 USDT</span><b>${freeUsdt.toFixed(2)}U</b></div>
          <div><span>在途持仓估值</span><b>${posVal.toFixed(2)}U（${lockPct.toFixed(1)}%）</b></div>
          <div><span>单笔下单 / 硬顶</span><b>${cfg.budget_usd ?? 5}U / ${cfg.max_order_usd ?? 10}U</b></div>
          <div><span>每 15m 场次上限</span><b>${cfg.max_per_15m ?? 1} 笔</b></div>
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

  window.PFView = {
    destroy: destroyCharts,
    render(tab, feed, errMsg) {
      const el = document.getElementById('pf-app');
      if (!el) return;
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
    },
    accountSummary(feed) {
      if (!feed?.status) return null;
      const st = feed.status;
      const cap0 = +(feed.initial_capital_usd || 300);
      const freeUsdt = +(st.free_usdt || 0);
      const posVal = +(st.portfolio?.totalCurrentValue || 0);
      const equity = freeUsdt + posVal;
      const dayPnl = +(st.risk?.daily_pnl || 0);
      const sincePnl = equity - cap0;
      const age = ageS(feed.generated_at_utc);
      return {
        capital_u: cap0,
        equity_u: equity,
        free_usdt: freeUsdt,
        pos_val_u: posVal,
        pnl_today_u: dayPnl,
        pnl_since_u: sincePnl,
        ret_pct: cap0 > 0 ? sincePnl / cap0 : 0,
        daily_stop_usd: +(st.config?.daily_stop_usd || 150),
        halted: !!st.risk?.halted,
        mode: st.mode || 'SHADOW',
        stale: age == null || age > 300,
        age_s: age,
      };
    },
  };
})();
