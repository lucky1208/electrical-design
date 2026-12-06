/* ============================================================
 * _tmp_check_mwess_fix.js —— MWESS v1.2.0 修复验证（只读审计辅助，临时供复核）
 * 用法:
 *   node out_audit/_tmp_check_mwess_fix.js fast    # build() 级修复断言 + 结构一致性
 *   node out_audit/_tmp_check_mwess_fix.js sweep   # acdcCount 2/4/6 × 功率档位扫描
 *   node out_audit/_tmp_check_mwess_fix.js full    # EVSE_GEO.generate 完整生成对比（约100-150s）
 * 结果: out_audit/_tmp_check_mwess_fix_report.json（full）/ _fix_report_fast.json / _fix_report_sweep.json
 * ============================================================ */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js'].forEach(function (f) {
  require(path.join(ROOT, f));
});
const MW = global.window.EVSE_MWESS;
const MODE = process.argv[2] || 'fast';

function index(design) { const m = {}; design.devices.forEach(function (d) { m[d.id] = d; }); return m; }
function pinOf(dv, pn) { return dv && dv.sym && (dv.sym.pins || []).find(function (p) { return p.n === pn; }); }

function checkEndpoints(design) {
  const byId = index(design); const bad = [];
  design.nets.forEach(function (n) {
    ['a', 'b'].forEach(function (side) {
      const e = n[side]; const dv = byId[e.d];
      if (!dv) { bad.push({ net: n.id, name: n.name, side: side, dev: e.d, err: 'NO_DEVICE' }); return; }
      if (!pinOf(dv, e.p)) bad.push({ net: n.id, name: n.name, side: side, dev: e.d, pin: e.p, err: 'NO_PIN' });
    });
  });
  return bad;
}
function checkDangling(design) {
  const used = {};
  design.nets.forEach(function (n) { used[n.a.d + ':' + n.a.p] = 1; used[n.b.d + ':' + n.b.p] = 1; });
  const out = [];
  design.devices.forEach(function (dv) {
    if (dv.xref) return;
    (dv.sym.pins || []).forEach(function (p) {
      if (!used[dv.id + ':' + p.n]) out.push({ dev: dv.id, sheet: dv.sheet, pin: p.n, k: p.k, bus: !!dv.sym.isBus });
    });
  });
  return out;
}
function checkPinReuse(design) {
  const byId = index(design); const occ = {};
  design.nets.forEach(function (n) {
    [n.a, n.b].forEach(function (e) {
      const dv = byId[e.d];
      if (!dv || dv.sym.isBus || dv.xref) return;
      const key = e.d + ':' + e.p;
      (occ[key] = occ[key] || []).push(n.id + '(' + (n.name || '') + ')');
    });
  });
  const multi = [];
  Object.keys(occ).forEach(function (k) { if (occ[k].length > 1) multi.push({ pin: k, count: occ[k].length, nets: occ[k] }); });
  return multi;
}
/* 跨页拆网还原为逻辑网 */
function logicalNets(design) {
  const byId = index(design); const pairs = {}; const seen = {}; const out = [];
  design.nets.forEach(function (n) { if (n.xpair) (pairs[n.xpair] = pairs[n.xpair] || []).push(n); });
  design.nets.forEach(function (n) {
    if (!n.xpair) { out.push(n); return; }
    if (seen[n.xpair]) return;
    seen[n.xpair] = 1;
    const g = pairs[n.xpair];
    if (g.length === 2) {
      const seg1 = g.find(function (q) { return !byId[q.a.d].xref; });
      const seg2 = g.find(function (q) { return !byId[q.b.d].xref; });
      if (seg1 && seg2) { out.push({ id: seg1.id + '+' + seg2.id, name: n.name, cls: n.cls, a: seg1.a, b: seg2.b, logical: true }); return; }
    }
    out.push(n);
  });
  return out;
}
function has(design, d1, p1, d2, p2) {
  return logicalNets(design).some(function (n) {
    return (n.a.d === d1 && n.a.p === p1 && n.b.d === d2 && n.b.p === p2) ||
           (n.a.d === d2 && n.a.p === p2 && n.b.d === d1 && n.b.p === p1);
  });
}
function checkXref(design) {
  const byId = index(design); const tags = {};
  design.devices.forEach(function (dv) { if (dv.xref) (tags[dv.xrefTag] = tags[dv.xrefTag] || []).push(dv); });
  const problems = []; let pairs = 0;
  const KMAP = { AC: 'AC', DC: 'DC', ESS: 'ESS', PE: 'PE', AUX: 'AUX', COMM: 'COMM', CTL: 'CTL', SAF: 'SAF' };
  /* xref 引脚域应随网络 cls */
  const xkExpect = {};
  design.nets.forEach(function (n) {
    [n.a, n.b].forEach(function (e) { if (byId[e.d] && byId[e.d].xref) xkExpect[e.d] = KMAP[n.cls] || 'CTL'; });
  });
  Object.keys(tags).forEach(function (t) {
    const g = tags[t];
    const a = g.filter(function (q) { return /A$/.test(q.id); });
    const b = g.filter(function (q) { return /B$/.test(q.id); });
    if (a.length !== 1 || b.length !== 1) { problems.push({ tag: t, err: 'PAIR_COUNT' }); return; }
    pairs++;
    [a[0], b[0]].forEach(function (xr) {
      const anc = byId[xr.attach.d];
      if (!anc || !pinOf(anc, xr.attach.p)) problems.push({ tag: t, id: xr.id, err: 'ATTACH_BAD' });
      const got = xr.sym.pins[0].k, want = xkExpect[xr.id];
      if (want && got !== want) problems.push({ tag: t, id: xr.id, err: 'XREF_K_MISMATCH', got: got, want: want });
    });
  });
  return { pairs: pairs, problems: problems };
}
/* 线圈回路：A1 驱动 + A2 回线分类（WBSAFE0 硬切 / WBT1 保留） */
function checkCoils(design) {
  const L = logicalNets(design);
  const occ = {};
  L.forEach(function (n) {
    [n.a, n.b].forEach(function (e) {
      (occ[e.d + ':' + e.p] = occ[e.d + ':' + e.p] || []).push(e === n.a ? n.b : n.a);
    });
  });
  const HARD = /^(KA|KB|KC|KGP|KGN|KMP|KMN|KMR)/;
  const out = [];
  design.devices.forEach(function (dv) {
    if (!dv.sym.hasCoil) return;
    const a1 = occ[dv.id + ':A1'] || [], a2 = occ[dv.id + ':A2'] || [];
    const a2t = a2.map(function (q) { return q.d + ':' + q.p; });
    const expectHard = HARD.test(dv.id);
    const a2ok = expectHard ? a2t.every(function (t) { return /^WBSAFE0:/.test(t); }) && a2t.length > 0
                            : a2t.some(function (t) { return /^WBT1:/.test(t); });
    out.push({
      dev: dv.id, closed: a1.length > 0 && a2.length > 0,
      a1: a1.map(function (q) { return q.d + ':' + q.p; }),
      a2: a2t, hardCut: expectHard, a2ok: a2ok
    });
  });
  return out;
}
function fixAssertions(design) {
  const t = {};
  /* P1-1 K0 受控 */
  t.K0_do = has(design, 'DCU1', 'DO_BLEED', 'K0', 'A1');
  t.K0_a2_wbt1 = has(design, 'K0', 'A2', 'WBT1', 'K0.V-');
  /* P1-6 WBSAFE0 硬切链路 */
  t.safe0_feed = {
    wbt1_to_sr1_5: has(design, 'WBT1', 'SAFE0.V-', 'SR1', '5'),
    wbt2_to_sr1_5: has(design, 'WBT2', 'SAFE0.V-', 'SR1', '5'),
    sr1_6_to_safe0: has(design, 'SR1', '6', 'WBSAFE0', 'IN.V-')
  };
  t.safetyChain = {
    feed_SB1: has(design, 'WBT1', 'SB1.V+', 'SB1', '11'),
    SB1_to_SQ1: has(design, 'SB1', '12', 'SQ1', '11'),
    SQ1_to_SR1A1: has(design, 'SQ1', '12', 'SR1', 'A1'),
    SR1A2_return: has(design, 'SR1', 'A2', 'WBT1', 'SR1.V-'),
    ch1_feed: has(design, 'WBT1', 'SR1.V+', 'SR1', '1'),
    ch1_out: has(design, 'SR1', '2', 'WBSAFE1', 'SR.S1'),
    ch2_feed: has(design, 'WBT2', 'SR1C2.V+', 'SR1', '3'),
    ch2_out: has(design, 'SR1', '4', 'WBSAFE2', 'SR.S2')
  };
  t.safetyEnable = ['PMU1', 'PMU2'].map(function (id) { return has(design, id, 'DI_SAFE', 'WBSAFE1', id + '.S1'); })
    .concat(['DCU1', 'DCU2', 'CCU1', 'CCU2'].map(function (id) { return has(design, id, 'EN_SAFE', 'WBSAFE1', id + '.S1'); }))
    .concat(['BCU1', 'BCU2'].map(function (id) { return has(design, id, 'EN_SAFE', 'WBSAFE2', id + '.S2'); }));
  /* P1-2 KMN 负极回路 */
  t.KMN = [1, 2].map(function (b) {
    return {
      cab: b,
      sh_to_kmn: has(design, 'SH' + b, '2', 'KMN' + b, '1'),
      kmn_to_qfb: has(design, 'KMN' + b, '2', 'QFB' + b, '3'),
      bcu_do: has(design, 'BCU' + b, 'DO_KMN', 'KMN' + b, 'A1'),
      a2_safe0: has(design, 'KMN' + b, 'A2', 'WBSAFE0', 'KMN' + b + '.V-')
    };
  });
  /* P1-3 每插箱熔断 */
  t.FB = [];
  [1, 2].forEach(function (b) {
    for (let k = 1; k <= 4; k++) {
      const inOk = has(design, 'B' + b + k, 'P', 'FB' + b + k, '1') || has(design, 'B' + b + k, 'P', 'FB' + b + k, '2');
      const outOk = k < 4
        ? (has(design, 'FB' + b + k, '2', 'B' + b + (k + 1), 'N') || has(design, 'FB' + b + k, '1', 'B' + b + (k + 1), 'N'))
        : (has(design, 'FB' + b + k, '1', 'KMP' + b, '1') || has(design, 'FB' + b + k, '2', 'KMP' + b, '1'));
      t.FB.push({ cab: b, pack: k, inOk: inOk, outOk: outOk });
    }
  });
  /* P1-4 RCM2/PJ3 */
  t.RCM2 = {
    phases: ['1', '3', '5', '7'].every(function (p, j) { return has(design, 'WBA2', 'RCMI.' + ['L1', 'L2', 'L3', 'N'][j], 'RCM2', p); }) &&
            ['2', '4', '6', '8'].every(function (p, j) { return has(design, 'WBA2', 'RCMO.' + ['L1', 'L2', 'L3', 'N'][j], 'RCM2', p); }),
    alm_di: has(design, 'RCM2', 'ALM', 'DCU2', 'DI_FB2'),
    alm_trip: has(design, 'RCM2', 'ALM', 'QF2', 'TRIP'),
    aux: has(design, 'RCM2', '24V+', 'WBT1', 'RCM2.V+') && has(design, 'RCM2', '24V-', 'WBT1', 'RCM2.V-')
  };
  t.PJ3 = {
    phases: ['1', '3', '5', '7'].every(function (p, j) { return has(design, 'WBA2', 'PJIN.' + ['L1', 'L2', 'L3', 'N'][j], 'PJ3', p); }) &&
            ['2', '4', '6', '8'].every(function (p, j) { return has(design, 'WBA2', 'PJOUT.' + ['L1', 'L2', 'L3', 'N'][j], 'PJ3', p); }),
    rs485: has(design, 'PJ3', 'A', 'GW1', 'CH6_A') && has(design, 'PJ3', 'B', 'GW1', 'CH6_B')
  };
  /* P1-5 RI2 */
  t.RI2 = {
    bus: has(design, 'WB2', 'RI2.B+', 'RI2', 'DC+') && has(design, 'WB2', 'RI2.B-', 'RI2', 'DC-'),
    pe: has(design, 'RI2', 'PE', 'PE1', 'RI2.PE'),
    alm: has(design, 'RI2', 'ALM', 'DCU2', 'DI_RI2'),
    aux: has(design, 'RI2', 'V+', 'WBT1', 'RI2.V+') && has(design, 'RI2', 'V-', 'WBT1', 'RI2.V-'),
    rs485: has(design, 'RI2', '485A', 'GW1', 'CH7_A') && has(design, 'RI2', '485B', 'GW1', 'CH7_B')
  };
  /* P1-7 QF TRIP */
  t.QF_trip = { qf1: has(design, 'RCM1', 'ALM', 'QF1', 'TRIP'), qf2: has(design, 'RCM2', 'ALM', 'QF2', 'TRIP') };
  /* P2 项 */
  t.PG_gunSide = [1, 2].map(function (g) {
    return { gun: g, vp: has(design, 'KGP' + g, '2', 'PG' + g, 'V+'), vn: has(design, 'KGN' + g, '1', 'PG' + g, 'V-') };
  });
  t.MF1_do = has(design, 'PMU1', 'DO_FAN', 'MF1', 'U');
  t.T_independent = {
    fut1: has(design, 'XT5', 'L', 'FUT1', '1') && has(design, 'FUT1', '2', 'T1', 'L'),
    fut2: has(design, 'XT5', 'L', 'FUT2', '1') && has(design, 'FUT2', '2', 'T2', 'L'),
    no_jumper: !has(design, 'T1', 'L', 'T2', 'L') && !has(design, 'T1', 'N', 'T2', 'N'),
    pe: has(design, 'T1', 'PE', 'PE1', 'T1.PE') && has(design, 'T2', 'PE', 'PE1', 'T2.PE')
  };
  const byId = index(design);
  t.FL_2p = [1, 2].every(function (b) {
    const fl = byId['FL' + b];
    const pins = fl.sym.pins.map(function (p) { return p.n; }).sort().join(',');
    return pins === 'L,N,PE' && has(design, 'WBAE' + b, 'FL.L', 'FL' + b, 'L') && has(design, 'WBAE' + b, 'FL.N', 'FL' + b, 'N');
  });
  t.selfNets = design.nets.filter(function (n) { return n.a.d === n.b.d; }).length;
  t.pmSpec = design.devices.filter(function (d) { return /±1500V/.test(d.spec || ''); }).map(function (d) { return d.id; });
  /* 预充 / 枪链 / 母线极性 回归 */
  t.precharge = [1, 2].map(function (b) {
    return has(design, 'KMR' + b, '1', 'KMP' + b, '1') && has(design, 'KMR' + b, '2', 'RR' + b, '1') &&
           has(design, 'RR' + b, '2', 'FU' + b, '1') && has(design, 'KMP' + b, '2', 'FU' + b, '1');
  });
  t.gunChain = [1, 2].map(function (g) {
    return has(design, 'RAIL' + g, 'OUT.P', 'FG' + g, '1') && has(design, 'FG' + g, '2', 'KGP' + g, '1') &&
           has(design, 'KGP' + g, '2', 'PG' + g, 'I+') && has(design, 'PG' + g, 'I-', 'XG' + g, 'DC+') &&
           has(design, 'XG' + g, 'DC-', 'KGN' + g, '1') && has(design, 'KGN' + g, '2', 'HG' + g, 'P1') &&
           has(design, 'HG' + g, 'P2', 'RAIL' + g, 'OUT.N') &&
           has(design, 'KF' + g, '1', 'KGP' + g, '1') && has(design, 'KF' + g, '2', 'KGP' + g, '2') &&
           has(design, 'KF' + g, '3', 'KGN' + g, '1') && has(design, 'KF' + g, '4', 'KGN' + g, '2') &&
           has(design, 'KF' + g, 'AO', 'DCU' + g, 'DI_KF');
  });
  t.busPolarityBad = design.nets.filter(function (n) {
    const m = /^(WB[12])M(\d+)([+-])$/.exec(n.name || '');
    if (!m) return false;
    const busPin = n.a.d === m[1] ? n.a.p : (n.b.d === m[1] ? n.b.p : null);
    const modSide = n.a.d === m[1] ? n.b : n.a;
    const want = m[3] === '+' ? 'B+' : 'B-';
    return !(busPin === 'M' + m[2] + '.' + want && modSide.p === want);
  }).length;
  return t;
}
function structural(design, label) {
  const realDevs = design.devices.filter(function (d) { return !d.xref; });
  const dang = checkDangling(design);
  const coils = checkCoils(design);
  const r = {
    label: label,
    devices: design.devices.length, realDevices: realDevs.length, xrefDevices: design.devices.length - realDevs.length,
    nets: design.nets.length,
    endpointErrors: checkEndpoints(design),
    danglingNonBus: dang.filter(function (x) { return !x.bus; }),
    danglingBusTaps: dang.filter(function (x) { return x.bus; }),
    pinReuse: checkPinReuse(design),
    xref: checkXref(design),
    coils: coils,
    coilBad: coils.filter(function (c) { return !c.closed || !c.a2ok; }),
    fix: fixAssertions(design)
  };
  return r;
}
function allFixOk(r) {
  const f = r.fix;
  return r.endpointErrors.length === 0 && r.danglingNonBus.length === 0 && r.danglingBusTaps.length === 0 &&
    r.xref.problems.length === 0 && r.coilBad.length === 0 &&
    f.K0_do && f.K0_a2_wbt1 &&
    f.safe0_feed.wbt1_to_sr1_5 && f.safe0_feed.wbt2_to_sr1_5 && f.safe0_feed.sr1_6_to_safe0 &&
    Object.keys(f.safetyChain).every(function (k) { return f.safetyChain[k]; }) &&
    f.safetyEnable.every(Boolean) &&
    f.KMN.every(function (x) { return x.sh_to_kmn && x.kmn_to_qfb && x.bcu_do && x.a2_safe0; }) &&
    f.FB.every(function (x) { return x.inOk && x.outOk; }) &&
    f.RCM2.phases && f.RCM2.alm_di && f.RCM2.alm_trip && f.RCM2.aux &&
    f.PJ3.phases && f.PJ3.rs485 &&
    f.RI2.bus && f.RI2.pe && f.RI2.alm && f.RI2.aux && f.RI2.rs485 &&
    f.QF_trip.qf1 && f.QF_trip.qf2 &&
    f.PG_gunSide.every(function (x) { return x.vp && x.vn; }) &&
    f.MF1_do && f.T_independent.fut1 && f.T_independent.fut2 && f.T_independent.no_jumper && f.T_independent.pe &&
    f.FL_2p && f.selfNets === 0 && f.pmSpec.length === 0 &&
    f.precharge.every(Boolean) && f.gunChain.every(Boolean) && f.busPolarityBad === 0;
}
function summarize(r) {
  console.log('== ' + r.label + ' ==');
  console.log('devices=' + r.devices + ' (real ' + r.realDevices + ' + xref ' + r.xrefDevices + '), nets=' + r.nets);
  console.log('endpointErrors=' + r.endpointErrors.length + ' danglingNonBus=' + r.danglingNonBus.length + ' danglingBusTaps=' + r.danglingBusTaps.length);
  r.endpointErrors.slice(0, 20).forEach(function (e) { console.log('  EP ' + JSON.stringify(e)); });
  r.danglingNonBus.forEach(function (e) { console.log('  DANG ' + e.dev + ':' + e.pin); });
  r.danglingBusTaps.forEach(function (e) { console.log('  BTAP ' + e.dev + ':' + e.pin); });
  console.log('pinReuse=' + r.pinReuse.length + ' xref pairs=' + r.xref.pairs + ' problems=' + r.xref.problems.length);
  r.xref.problems.slice(0, 20).forEach(function (e) { console.log('  XR ' + JSON.stringify(e)); });
  console.log('coils=' + r.coils.length + ' bad=' + r.coilBad.length);
  r.coilBad.forEach(function (c) { console.log('  COIL ' + JSON.stringify(c)); });
  console.log('fixAssertions=' + JSON.stringify(r.fix, null, 1));
  console.log('ALL_FIX_OK=' + allFixOk(r));
}

