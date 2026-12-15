/* =============================================================
   PIMS 架构设计评审 — 交互逻辑（原生 JS，无构建、无 CDN）
   ============================================================= */
(function () {
  'use strict';

  const KEY = 'pims-design-review/v1';
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------------- state ---------------- */
  let state = null;

  function defaultState() {
    return {
      version: 'v1',
      createdAt: new Date().toISOString(),
      meta: {
        author: '',
        docTheme: 'light',
        view: 'overview',
        selected: 'root',
        filter: 'all',
        search: '',
        collapsed: [],
        updatedAt: new Date().toISOString(),
      },
      tree: clone(DESIGN.tree),
      notes: [], // 全局备注
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const s = JSON.parse(raw);
      if (!s || s.version !== 'v1' || !Array.isArray(s.tree)) return defaultState();
      s.meta = Object.assign(defaultState().meta, s.meta || {});
      s.notes = s.notes || [];
      return s;
    } catch (e) {
      return defaultState();
    }
  }

  let saveTimer = null;
  function save() {
    state.meta.updatedAt = new Date().toISOString();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 容量溢出忽略 */ }
    }, 250);
  }

  /* ---------------- helpers ---------------- */
  const esc = (s) =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function walk(nodes, cb, parents) {
    parents = parents || [];
    nodes.forEach((n) => {
      cb(n, parents);
      if (n.children && n.children.length) walk(n.children, cb, parents.concat([n]));
    });
  }
  function flat() {
    const out = [];
    walk(state.tree, (n, p) => out.push({ node: n, parents: p }));
    return out;
  }
  function byId(id) {
    let found = null;
    walk(state.tree, (n) => { if (n.id === id) found = n; });
    return found;
  }
  function chainOf(id) {
    let chain = null;
    walk(state.tree, (n, p) => { if (n.id === id) chain = p.concat([n]); });
    return chain || [];
  }
  function setPath(obj, path, val) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur[parts[i]];
      if (!cur) return;
    }
    cur[parts[parts.length - 1]] = val;
  }
  const status = (n) => n.status || 'pending';

  function stats() {
    const list = flat().filter((x) => x.node.review !== false);
    const c = { pending: 0, ok: 0, revise: 0, discuss: 0, na: 0, total: list.length };
    list.forEach((x) => { c[status(x.node)] = (c[status(x.node)] || 0) + 1; });
    c.pct = c.total ? Math.round((c.ok / c.total) * 100) : 0;
    // 问题
    let qTotal = 0, qOpen = 0;
    walk(state.tree, (n) => {
      (n.questions || []).forEach((q) => {
        qTotal++;
        if ((q.status || 'pending') === 'pending') qOpen++;
      });
    });
    c.qTotal = qTotal; c.qOpen = qOpen;
    return c;
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('on'), 1900);
  }

  /* ---------------- icons / palette ---------------- */
  const PALETTE = ['#2563eb', '#0ea5e9', '#0f766e', '#c2410c', '#7c3aed', '#db2777'];
  const PALETTE_CB = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00'];

  /* ---------------- tree ---------------- */
  function matches(node, q) {
    if (!q) return true;
    const hay = [
      node.name, node.title, node.role,
      (node.params || []).map((p) => p.key + ' ' + p.value + ' ' + (p.note || '')).join(' '),
      (node.questions || []).map((x) => x.q + ' ' + (x.answer || '')).join(' '),
      (node.functions || []).map((f) => f.name + ' ' + f.desc).join(' '),
      (node.candidates || []).map((c) => c.name + ' ' + c.desc).join(' '),
    ].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }

  function visibleSet() {
    const f = state.meta.filter, q = (state.meta.search || '').trim().toLowerCase();
    if (f === 'all' && !q) return null; // 全部可见
    const vis = new Set();
    walk(state.tree, (n, parents) => {
      const okFilter = f === 'all' || status(n) === f;
      const okSearch = matches(n, q);
      if (okFilter && okSearch) {
        vis.add(n.id);
        parents.forEach((p) => vis.add(p.id));
      }
    });
    return vis;
  }

  function renderTree() {
    const vis = visibleSet();
    const collapsed = new Set(state.meta.collapsed);
    const sel = state.meta.selected;

    function build(nodes, depth) {
      let html = '';
      nodes.forEach((n) => {
        if (vis && !vis.has(n.id)) return;
        const hasKids = n.children && n.children.length;
        const isOpen = !!vis || !collapsed.has(n.id);
        const st = status(n);
        html += '<li>';
        html += '<div class="tnode' + (n.id === sel ? ' sel' : '') + '">';
        html += '<button class="caret' + (hasKids ? (isOpen ? ' open' : '') : ' leaf') +
          '" data-act="fold" data-id="' + n.id + '">▶</button>';
        html += '<button class="tlabel" data-act="select" data-id="' + n.id + '" title="' + esc(n.title || n.name) + '">';
        html += '<span class="dot ' + STATUS[st].cls + '"></span>';
        html += '<span class="nm">' + esc(n.name) + '</span>';
        if (n.unit) html += '<span class="un">U' + n.unit + '</span>';
        html += '</button></div>';
        if (hasKids && isOpen) html += '<ul>' + build(n.children, depth + 1) + '</ul>';
        html += '</li>';
      });
      return html;
    }
    document.getElementById('tree').innerHTML = build(state.tree, 0);
  }

  /* ---------------- header widgets ---------------- */
  function renderProgress() {
    const s = stats();
    const deg = s.pct * 3.6;
    document.getElementById('donut').style.background =
      'conic-gradient(var(--ok) ' + deg + 'deg, var(--border) ' + deg + 'deg)';
    document.getElementById('donutPct').textContent = s.pct + '%';
    document.getElementById('progLabel').textContent = s.ok + ' / ' + s.total + ' 已确认';
    document.getElementById('progSub').textContent =
      '待确认 ' + (s.pending + s.revise + s.discuss) + ' · 疑问 ' + s.qOpen;
  }

  /* ---------------- main render ---------------- */
  function render() {
    renderTree();
    renderProgress();
    if (state.meta.view === 'overview') renderOverview();
    else renderDetail();
  }

  function crumb(node) {
    const chain = chainOf(node.id);
    return '<div class="crumb">' + chain.map((n, i) =>
      (i ? '<i>/</i>' : '') +
      '<button data-act="select" data-id="' + n.id + '">' + esc(n.name.replace(/\/$/, '')) + '</button>'
    ).join('') + '</div>';
  }

  function roleBlock(node) {
    return '<div class="card">' +
      '<div class="section-h"><h3>职责定位</h3><span class="hint">可直接编辑</span></div>' +
      '<textarea class="editbox" data-edit="role" rows="3">' + esc(node.role || '') + '</textarea>' +
      '</div>';
  }

  function planBlock(node) {
    const p = node.plan;
    const opts = p.options.map((o) => {
      const sel = p.chosen === o.id;
      return '<button class="plan' + (sel ? ' sel' : '') + '" data-act="plan" data-id="' + node.id + '" data-v="' + o.id + '">' +
        '<div class="phead"><span class="pid">' + o.id + '</span>' +
        '<span class="pname">' + esc(o.name) + '</span>' +
        (o.tag ? '<span class="rec">' + esc(o.tag) + '</span>' : '') + '</div>' +
        '<div class="pdesc">' + o.desc + '</div>' +
        (o.pros.length ? '<div class="pros"><b>优点</b><span>' + o.pros.map(esc).join('；') + '</span></div>' : '') +
        (o.cons.length ? '<div class="cons"><b>代价</b><span>' + o.cons.map(esc).join('；') + '</span></div>' : '') +
        '</button>';
    }).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>方案选择</h3><span class="tag">必须核对</span>' +
      '<span class="hint">当前：方案 ' + esc(p.chosen) + '（点击卡片切换）</span></div>' +
      '<div class="plans">' + opts + '</div>' +
      '<div class="fieldrow" style="grid-template-columns:88px 1fr">' +
      '<label>修正意见</label>' +
      '<textarea class="cellin" data-edit="plan.note" rows="2" placeholder="例如：方案 B 太慢，但可作为低置信度谱的兜底；请补充切换阈值">' +
      esc(p.note || '') + '</textarea></div>' +
      '</div>';
  }

  function paramsBlock(node) {
    const rows = (node.params || []).map((p, i) =>
      '<tr>' +
      '<td class="k"><input class="cellin" data-edit="params.' + i + '.key" value="' + esc(p.key) + '"></td>' +
      '<td class="v"><input class="cellin mono" data-edit="params.' + i + '.value" value="' + esc(p.value) + '"></td>' +
      '<td class="n"><input class="cellin" data-edit="params.' + i + '.note" value="' + esc(p.note || '') + '"></td>' +
      '<td style="width:26px"><button class="del" data-act="param-del" data-id="' + node.id + '" data-i="' + i + '" title="删除">×</button></td>' +
      '</tr>'
    ).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>关键参数</h3><span class="hint">点任意单元格即可修改</span></div>' +
      '<table class="grid"><thead><tr><th>参数</th><th>取值</th><th>说明 / 待确认点</th><th></th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' +
      '<div style="margin-top:8px"><button class="btn" data-act="param-add" data-id="' + node.id + '">+ 新增参数</button></div>' +
      '</div>';
  }

  function fnBlock(node) {
    const rows = (node.functions || []).map((f, i) =>
      '<div class="fnrow">' +
      '<input class="cellin mono fname" data-edit="functions.' + i + '.name" value="' + esc(f.name) + '">' +
      '<input class="cellin fdesc" data-edit="functions.' + i + '.desc" value="' + esc(f.desc) + '">' +
      '<div class="tri" data-i="' + i + '">' +
      '<button class="' + (f.decision === 'keep' ? 'on keep' : 'none') + '" data-act="fn" data-id="' + node.id + '" data-i="' + i + '" data-v="keep">保留</button>' +
      '<button class="' + (f.decision === 'add' ? 'on add' : 'none') + '" data-act="fn" data-id="' + node.id + '" data-i="' + i + '" data-v="add">新增</button>' +
      '<button class="' + (f.decision === 'drop' ? 'on drop' : 'none') + '" data-act="fn" data-id="' + node.id + '" data-i="' + i + '" data-v="drop">删除</button>' +
      '</div>' +
      '<button class="del" data-act="fn-del" data-id="' + node.id + '" data-i="' + i + '">×</button>' +
      '</div>'
    ).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>函数清单</h3><span class="hint">确认要暴露哪些函数</span></div>' +
      rows +
      '<div style="margin-top:8px"><button class="btn" data-act="fn-add" data-id="' + node.id + '">+ 新增函数</button></div>' +
      '</div>';
  }

  function necessityBlock(node) {
    const lv = node.necessity || { level: '', alt: '', note: '' };
    const b = (v, t, cls) =>
      '<button class="' + (lv.level === v ? 'on ' + cls : '') + '" data-act="nec" data-id="' + node.id + '" data-v="' + v + '">' + t + '</button>';
    return '<div class="card">' +
      '<div class="section-h"><h3>这个工具 V1 是否必需</h3><span class="tag">必须核对</span></div>' +
      '<div class="nec">' + b('required', '必需（V1 就要有）', 'required') +
      b('optional', '可选（可延后）', 'optional') + b('drop', '不需要 / 删除', 'drop') + '</div>' +
      '<div class="fieldrow"><label>替代方案</label>' +
      '<input class="cellin" data-edit="necessity.alt" value="' + esc(lv.alt || '') + '" placeholder="例如：用 xxx 替代，或先只做薄封装"></div>' +
      '<div class="fieldrow"><label>备注</label>' +
      '<input class="cellin" data-edit="necessity.note" value="' + esc(lv.note || '') + '" placeholder="成本、依赖、风险"></div>' +
      '</div>';
  }

  function candidateBlock(node) {
    const rows = node.candidates.map((c) => {
      const lv = c.level || '';
      const b = (v, t, cls) =>
        '<button class="' + (lv === v ? 'on ' + cls : '') + '" data-act="cand" data-id="' + node.id + '" data-cid="' + c.id + '" data-v="' + v + '">' + t + '</button>';
      return '<div class="candrow">' +
        '<div class="cn">' + esc(c.name) + '</div>' +
        '<div class="cd">' + esc(c.desc) + '</div>' +
        '<div class="tri"><button class="' + (lv === 'required' ? 'on keep' : 'none') + '" data-act="cand" data-id="' + node.id + '" data-cid="' + c.id + '" data-v="required">必需</button>' +
        '<button class="' + (lv === 'optional' ? 'on add' : 'none') + '" data-act="cand" data-id="' + node.id + '" data-cid="' + c.id + '" data-v="optional">可选</button>' +
        '<button class="' + (lv === 'drop' ? 'on drop' : 'none') + '" data-act="cand" data-id="' + node.id + '" data-cid="' + c.id + '" data-v="drop">不要</button></div>' +
        '<div class="cm"><input class="cellin" data-edit="candidates.__IDX__.note" value="' + esc(c.note || '') + '" placeholder="备注"></div>' +
        '</div>';
    }).map((h, i) => h.replace('__IDX__', i)).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>候选补充工具</h3><span class="hint">勾选真正需要的，其余删掉</span></div>' +
      '<div class="cand">' + rows + '</div>' +
      '<div style="margin-top:9px"><button class="btn" data-act="cand-add" data-id="' + node.id + '">+ 自定义工具</button></div>' +
      '</div>';
  }

  function checklistBlock(node) {
    const rows = (node.checklist || []).map((c, i) =>
      '<button class="check' + (c.on ? ' on' : '') + '" data-act="check" data-id="' + node.id + '" data-i="' + i + '">' +
      '<span class="box">' + (c.on ? '✓' : '') + '</span>' +
      '<span class="ck-txt">' + esc(c.text) +
      (c.note ? '<span class="ck-note">' + esc(c.note) + '</span>' : '') + '</span></button>'
    ).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>功能清单</h3><span class="hint">勾选 V1 必须要有的项</span></div>' +
      '<div class="checks">' + rows + '</div>' +
      '</div>';
  }

  /* ---- 样式面板 ---- */
  function styleBlock(node) {
    const st = node.style;
    if (!st) return '';
    let html = '<div class="card"><div class="section-h"><h3>界面样式</h3><span class="tag">必须核对</span>' +
      '<span class="hint">改动即时反映到下方预览</span></div><div class="stylegrid">';

    Object.keys(STYLE_OPTIONS).forEach((g) => {
      const def = STYLE_OPTIONS[g];
      if (def.options) {
        html += '<div class="optgroup"><div class="olabel">' + def.label + '</div><div class="pills">';
        def.options.forEach((o) => {
          const on = st[g] === o.v;
          if (g === 'accent') {
            html += '<button class="sw' + (on ? ' on' : '') + '" style="background:' + o.v + '" title="' +
              esc(o.t + ' — ' + o.d) + '" data-act="style" data-id="' + node.id + '" data-g="' + g + '" data-v="' + o.v + '"></button>';
          } else {
            html += '<button class="pill' + (on ? ' on' : '') + '" data-act="style" data-id="' + node.id +
              '" data-g="' + g + '" data-v="' + o.v + '">' + o.t + '<small>' + o.d + '</small></button>';
          }
        });
        html += '</div></div>';
      } else {
        html += '<div class="optgroup"><div class="olabel">' + def.label +
          ' <b style="color:var(--text)">' + st[g] + '</b></div>' +
          '<input type="range" min="' + def.min + '" max="' + def.max + '" step="' + def.step +
          '" value="' + st[g] + '" data-range="' + g + '" data-id="' + node.id + '"></div>';
      }
    });
    html += '</div>' + previewBlock(st) + '</div>';
    return html;
  }

  function spectrumSVG(st) {
    const W = 420, H = 132, pl = 30, pr = 10, pt = 10, pb = 20;
    const x0 = 10, x1 = 80;
    const peaks = [
      { mz: 18, a: 0.42, s: 0.42 }, { mz: 28, a: 0.72, s: 0.40 }, { mz: 32, a: 0.55, s: 0.38 },
      { mz: 41, a: 0.34, s: 0.36 }, { mz: 42, a: 0.88, s: 0.36 }, { mz: 56, a: 0.62, s: 0.40 },
      { mz: 58, a: 1.00, s: 0.38 }, { mz: 58.6, a: 0.30, s: 0.30 }, { mz: 70, a: 0.20, s: 0.42 },
    ];
    const N = 260;
    const g = (x, c, s) => Math.exp(-0.5 * Math.pow((x - c) / s, 2));
    const total = [];
    for (let i = 0; i <= N; i++) {
      const x = x0 + (x1 - x0) * (i / N) * 1.06;
      let y = 0.02 + 0.012 * Math.sin(i * 1.7);
      peaks.forEach((p) => { y += p.a * g(x, p.mz, p.s); });
      total.push([x, Math.min(1, y)]);
    }
    const px = (x) => pl + ((x - x0) / (x1 - x0)) * (W - pl - pr);
    const py = (y) => H - pb - y * (H - pt - pb);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" preserveAspectRatio="none" style="display:block">';
    // 网格
    for (let k = 0; k <= 4; k++) {
      const y = py(k / 4);
      svg += '<line x1="' + pl + '" y1="' + y + '" x2="' + (W - pr) + '" y2="' + y + '" stroke="currentColor" stroke-opacity="0.09" stroke-width="1"/>';
    }
    svg += '<line x1="' + pl + '" y1="' + (H - pb) + '" x2="' + (W - pr) + '" y2="' + (H - pb) + '" stroke="currentColor" stroke-opacity="0.35" stroke-width="1"/>';
    for (let mz = 20; mz <= 70; mz += 10) {
      const x = px(mz);
      svg += '<line x1="' + x + '" y1="' + (H - pb) + '" x2="' + x + '" y2="' + (H - pb + 4) + '" stroke="currentColor" stroke-opacity="0.35"/>';
      svg += '<text x="' + x + '" y="' + (H - pb + 14) + '" font-size="8" fill="currentColor" fill-opacity="0.45" text-anchor="middle">' + mz + '</text>';
    }
    if (st.spectrum === 'single') {
      const d = total.map((p, i) => (i ? 'L' : 'M') + px(p[0]).toFixed(1) + ' ' + py(p[1]).toFixed(1)).join(' ');
      svg += '<path d="' + d + '" fill="none" stroke="' + st.accent + '" stroke-width="1.6" stroke-linejoin="round"/>';
    } else {
      const pal = st.spectrum === 'cb' ? PALETTE_CB : PALETTE;
      peaks.forEach((p, idx) => {
        let d = '';
        for (let i = 0; i <= 60; i++) {
          const x = p.mz - 2 + (4 * i) / 60;
          const y = 0.015 + p.a * g(x, p.mz, p.s);
          d += (i ? 'L' : 'M') + px(x).toFixed(1) + ' ' + py(y).toFixed(1);
        }
        const col = pal[idx % pal.length];
        svg += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.4" stroke-linejoin="round" stroke-opacity="0.95"/>';
      });
    }
    svg += '</svg>';
    return svg;
  }

  function previewBlock(st) {
    const density = st.density;
    const navItems = ['实验设计', '数据处理', '鉴定定量', '工具'];
    const nav = '<div class="pv-nav"><div class="pv-brand">PIMS</div>' +
      navItems.map((t, i) => '<div class="it' + (i === 1 ? ' on' : '') + '">' + t + '</div>').join('') + '</div>';

    const legend = st.spectrum === 'single'
      ? '<div class="pv-legend"><span><i style="background:' + st.accent + '"></i>总谱</span></div>'
      : '<div class="pv-legend">' + ['C₄H₁₀', 'C₃H₆', 'C₂H₄', 'CH₄'].map((t, i) =>
        '<span><i style="background:' + (st.spectrum === 'cb' ? PALETTE_CB : PALETTE)[i] + '"></i>' + t + '</span>').join('') + '</div>';

    return '<div class="pv-wrap"><div class="pv" data-theme="' + st.theme + '" data-nav="' + st.nav +
      '" data-density="' + density + '" data-font="' + st.font +
      '" style="--pv-accent:' + st.accent + ';--pv-r:' + st.radius + 'px">' +
      nav +
      '<div class="pv-body">' +
        '<div class="pv-top"><span class="pv-title">数据处理</span><span class="pv-badge">run 20241214-0931</span>' +
          '<span style="margin-left:auto"></span><span class="pv-btn sec">导入</span><span class="pv-btn">一键运行</span></div>' +
        '<div class="pv-row"><span class="pv-field">数据目录 ▾</span><span class="pv-field">能量 10.6 eV ▾</span>' +
          '<span class="pv-field">校准 ▾</span></div>' +
        '<div class="pv-split">' +
          '<div class="pv-chart">' + spectrumSVG(st) + legend + '</div>' +
          '<div class="pv-side">' +
            '<div style="font-weight:600;font-size:.78em;opacity:.7">步骤进度</div>' +
            '<div class="pv-bar"><span></span></div>' +
            '<table class="pv-table"><tr><th>物种</th><th>x</th></tr>' +
            '<tr><td>C₄H₁₀</td><td>0.83</td></tr><tr><td>C₂H₄</td><td>0.06</td></tr>' +
            '<tr><td>C₃H₆</td><td>0.05</td></tr><tr><td>CH₄</td><td>0.04</td></tr></table>' +
            '<div class="pv-caption">图表：' + (st.chart === 'plotly' ? 'Plotly 交互' : st.chart === 'echarts' ? 'ECharts' : 'matplotlib 静态') + ' · 谱图：' +
            (st.spectrum === 'single' ? '单色' : st.spectrum === 'cb' ? '色盲友好' : '按物种') + '</div>' +
          '</div>' +
        '</div>' +
      '</div></div></div>';
  }

  /* ---- questions / notes ---- */
  function questionsBlock(node) {
    const qs = node.questions || [];
    const rows = qs.map((q, i) => {
      const st = q.status || 'pending';
      const mini = (v, t, cls) =>
        '<button class="mini' + (st === v ? ' on ' + cls : '') + '" data-act="q" data-id="' + node.id +
        '" data-i="' + i + '" data-v="' + v + '">' + t + '</button>';
      return '<div class="q s-' + st + '" data-i="' + i + '">' +
        '<div class="qtext"><span class="qn">Q' + (i + 1) + '</span><span>' + esc(q.q) + '</span></div>' +
        '<div class="qacts">' + mini('pending', '待确认', 'pending') + mini('ok', '已确认', 'ok') + mini('na', '不适用', 'na') +
        '<button class="mini" style="border-style:dashed" data-act="q-del" data-id="' + node.id + '" data-i="' + i + '">删除</button></div>' +
        '<textarea class="qans" rows="2" data-edit="questions.' + i + '.answer" placeholder="答复 / 结论（可留空）">' + esc(q.answer || '') + '</textarea>' +
        '</div>';
    }).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>待核对问题</h3><span class="tag">必须核对</span>' +
      '<span class="hint">' + qs.filter((q) => (q.status || 'pending') === 'pending').length + ' / ' + qs.length + ' 待答复</span></div>' +
      (qs.length ? '<div class="qlist">' + rows + '</div>' : '<div class="empty">暂无问题，点下方按钮添加</div>') +
      '<div style="margin-top:10px"><button class="btn" data-act="q-add" data-id="' + node.id + '">+ 新增问题</button></div>' +
      '</div>';
  }

  function notesBlock(node) {
    const ns = node.notes || [];
    const rows = ns.map((n, i) =>
      '<div class="note"><div class="note-h"><b>' + esc(n.author || '匿名') + '</b><span>' + esc(n.time || '') +
      '</span><span style="margin-left:auto"><button class="del" style="opacity:1" data-act="note-del" data-id="' + node.id + '" data-i="' + i + '">×</button></span></div>' +
      '<p>' + esc(n.text) + '</p></div>'
    ).join('');
    return '<div class="card">' +
      '<div class="section-h"><h3>讨论备注</h3><span class="hint">自由记录意见，导出纪要会带上</span></div>' +
      (ns.length ? '<div class="notes">' + rows + '</div>' : '') +
      '<div class="note-form">' +
      '<textarea id="noteText" rows="2" placeholder="写一条意见…（⌘/Ctrl + Enter 提交）"></textarea>' +
      '<button class="btn primary" data-act="note-add" data-id="' + node.id + '">添加</button>' +
      '</div></div>';
  }

  /* ---------------- detail ---------------- */
  function renderDetail() {
    const node = byId(state.meta.selected) || state.tree[0];
    if (!node) return;
    const st = status(node);
    let html = '<div class="page">';
    html += crumb(node);
    html += '<div class="head"><h2>' + esc(node.name) +
      '<span class="kind">' + (node.kind === 'dir' ? '目录' : '模块') + '</span>' +
      (node.unit ? '<span class="unit">单元 ' + node.unit + '</span>' : '') + '</h2>' +
      '<div class="head-sub">' + esc(node.title || '') + '</div></div>';

    html += '<div class="statusbar">';
    Object.keys(STATUS).forEach((k) => {
      html += '<button class="chip ' + STATUS[k].cls + (st === k ? ' on' : '') + '" data-act="status" data-id="' +
        node.id + '" data-v="' + k + '">' + STATUS[k].label + '</button>';
    });
    html += '<span style="margin-left:auto;font-size:11.5px;color:var(--muted);align-self:center">' +
      '点选状态即记录本节点评审结论</span></div>';

    html += roleBlock(node);
    if (node.plan) html += planBlock(node);
    if (node.params && node.params.length) html += paramsBlock(node);
    if (node.functions && node.functions.length) html += fnBlock(node);
    if (node.necessity) html += necessityBlock(node);
    if (node.candidates && node.candidates.length) html += candidateBlock(node);
    if (node.style) html += styleBlock(node);
    if (node.checklist && node.checklist.length) html += checklistBlock(node);
    if (node.questions && node.questions.length) html += questionsBlock(node);
    html += notesBlock(node);

    html += '<div class="footacts">' +
      '<button class="btn" data-act="node-add" data-id="' + node.id + '">+ 新增子节点</button>' +
      '<button class="btn" data-act="node-rename" data-id="' + node.id + '">重命名</button>' +
      '<button class="btn danger" data-act="node-del" data-id="' + node.id + '">删除节点</button>' +
      '<span style="flex:1"></span>' +
      '<button class="btn ghost" data-act="expand-all">展开全部</button>' +
      '<button class="btn ghost" data-act="collapse-all">折叠全部</button>' +
      '</div></div>';

    const main = document.getElementById('main');
    main.innerHTML = html;
    main.scrollTop = 0;
  }

  /* ---------------- overview ---------------- */
  function renderOverview() {
    const s = stats();
    const items = [];
    walk(state.tree, (n, parents) => {
      (n.questions || []).forEach((q, i) => {
        if ((q.status || 'pending') === 'pending')
          items.push({ node: n, i, q, path: parents.map((p) => p.name).join('/') });
      });
    });

    const units = flat().filter((x) => x.node.unit).sort((a, b) => a.node.unit - b.node.unit);

    const algNodes = flat().filter((x) => x.node.id.indexOf('algorithms') === 0 && x.node.review !== false);
    const toolsNodes = flat().filter((x) => x.node.id.indexOf('tools') === 0 && x.node.kind === 'file');
    const uiNode = byId('ui');

    const gate = (ok, t, d) =>
      '<div class="candrow" style="border-color:' + (ok ? '#5cc98d' : 'var(--border)') + '">' +
      '<div class="cn" style="width:auto;flex:0 0 auto;font-size:14px">' + (ok ? '✅' : '⬜') + '</div>' +
      '<div class="cd"><b style="font-size:12.5px;color:var(--text)">' + t + '</b><br>' + d + '</div></div>';

    let html = '<div class="page">';
    html += '<div class="head"><h2>评审总览<span class="kind">v1</span></h2>' +
      '<div class="head-sub">' + esc(DESIGN.subtitle) + '</div></div>';
    html += '<p class="role">左侧目录树可展开/搜索/筛选；点进任意节点即可修改职责、选择算法方案、确认工具必要性、调整界面样式，' +
      '并逐条答复疑问。所有改动自动保存在本机浏览器，可导出 JSON 交给开发、或导出 Markdown 纪要归档。</p>';

    html += '<div class="stats">' +
      '<div class="stat"><div class="n">' + s.total + '</div><div class="l">需评审节点</div></div>' +
      '<div class="stat ok"><div class="n">' + s.ok + '</div><div class="l">已确认</div></div>' +
      '<div class="stat pending"><div class="n">' + s.pending + '</div><div class="l">待确认</div></div>' +
      '<div class="stat discuss"><div class="n">' + s.discuss + '</div><div class="l">待讨论</div></div>' +
      '<div class="stat revise"><div class="n">' + s.revise + '</div><div class="l">需修改</div></div>' +
      '<div class="stat"><div class="n">' + s.qOpen + '<span style="font-size:14px;color:var(--muted)">/' + s.qTotal + '</span></div>' +
      '<div class="l">待答复疑问</div></div>' +
      '</div>';

    html += '<div class="card"><div class="section-h"><h3>确认进度</h3><span class="hint">' + s.pct + '%</span></div>' +
      '<div class="bar">' +
      ['ok', 'pending', 'discuss', 'revise'].map((k) =>
        '<i class="' + k + '" style="width:' + (s.total ? (s[k] / s.total) * 100 : 0) + '%"></i>').join('') +
      '</div>' +
      '<div class="legend">' +
      ['ok', 'pending', 'discuss', 'revise'].map((k) =>
        '<span><b style="background:var(--' + (k === 'ok' ? 'ok' : k === 'pending' ? 'warn' : k === 'discuss' ? 'disc' : 'bad') + ')"></b>' +
        STATUS[k].label + ' ' + s[k] + '</span>').join('') +
      '</div></div>';

    html += '<div class="two" style="margin-top:14px">';

    /* 待办问题 */
    html += '<div class="card"><div class="section-h"><h3>待核对问题</h3><span class="hint">点击跳转</span></div>' +
      (items.length
        ? '<div class="openlist">' + items.map((it, k) =>
          '<button class="openitem" data-act="jump" data-id="' + it.node.id + '">' +
          '<span class="oi-num">' + (k + 1) + '</span><span>' +
          '<span class="oi-path">' + esc(it.path + '/' + it.node.name) + ' · Q' + (it.i + 1) + '</span>' +
          '<span class="oi-q" style="display:block">' + esc(it.q.q) + '</span></span></button>').join('') + '</div>'
        : '<div class="empty">全部问题已答复 🎉</div>') +
      '</div>';

    /* 三大门禁 */
    const algOk = algNodes.every((x) => status(x.node) === 'ok');
    const toolsOk = toolsNodes.every((x) => status(x.node) === 'ok' && x.node.necessity && x.node.necessity.level);
    const uiOk = uiNode && status(uiNode) === 'ok';
    html += '<div class="card"><div class="section-h"><h3>交付前三道门禁</h3></div><div class="cand">' +
      gate(algOk, 'algorithms 方案已核对', '3 个算子文件（calibration / deconvolution / quantification）方案选定并确认') +
      gate(toolsOk, 'tools 必要性已确认', 'db_query / kinetics / plotting / reporting 逐个标注「必需 / 可选 / 不要」') +
      gate(uiOk, 'UI 样式已确认', '框架、导航、主题、主色、密度、图表库与谱图配色已定') +
      '</div></div>';

    html += '</div>';

    /* 单元状态表 */
    html += '<div class="card"><div class="section-h"><h3>按单元查看</h3><span class="hint">10 个单元</span></div>' +
      '<table class="grid utable"><thead><tr><th>单元</th><th>节点</th><th>职责</th><th>方案</th><th>状态</th></tr></thead><tbody>' +
      units.map((x) => {
        const n = x.node;
        return '<tr style="cursor:pointer" data-act="jump" data-id="' + n.id + '">' +
          '<td style="width:52px;color:var(--muted)">U' + n.unit + '</td>' +
          '<td style="width:200px;font-weight:600">' + esc(n.name) + '</td>' +
          '<td class="n">' + esc(n.title) + '</td>' +
          '<td style="width:60px">' + (n.plan ? n.plan.chosen : '—') + '</td>' +
          '<td style="width:80px"><span class="pill-mini ' + STATUS[status(n)].cls + '">' + STATUS[status(n)].label + '</span></td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div>';

    html += '<div class="footacts"><button class="btn" data-act="expand-all">展开全部</button>' +
      '<button class="btn" data-act="collapse-all">折叠全部</button></div>';

    html += '</div>';
    const main = document.getElementById('main');
    main.innerHTML = html;
    main.scrollTop = 0;
  }

  /* ---------------- actions ---------------- */
  const markDirty = () => { save(); renderProgress(); };

  function onTreeAction(act, el) {
    const id = el.dataset.id;
    if (act === 'select') {
      state.meta.selected = id;
      state.meta.view = 'tree';
      // 展开祖先
      chainOf(id).forEach((n) => {
        const i = state.meta.collapsed.indexOf(n.id);
        if (i >= 0) state.meta.collapsed.splice(i, 1);
      });
      setView('tree');
      render();
    } else if (act === 'fold') {
      const i = state.meta.collapsed.indexOf(id);
      if (i >= 0) state.meta.collapsed.splice(i, 1);
      else state.meta.collapsed.push(id);
      save();
      renderTree();
    }
  }

  function setView(v) {
    state.meta.view = v;
    document.querySelectorAll('#viewTabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  }

  function handleClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    const node = id ? byId(id) : null;

    if (act === 'select' || act === 'fold') { onTreeAction(act, el); return; }

    switch (act) {
      case 'status':
        node.status = el.dataset.v;
        save(); render();
        toast('已标记：' + STATUS[node.status].label);
        break;

      case 'plan':
        node.plan.chosen = el.dataset.v;
        save(); render();
        toast('方案 ' + node.plan.chosen + ' 已选定，别忘了点上方「已确认」');
        break;

      case 'param-add':
        node.params = node.params || [];
        node.params.push({ key: '新参数', value: '', note: '' });
        save(); render();
        break;
      case 'param-del':
        node.params.splice(+el.dataset.i, 1);
        save(); render();
        break;

      case 'fn':
        node.functions[+el.dataset.i].decision = el.dataset.v;
        markDirty(); render();
        break;
      case 'fn-add':
        node.functions = node.functions || [];
        node.functions.push({ name: 'new_function', desc: '', decision: 'add' });
        save(); render();
        break;
      case 'fn-del':
        node.functions.splice(+el.dataset.i, 1);
        save(); render();
        break;

      case 'nec':
        node.necessity.level = el.dataset.v;
        save(); render();
        toast('必要性：' + ({ required: '必需', optional: '可选', drop: '不要' }[el.dataset.v]));
        break;

      case 'cand': {
        const c = node.candidates.find((x) => x.id === el.dataset.cid);
        if (c) c.level = el.dataset.v;
        save(); render();
        break;
      }
      case 'cand-add': {
        const nm = prompt('新工具名称（例如 export 导出器）');
        if (!nm) break;
        node.candidates.push({ id: 'c' + Date.now(), name: nm, desc: '', level: 'optional', note: '' });
        save(); render();
        break;
      }

      case 'style':
        node.style[el.dataset.g] = el.dataset.v;
        save(); render();
        break;

      case 'check':
        node.checklist[+el.dataset.i].on = !node.checklist[+el.dataset.i].on;
        save(); render();
        break;

      case 'q':
        node.questions[+el.dataset.i].status = el.dataset.v;
        save(); render();
        break;
      case 'q-del':
        node.questions.splice(+el.dataset.i, 1);
        save(); render();
        break;
      case 'q-add': {
        const q = prompt('新增待核对问题');
        if (!q) break;
        node.questions = node.questions || [];
        node.questions.push({ q, answer: '', status: 'pending' });
        save(); render();
        break;
      }

      case 'note-add': {
        const ta = document.getElementById('noteText');
        const text = (ta && ta.value || '').trim();
        if (!text) { toast('先写点内容'); break; }
        node.notes = node.notes || [];
        node.notes.push({
          author: state.meta.author || '匿名',
          time: new Date().toLocaleString('zh-CN', { hour12: false }),
          text,
        });
        save(); render();
        toast('已记录');
        break;
      }
      case 'note-del':
        node.notes.splice(+el.dataset.i, 1);
        save(); render();
        break;

      case 'node-add': {
        const nm = prompt('新节点名称（以 / 结尾视为目录）');
        if (!nm) break;
        node.children = node.children || [];
        const child = {
          id: node.id + '.' + nm.replace(/[\/. ]/g, '') + Date.now().toString(36),
          name: nm, kind: nm.endsWith('/') ? 'dir' : 'file',
          unit: node.unit || 0, title: '', role: '', status: 'pending',
          notes: [], questions: [],
        };
        node.children.push(child);
        // 展开
        state.meta.collapsed = state.meta.collapsed.filter((x) => x !== node.id);
        state.meta.selected = child.id;
        save(); render();
        break;
      }
      case 'node-rename': {
        const nm = prompt('新名称', node.name);
        if (!nm) break;
        node.name = nm;
        save(); render();
        break;
      }
      case 'node-del': {
        if (!confirm('删除节点「' + node.name + '」及其子节点？')) break;
        const chain = chainOf(node.id);
        const parent = chain.length > 1 ? chain[chain.length - 2] : null;
        function rm(nodes) {
          const i = nodes.findIndex((x) => x.id === node.id);
          if (i >= 0) { nodes.splice(i, 1); return true; }
          return nodes.some((x) => x.children && rm(x.children));
        }
        rm(state.tree);
        state.meta.selected = parent ? parent.id : state.tree[0].id;
        save(); render();
        break;
      }

      case 'jump':
        state.meta.selected = id;
        chainOf(id).forEach((n) => {
          const i = state.meta.collapsed.indexOf(n.id);
          if (i >= 0) state.meta.collapsed.splice(i, 1);
        });
        setView('tree'); render();
        break;

      case 'expand-all':
        state.meta.collapsed = [];
        save(); renderTree();
        break;
      case 'collapse-all':
        state.meta.collapsed = flat().map((x) => x.node.id);
        save(); renderTree();
        break;

      default: break;
    }
  }

  function handleInput(e) {
    const t = e.target;
    if (t.dataset && t.dataset.edit) {
      const node = byId(state.meta.selected);
      if (!node) return;
      setPath(node, t.dataset.edit, t.value);
      save();
    }
    if (t.dataset && t.dataset.range) {
      const node = byId(t.dataset.id);
      if (node && node.style) {
        node.style[t.dataset.range] = +t.value;
        save();
        // 只更新预览，不整页重渲染（保持滑块焦点）
        const pv = document.querySelector('.pv');
        const wrap = document.querySelector('.pv-wrap');
        if (wrap) {
          const tmp = document.createElement('div');
          tmp.innerHTML = previewBlock(node.style);
          wrap.replaceWith(tmp.firstChild);
        }
        const label = t.closest('.optgroup').querySelector('.olabel b');
        if (label) label.textContent = t.value;
      }
    }
    if (t.tagName === 'TEXTAREA') {
      t.style.height = 'auto';
      t.style.height = Math.min(320, t.scrollHeight + 2) + 'px';
    }
  }

  /* ---------------- export / import ---------------- */
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function exportMarkdown() {
    const s = stats();
    const L = [];
    L.push('# PIMS 平台架构设计评审纪要');
    L.push('');
    L.push('> 项目：' + DESIGN.title + '  ');
    L.push('> 版本：' + DESIGN.subtitle + '  ');
    L.push('> 评审人：' + (state.meta.author || '（未填）') + '  ');
    L.push('> 生成时间：' + new Date().toLocaleString('zh-CN', { hour12: false }) + '  ');
    L.push('> 进度：' + s.ok + '/' + s.total + '（' + s.pct + '%） · 待答复问题 ' + s.qOpen + '/' + s.qTotal);
    L.push('');
    L.push('---');
    L.push('');

    walk(state.tree, (n, parents) => {
      const depth = Math.min(5, parents.length + 2);
      L.push('#'.repeat(depth) + ' ' + n.name + (n.unit ? '  `单元 ' + n.unit + '`' : ''));
      L.push('');
      L.push('- 状态：**' + STATUS[status(n)].label + '**');
      if (n.title) L.push('- 定位：' + n.title);
      if (n.role) L.push('- 职责：' + n.role.replace(/\n/g, ' '));
      if (n.plan) {
        const o = n.plan.options.find((x) => x.id === n.plan.chosen);
        L.push('- 选定方案：**' + n.plan.chosen + '** ' + (o ? o.name : ''));
        if (o) L.push('  - 说明：' + o.desc.replace(/<[^>]+>/g, ''));
        if (n.plan.note) L.push('  - 修正意见：' + n.plan.note);
      }
      if (n.necessity && n.necessity.level) {
        L.push('- 必要性：**' + ({ required: '必需', optional: '可选', drop: '不要' }[n.necessity.level] || n.necessity.level) + '**');
        if (n.necessity.alt) L.push('  - 替代方案：' + n.necessity.alt);
        if (n.necessity.note) L.push('  - 备注：' + n.necessity.note);
      }
      if (n.style) {
        L.push('- 界面样式：' + [
          '框架 ' + n.style.frame, '导航 ' + n.style.nav, '主题 ' + n.style.theme,
          '主色 ' + n.style.accent, '圆角 ' + n.style.radius + 'px',
          '密度 ' + n.style.density, '字体 ' + n.style.font,
          '图表 ' + n.style.chart, '谱图配色 ' + n.style.spectrum,
        ].join(' · '));
      }
      if (n.params && n.params.length) {
        L.push('- 关键参数：');
        n.params.forEach((p) => L.push('  - `' + p.key + '` = ' + p.value + (p.note ? '　（' + p.note + '）' : '')));
      }
      if (n.functions && n.functions.length) {
        L.push('- 函数：' + n.functions.map((f) =>
          '`' + f.name + '`[' + ({ keep: '保留', add: '新增', drop: '删除' }[f.decision] || '?') + ']').join('、'));
      }
      if (n.candidates && n.candidates.length) {
        L.push('- 候选工具：');
        n.candidates.forEach((c) => L.push('  - ' + c.name + ' → ' +
          ({ required: '必需', optional: '可选', drop: '不要' }[c.level] || '未定') +
          (c.note ? '　（' + c.note + '）' : '')));
      }
      if (n.checklist && n.checklist.length) {
        L.push('- 功能清单：');
        n.checklist.forEach((c) => L.push('  - [' + (c.on ? 'x' : ' ') + '] ' + c.text + (c.note ? '　（' + c.note + '）' : '')));
      }
      if (n.questions && n.questions.length) {
        L.push('- 待核对问题：');
        n.questions.forEach((q, i) => {
          L.push('  - ' + (q.status === 'ok' ? '✅' : q.status === 'na' ? '➖' : '⬜') + ' Q' + (i + 1) + ' ' + q.q);
          if (q.answer) L.push('    - 答复：' + q.answer);
        });
      }
      if (n.notes && n.notes.length) {
        L.push('- 讨论：');
        n.notes.forEach((x) => L.push('  - ' + (x.author || '匿名') + '：' + x.text.replace(/\n/g, ' ')));
      }
      L.push('');
    });

    download('PIMS-设计评审纪要.md', L.join('\n'), 'text/markdown;charset=utf-8');
    toast('已导出 Markdown 纪要');
  }

  function exportJson() {
    download('PIMS-设计评审.json', JSON.stringify(state, null, 2), 'application/json');
    toast('已导出 JSON（可再次导入继续评审）');
  }

  function importJson(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const s = JSON.parse(r.result);
        if (!s || s.version !== 'v1' || !Array.isArray(s.tree)) throw new Error('格式不符');
        state = s;
        state.meta = Object.assign(defaultState().meta, s.meta || {});
        save();
        document.getElementById('author').value = state.meta.author || '';
        setView(state.meta.view || 'overview');
        render();
        toast('已导入评审进度');
      } catch (err) {
        alert('导入失败：' + err.message);
      }
    };
    r.readAsText(file);
  }

  /* ---------------- init ---------------- */
  function init() {
    state = load();
    document.documentElement.dataset.theme = state.meta.docTheme || 'light';
    document.getElementById('author').value = state.meta.author || '';

    document.getElementById('viewTabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-view]');
      if (!b) return;
      setView(b.dataset.view);
      save();
      render();
    });

    document.getElementById('tree').addEventListener('click', handleClick);

    const main = document.getElementById('main');
    main.addEventListener('click', handleClick);
    main.addEventListener('input', handleInput);
    main.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        const btn = main.querySelector('[data-act="note-add"]');
        if (btn) { e.preventDefault(); btn.click(); }
      }
    });

    document.getElementById('search').addEventListener('input', (e) => {
      state.meta.search = e.target.value;
      save(); renderTree();
    });
    document.getElementById('search').value = state.meta.search || '';

    document.getElementById('filter').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      state.meta.filter = b.dataset.f;
      document.querySelectorAll('#filter button').forEach((x) => x.classList.toggle('on', x === b));
      save(); renderTree();
    });
    document.querySelectorAll('#filter button').forEach((x) =>
      x.classList.toggle('on', x.dataset.f === (state.meta.filter || 'all')));

    document.getElementById('author').addEventListener('input', (e) => {
      state.meta.author = e.target.value;
      save();
    });

    document.getElementById('btnTheme').addEventListener('click', () => {
      const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = t;
      state.meta.docTheme = t;
      save();
    });

    document.getElementById('btnExportJson').addEventListener('click', exportJson);
    document.getElementById('btnExportMd').addEventListener('click', exportMarkdown);
    document.getElementById('btnReset').addEventListener('click', () => {
      if (!confirm('恢复为初始设计？所有已填写的评审结论会丢失（建议先导出 JSON）。')) return;
      localStorage.removeItem(KEY);
      state = defaultState();
      document.getElementById('author').value = '';
      document.getElementById('search').value = '';
      setView('overview');
      render();
      toast('已重置');
    });
    document.getElementById('btnImport').addEventListener('click', () => document.getElementById('fileInput').click());
    document.getElementById('fileInput').addEventListener('change', (e) => {
      if (e.target.files[0]) importJson(e.target.files[0]);
      e.target.value = '';
    });

    setView(state.meta.view || 'overview');
    render();

    // 快捷键：/ 聚焦搜索
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) {
        e.preventDefault();
        document.getElementById('search').focus();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
