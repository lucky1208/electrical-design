/* ============================================================
 * EVSE_NETCHECK —— 独立电气网表校核（只看网表，不看几何）
 * ------------------------------------------------------------
 * 为什么需要它：
 *   平台原有 audit 的 B 类检查只验证"每个引脚有网、网两端存在"，而 C 类全是几何规则。
 *   所以"正负极被一根线连上""交流/直流不同电压域并联""隔离开关断开后枪端仍与母线相通"
 *   这类电气错误，几何审计全绿也查不出来。本模块从网表出发建立导通图，补上这一层。
 *
 * 规则（audit 条目 ID）：
 *   N01 悬空引脚            —— 器件引脚无任何网（旗标/跨页符/母排除外）
 *   N02 极性短路            —— 全部触点闭合时，同一电压域的 +/− 落在同一导通节点
 *   N03 跨电压域直连        —— 通用 EVSE 族：充电直流域与储能直流域不得无隔离并联
 *   N04 分断后隔离          —— 通用 EVSE 族：全部开关分断后，枪端↔直流母线、电池簇↔储能母线、
 *                              模块 AC 入口↔进线 必须互相隔离（每极独立可断）
 *   N05 国标 A+/A− 受控     —— A+/A− 必须经继电器触点供电，不得由电源轨直连常带电
 *   N06 模块支路保护        —— 每个 AC 模块支路是否有独立保护（断路器/熔断器）——工程提示（warn）
 *   N07 储能变换器隔离/保护 —— 储能变换器与母线之间是否有可分断/保护器件——工程提示（warn）
 *
 * 导通建模（保守、可解释）：
 *   · 网（net）两端等电位；同 xrefTag 的跨页符 pin1 等电位；同名电源旗标等电位；
 *   · 母排：同名 pin（去掉 "xxx." 前缀）等电位；
 *   · 开关（sym.isSwitch）：闭合时每对 (2i+1, 2i+2) 导通；SB（急停按钮）默认按"常闭"处理为导通；
 *   · 熔断器/电流互感器/PJ 检测/端子（FU FB F\d TA PJ XT）两端导通；
 *   · 电阻、灯、电机、变换器、控制器：不导通（负载/源）。
 * 边界：只能验证"网表结构层面"的电气合理性，不替代保护配合、短路电流与选择性计算。
 * ============================================================ */