const result = { mode: MODE, startedAt: new Date().toISOString(), mwessVersion: MW.VERSION };

if (MODE === 'fast') {
  const t0 = Date.now();
  const d = MW.build({ family: 'mwess' });
  result.buildMs = Date.now() - t0;
  MW.route(d);
  result.simpleRouteErr = d.nets.filter(function (n) { return n.err; }).map(function (n) { return { id: n.id, name: n.name, err: n.err }; });
  result.structural = structural(d, 'build v' + MW.VERSION);
  summarize(result.structural);
  console.log('simpleRouteErr=' + result.simpleRouteErr.length);
  result.ALL_FIX_OK = allFixOk(result.structural) && result.simpleRouteErr.length === 0;
} else if (MODE === 'sweep') {
  result.sweep = [];
  const combos = [];
  [2, 4, 6].forEach(function (n) { [40, 80, 160].forEach(function (kw) { combos.push({ acdcCount: n, acdcKw: kw }); }); });
  combos.push({ acdcCount: 6, dcdcKw: 40 });
  combos.push({ acdcCount: 6, dcdcKw: 160 });
  combos.push({ acdcCount: 6, gunCount: 4, dcdcCount: 12, essCab: 3, acIn: 3, busV: 750, essPack: 8, pmuCount: 1, dcuCount: 1, ccuCount: 1, gunA: 250, gunRated: 250 });
  combos.forEach(function (par) {
    const d = MW.build(Object.assign({ family: 'mwess' }, par));
    const r = structural(d, JSON.stringify(par));
    const np = MW.normalize(Object.assign({ family: 'mwess' }, par));
    const entry = {
      input: par,
      locked: { acdcCount: np.acdcCount, dcdcCount: np.dcdcCount, gunCount: np.gunCount, essCab: np.essCab, essPack: np.essPack, acIn: np.acIn, busV: np.busV, gunA: np.gunA, gunRated: np.gunRated },
      devices: d.devices.length, nets: d.nets.length,
      endpointErrors: r.endpointErrors.length, danglingNonBus: r.danglingNonBus.length, danglingBusTaps: r.danglingBusTaps.length,
      coilBad: r.coilBad.length, xrefProblems: r.xref.problems.length,
      ALL_FIX_OK: allFixOk(r),
      detail: { ep: r.endpointErrors.slice(0, 10), dang: r.danglingNonBus.slice(0, 20), btap: r.danglingBusTaps.slice(0, 20), coilBad: r.coilBad, xr: r.xref.problems.slice(0, 10), fix: r.fix }
    };
    result.sweep.push(entry);
    console.log(JSON.stringify({ input: entry.input, devices: entry.devices, nets: entry.nets, ep: entry.endpointErrors, dang: entry.danglingNonBus, btap: entry.danglingBusTaps, coilBad: entry.coilBad, xr: entry.xrefProblems, ALL_FIX_OK: entry.ALL_FIX_OK }));
    if (!entry.ALL_FIX_OK) console.log('  DETAIL ' + JSON.stringify(entry.detail));
  });
  result.ALL_FIX_OK = result.sweep.every(function (s) { return s.ALL_FIX_OK; });
} else if (MODE === 'full') {
  const t0 = Date.now();
  const d = global.window.EVSE_GEO.generate({ family: 'mwess' });
  result.generateMs = Date.now() - t0;
  result.structural = structural(d, 'EVSE_GEO.generate v' + MW.VERSION);
  const errs = d.nets.filter(function (n) { return n.err; });
  result.unrouted = errs.map(function (n) {
    const A = d.map ? d.map[n.a.d] : null, B = d.map ? d.map[n.b.d] : null;
    return { id: n.id, name: n.name, cls: n.cls, err: n.err, a: n.a.d + ':' + n.a.p, b: n.b.d + ':' + n.b.p, sheets: (A ? A.sheet : '?') + '→' + (B ? B.sheet : '?') };
  });
  const byCls = {};
  result.unrouted.forEach(function (u) { byCls[u.cls] = (byCls[u.cls] || 0) + 1; });
  result.unroutedByCls = byCls;
  result.counts = { devices: d.devices.length, nets: d.nets.length, wires: d.wires.length, unrouted: errs.length };
  result.audit = d.audit ? {
    grade: d.audit.grade, status: d.audit.status,
    blocking: (d.audit.blocking || []).map(function (b) { return b.id || b; }),
    violations: d.audit.violations,
    items: (d.audit.items || []).filter(function (i) { return /^(B01|B02|B04|C03|C05|C07|C14|A01|A02|A06|A10|G08)$/.test(i.id); }).map(function (i) { return { id: i.id, ok: i.ok, level: i.level, detail: i.detail }; })
  } : null;
  summarize(result.structural);
  console.log('generateMs=' + result.generateMs);
  console.log('counts=' + JSON.stringify(result.counts));
  console.log('unroutedByCls=' + JSON.stringify(byCls));
  result.unrouted.forEach(function (u) { console.log('  ' + u.id + ' [' + u.cls + '] ' + u.name + ' :: ' + u.a + ' → ' + u.b + ' (' + u.sheets + ')'); });
  console.log('audit=' + JSON.stringify(result.audit, null, 1));
  result.ALL_FIX_OK = allFixOk(result.structural);
}

result.finishedAt = new Date().toISOString();
const outFile = MODE === 'full' ? '_tmp_check_mwess_fix_report.json' : '_tmp_check_mwess_fix_report_' + MODE + '.json';
fs.writeFileSync(path.join(__dirname, outFile), JSON.stringify(result, null, 2));
console.log('result written: out_audit/' + outFile + '  ALL_FIX_OK=' + result.ALL_FIX_OK);