window.EVSE_NETCHECK = (function () {
  'use strict';

  const SW_NC = /^SB/i; /* 急停按钮：常闭 */
  const CONDUCT_2PIN = /^(FU|FB|F\d|TA|PJ|XT)/i;

  function tagOf(d) { return String(d.tag || d.id); }

  function conduct(dv, open) {
    const sym = dv.sym || {}, pins = sym.pins || [], out = [];
    if (sym.isXref || dv.pwr) return out;
    if (sym.isBus) {
      const g = {};
      pins.forEach(function (p) { const n = String(p.n), b = n.indexOf('.') >= 0 ? n.split('.').pop() : n; (g[b] = g[b] || []).push(n); });
      Object.keys(g).forEach(function (b) { for (let i = 1; i < g[b].length; i++) out.push([g[b][0], g[b][i]]); });
      return out;
    }
    if (sym.isSwitch) {
      const closed = SW_NC.test(tagOf(dv)) ? true : !(open === 'all');
      if (!closed) return out;
      const main = pins.filter(function (p) { return !/^A[12]$/.test(String(p.n)); });
      for (let i = 0; i + 1 < main.length; i += 2) out.push([main[i].n, main[i + 1].n]);
      return out;
    }
    if (Array.isArray(sym.conductPairs)) return sym.conductPairs.slice();
    if (pins.length === 2 && CONDUCT_2PIN.test(tagOf(dv))) return [[pins[0].n, pins[1].n]];
    return out;
  }

  /* 引脚极性：名称以 +/- 结尾；AC/PE/COMM/CTL/SAF/AUX 类引脚不参与（线圈 A1/A2 等无极性） */
  function polOf(p) {
    const nm = String(p.name || p.n), last = nm.split('.').pop();
    const m = /^(.*?)([+-])$/.exec(last); if (!m) return null;
    if (p.k === 'AC' || p.k === 'PE' || p.k === 'COMM' || p.k === 'CTL' || p.k === 'SAF' || p.k === 'AUX') return null;
    let fam = m[1]; if (fam === '') fam = p.k === 'ESS' ? 'B' : p.k;
    return { fam: fam, sign: m[2] };
  }

  function graph(D, open) {
    const par = {};
    const f = function (x) { if (par[x] === undefined) par[x] = x; return par[x] === x ? x : (par[x] = f(par[x])); };
    const u = function (a, b) { par[f(a)] = f(b); };
    const key = function (d, p) { return d + '|' + p; };
    D.nets.forEach(function (n) { u(key(n.a.d, n.a.p), key(n.b.d, n.b.p)); });
    const xr = {}, rails = {};
    D.devices.forEach(function (d) {
      if (d.sym && d.sym.isXref && d.xrefTag) (xr[d.xrefTag] = xr[d.xrefTag] || []).push(key(d.id, '1'));
      if (d.pwr) (rails[d.pwr] = rails[d.pwr] || []).push(key(d.id, '1'));
    });
    [xr, rails].forEach(function (m) { Object.keys(m).forEach(function (k) { const a = m[k]; for (let i = 1; i < a.length; i++) u(a[0], a[i]); }); });
    D.devices.forEach(function (d) { conduct(d, open).forEach(function (pr) { u(key(d.id, pr[0]), key(d.id, pr[1])); }); });
    return { f: f, key: key };
  }

  function check(D) {
    const items = [];
    const add = function (cat, id, title, ok, detail, level) { items.push({ cat: cat, id: id, title: title, ok: ok, detail: detail || '', level: level || (ok ? 'pass' : 'error') }); };
    const p = D.params || {}, fam = p.family || 'evse';
    const dev = {}; D.devices.forEach(function (d) { dev[d.id] = d; });
    const G = graph(D, null), key = G.key;

    /* N01 悬空引脚 */
    const used = {};
    D.nets.forEach(function (n) { [n.a, n.b].forEach(function (r) { used[key(r.d, r.p)] = 1; }); });
    const dangling = [];
    D.devices.forEach(function (d) {
      if (!d.sym || d.sym.isXref || d.pwr || d.sym.isBus) return;
      (d.sym.pins || []).forEach(function (pn) { if (!used[key(d.id, pn.n)]) dangling.push(d.id + ':' + pn.n + '（' + (pn.name || pn.n) + '）'); });
    });
    add('B', 'N01', '器件引脚无悬空（独立网表校核）', dangling.length === 0, dangling.length ? dangling.length + ' 个悬空引脚：' + dangling.slice(0, 8).join('、') + (dangling.length > 8 ? ' …' : '') : '全部引脚均已入网');

    /* N02 极性短路（全部触点闭合） */
    const comp = {};
    D.devices.forEach(function (d) {
      (d.sym.pins || []).forEach(function (pn) { const po = polOf(pn); if (!po) return; (comp[G.f(key(d.id, pn.n))] = comp[G.f(key(d.id, pn.n))] || []).push({ d: d.id, p: pn.n, fam: po.fam, sign: po.sign }); });
    });
    const shorts = [], merges = [];
    Object.keys(comp).forEach(function (c) {
      const list = comp[c], fams = {}; list.forEach(function (x) { fams[x.fam] = 1; });
      Object.keys(fams).forEach(function (fm) {
        const plus = list.filter(function (x) { return x.fam === fm && x.sign === '+'; }), minus = list.filter(function (x) { return x.fam === fm && x.sign === '-'; });
        if (plus.length && minus.length) shorts.push(fm + '+/' + fm + '-：' + plus[0].d + ':' + plus[0].p + ' ↔ ' + minus[0].d + ':' + minus[0].p);
      });
      const dcLike = ['DC', 'B'].filter(function (x) { return fams[x]; });
      if (dcLike.length > 1) merges.push(dcLike.join('+') + '：' + list.slice(0, 3).map(function (x) { return x.d + ':' + x.p; }).join('、'));
    });
    add('B', 'N02', '无极性短路（全部触点闭合时 +/− 不同节点）', shorts.length === 0, shorts.length ? shorts.length + ' 处：' + shorts.slice(0, 4).join('；') : '导通图中未发现同一电压域的 +/− 并为一点');

    /* N03 跨电压域直连：仅通用 EVSE 族（储能族的 ESS 母线经联锁接触器与 DC 母线并联是设计行为） */
    if (fam === 'evse') add('B', 'N03', '充电直流域与储能直流域不无隔离并联', merges.length === 0, merges.length ? merges.join('；') : '两域仅经变换器相连');

    if (fam !== 'evse') return items;

    /* N04 分断后隔离：全部开关断开，关键源/宿对必须隔离 */
    const GO = graph(D, 'all'), ko = GO.key, fo = GO.f;
    const pinOf = function (id, test) { const d = dev[id]; if (!d) return null; const q = (d.sym.pins || []).filter(function (x) { return test(x); })[0]; return q ? ko(id, q.n) : null; };
    const iso = [], isoBad = [];
    const pair = function (label, a, b) { if (!a || !b) return; iso.push(label); if (fo(a) === fo(b)) isoBad.push(label); };
    const guns = []; D.devices.forEach(function (d) { if (/^XS\d+$/.test(d.id)) guns.push(d.id); });
    guns.forEach(function (g) {
      pair(g + ':DC+ ↔ 直流母线 WB2:DC+', pinOf(g, function (x) { return x.n === 'DC+'; }), pinOf('WB2', function (x) { return /DC\+$/.test(String(x.n)); }));
      pair(g + ':DC- ↔ 直流母线 WB2:DC-', pinOf(g, function (x) { return x.n === 'DC-'; }), pinOf('WB2', function (x) { return /DC-$/.test(String(x.n)); }));
    });
    D.devices.forEach(function (d) {
      if (!/^GB\d+$/.test(d.id)) return;
      pair(d.id + ':+ ↔ 储能母线 WB3 B+', pinOf(d.id, function (x) { return x.n === '+'; }), pinOf('WB3', function (x) { return /B\+$/.test(String(x.n)); }));
      pair(d.id + ':- ↔ 储能母线 WB3 B-', pinOf(d.id, function (x) { return x.n === '-'; }), pinOf('WB3', function (x) { return /B-$/.test(String(x.n)); }));
    });
    pair('进线 XT1:L1 ↔ 模块 M1:L1（QS1/QF1/KM1 全断）', pinOf('XT1', function (x) { return x.n === 'L1'; }), pinOf('M1', function (x) { return x.n === 'L1'; }));
    add('A', 'N04', '开关全部分断后：枪端/电池簇/模块入口与源侧隔离（每极可断）', isoBad.length === 0 && iso.length > 0,
      isoBad.length ? '仍相通：' + isoBad.join('；') : '已验证 ' + iso.length + ' 组源↔宿在全部开关分断后互相隔离');

    /* N05 国标 A+/A− 必须受控 */
    const auxBad = [], auxN = [];
    guns.forEach(function (g) {
      const d = dev[g];
      if (!d.sym.pins.some(function (x) { return x.n === 'A+'; })) return;
      ['A+', 'A-'].forEach(function (pn) {
        auxN.push(g + ':' + pn);
        const nets = D.nets.filter(function (n) { return (n.a.d === g && n.a.p === pn) || (n.b.d === g && n.b.p === pn); });
        const viaSwitch = nets.some(function (n) { const o = n.a.d === g && n.a.p === pn ? n.b : n.a; return dev[o.d] && dev[o.d].sym && dev[o.d].sym.isSwitch; });
        if (!viaSwitch) auxBad.push(g + ':' + pn);
      });
    });
    if (auxN.length) add('A', 'N05', '国标枪 A+/A− 辅助电源经继电器受控（不得常带电直连）', auxBad.length === 0, auxBad.length ? '未经继电器触点：' + auxBad.join('、') : auxN.length + ' 个辅助电源端子均经 KA 触点供电');

    /* N06 模块 AC 支路保护 / N07 储能变换器保护：看"母排 → 器件"之间是否至少隔着一个断路/熔断/接触器件 */
    const nbr = {};
    D.nets.forEach(function (n) { (nbr[n.a.d] = nbr[n.a.d] || []).push(n.b.d); (nbr[n.b.d] = nbr[n.b.d] || []).push(n.a.d); });
    const direct = function (a, bus) { return (nbr[a] || []).indexOf(bus) >= 0; };
    const modUnprot = [];
    D.devices.forEach(function (d) { if (/^M\d+$/.test(d.id) && d.id !== 'M9' && direct(d.id, 'WB1')) modUnprot.push(d.id); });
    if (dev.WB1) add('A', 'N06', '每个 AC 模块支路有独立保护（断路器/熔断器）', modUnprot.length === 0,
      modUnprot.length ? modUnprot.join('、') + ' 直接挂在 WB1 交流母排上，无支路断路器/熔断器：模块内部故障只能靠上游 QF1 切除，选择性差、一个模块故障会掉全站；建议每模块加 3P 支路断路器或熔断器（须按模块手册选型）' : '各模块支路均有保护器件', modUnprot.length ? 'warn' : 'pass');
    const essConv = dev.M9;
    if (essConv) {
      const bus = (p.coupling === 'ac') ? 'WB1' : 'WB2';
      const un = direct('M9', bus);
      add('A', 'N07', '储能变换器接入母线处有隔离/保护器件', !un,
        un ? 'M9 直接挂在 ' + bus + ' 上：变换器短路/检修时无法单独隔离，且无支路熔断；建议在 M9 与 ' + bus + ' 之间加隔离开关 + 熔断器（DC 耦合须直流熔断器 + 隔离器）' : 'M9 与母线之间有保护/隔离器件', un ? 'warn' : 'pass');
    }
    return items;
  }

  return { VERSION: '1.0.0', check: check, graph: graph, conduct: conduct, polOf: polOf };
})();
