/* ============================================================
 * _tmp_check_mwess.js —— MWESS 网表只读审计辅助脚本（临时，供复核）
 * 用法:
 *   node out_audit/_tmp_check_mwess.js fast   # build()+MWESS.route()，结构/电气一致性检查（秒级）
 *   node out_audit/_tmp_check_mwess.js full   # EVSE_GEO.generate({family:'mwess'})，统计 n.err（约100s+）
 *   node out_audit/_tmp_check_mwess.js sweep  # 参数化扫描 acdcCount 2/4/6 × 功率档位
 * 加载方式与 tests/e2e-scenarios.js loadModules() 一致。
 * 不修改任何引擎文件；结果写入 out_audit/_tmp_check_mwess_result.json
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

function index(design) {
  const byId = {};
  design.devices.forEach(function (d) { byId[d.id] = d; });
  return byId;
}
function pinOf(dv, pn) { return dv && dv.sym && (dv.sym.pins || []).find(function (p) { return p.n === pn; }); }

/* ---- 1. 网表两端器件/引脚存在性 ---- */
function checkEndpoints(design) {
  const byId = index(design);
  const bad = [];
  design.nets.forEach(function (n) {
    ['a', 'b'].forEach(function (side) {
      const e = n[side];
      const dv = byId[e.d];
      if (!dv) { bad.push({ net: n.id, name: n.name, side: side, dev: e.d, err: 'NO_DEVICE' }); return; }
      if (!pinOf(dv, e.p)) bad.push({ net: n.id, name: n.name, side: side, dev: e.d, pin: e.p, err: 'NO_PIN' });
    });
  });
  return bad;
}

/* ---- 2. 引脚重复占用（母排 isBus 与跨页符除外） ---- */
function checkPinReuse(design) {
  const byId = index(design);
  const occ = {};
  design.nets.forEach(function (n) {
    [n.a, n.b].forEach(function (e) {
      const dv = byId[e.d];
      if (!dv || dv.sym.isBus || dv.xref) return;
      const key = e.d + ':' + e.p;
      (occ[key] = occ[key] || []).push(n.id + '(' + (n.name || '') + ')');
    });
  });
  const multi = [];
  Object.keys(occ).forEach(function (k) { if (occ[k].length > 1) multi.push({ pin: k, nets: occ[k] }); });
  return multi;
}

/* ---- 3. 悬空引脚清单（含母排未用抽头；跨页符除外） ---- */
function checkDangling(design) {
  const used = {};
  design.nets.forEach(function (n) { used[n.a.d + ':' + n.a.p] = 1; used[n.b.d + ':' + n.b.p] = 1; });
  const out = [];
  design.devices.forEach(function (dv) {
    if (dv.xref) return;
    (dv.sym.pins || []).forEach(function (p) {
      if (!used[dv.id + ':' + p.n]) out.push({ dev: dv.id, sheet: dv.sheet, pin: p.n, k: p.k, bus: !!dv.sym.isBus, name: dv.name });
    });
  });
  return out;
}

/* ---- 4. 跨页连接符成对闭合（B04 独立复核） ---- */
function checkXrefPairs(design) {
  const byId = index(design);
  const tags = {};
  design.devices.forEach(function (dv) {
    if (!dv.xref) return;
    (tags[dv.xrefTag] = tags[dv.xrefTag] || []).push(dv);
  });
  const problems = [];
  let pairs = 0;
  Object.keys(tags).forEach(function (t) {
    const g = tags[t];
    const a = g.filter(function (q) { return /A$/.test(q.id); });
    const b = g.filter(function (q) { return /B$/.test(q.id); });
    if (a.length !== 1 || b.length !== 1) { problems.push({ tag: t, err: 'PAIR_COUNT', ids: g.map(function (q) { return q.id; }) }); return; }
    pairs++;
    [a[0], b[0]].forEach(function (xr) {
      if (!xr.attach) { problems.push({ tag: t, id: xr.id, err: 'NO_ATTACH' }); return; }
      const anc = byId[xr.attach.d];
      if (!anc) { problems.push({ tag: t, id: xr.id, err: 'ATTACH_DEV_MISSING', dev: xr.attach.d }); return; }
      if (!pinOf(anc, xr.attach.p)) problems.push({ tag: t, id: xr.id, err: 'ATTACH_PIN_MISSING', dev: xr.attach.d, pin: xr.attach.p });
    });
    /* 标注方向复核：A 侧标签应指向 B 侧器件/引脚，反之亦然 */
    const la = '→' + byId[b[0].attach.d].sheet + '/' + b[0].attach.d + ':' + b[0].attach.p;
    const lb = '→' + byId[a[0].attach.d].sheet + '/' + a[0].attach.d + ':' + a[0].attach.p;
    if (a[0].xrefLabel !== la) problems.push({ tag: t, id: a[0].id, err: 'LABEL_MISMATCH', got: a[0].xrefLabel, want: la });
    if (b[0].xrefLabel !== lb) problems.push({ tag: t, id: b[0].id, err: 'LABEL_MISMATCH', got: b[0].xrefLabel, want: lb });
  });
  /* xpair 网络闭合：每条拆网应有 /1 /2 两段且共享 xpair */
  const xp = {};
  design.nets.forEach(function (n) { if (n.xpair) (xp[n.xpair] = xp[n.xpair] || []).push(n.id); });
  Object.keys(xp).forEach(function (k) { if (xp[k].length !== 2) problems.push({ xpair: k, err: 'SPLIT_COUNT', ids: xp[k] }); });
  return { pairs: pairs, splitNets: Object.keys(xp).length, problems: problems };
}

/* ---- 5. 接触器线圈回路闭合（A1/A2 各至少一条网） ---- */
function checkCoils(design) {
  const byId = index(design);
  const occ = {};
  design.nets.forEach(function (n) {
    [n.a, n.b].forEach(function (e) {
      const dv = byId[e.d];
      if (!dv || dv.sym.isBus || dv.xref) return;
      (occ[e.d + ':' + e.p] = occ[e.d + ':' + e.p] || []).push({ net: n.id, other: e === n.a ? n.b : n.a, name: n.name });
    });
  });
  const out = [];
  design.devices.forEach(function (dv) {
    if (!dv.sym.hasCoil) return;
    const a1 = occ[dv.id + ':A1'] || [], a2 = occ[dv.id + ':A2'] || [];
    out.push({
      dev: dv.id, sheet: dv.sheet, name: dv.name,
      a1: a1.map(function (q) { return q.other.d + ':' + q.other.p; }),
      a2: a2.map(function (q) { return q.other.d + ':' + q.other.p; }),
      closed: a1.length > 0 && a2.length > 0
    });
  });
  return out;
}

/* ---- 6. 域混接检查：net.cls 与两端引脚 k 的兼容性 ---- */
function checkDomains(design) {
  const byId = index(design);
  const out = [];
  const fam = function (k) { return (k === 'DC' || k === 'ESS') ? 'DC' : (k === 'AC' ? 'AC' : (k === 'PE' ? 'PE' : 'SIG')); };
  design.nets.forEach(function (n) {
    const A = byId[n.a.d], B = byId[n.b.d];
    const pa = pinOf(A, n.a.p), pb = pinOf(B, n.b.p);
    if (!pa || !pb) return;
    const fa = fam(pa.k), fb = fam(pb.k);
    if (fa !== fb && !(fa === 'SIG' || fb === 'SIG')) {
      out.push({ net: n.id, name: n.name, cls: n.cls, a: n.a.d + ':' + n.a.p + '(' + pa.k + ')', b: n.b.d + ':' + n.b.p + '(' + pb.k + ')' });
    }
    /* 信号类网接到强电子引脚（AC/DC/ESS/PE）也记录，供人工判断 */
    if ((n.cls === 'CTL' || n.cls === 'COMM' || n.cls === 'SAF' || n.cls === 'AUX') && (fa === 'DC' || fb === 'DC' || fa === 'AC' || fb === 'AC' || fa === 'PE' || fb === 'PE')) {
      out.push({ net: n.id, name: n.name, cls: n.cls, note: 'SIG_NET_ON_POWER_PIN', a: n.a.d + ':' + n.a.p + '(' + pa.k + ')', b: n.b.d + ':' + n.b.p + '(' + pb.k + ')' });
    }
  });
  return out;
}

/* ---- 7. 关键拓扑断言（安全链 / 预充 / 双极开断 / 母线极性） ---- */
/* 跨页网被 splitCrossSheet 拆成 /1 /2 两段（经 XR###A/B），此处还原为逻辑网再比对 */
function logicalNets(design) {
  const byId = index(design);
  const pairs = {};
  design.nets.forEach(function (n) { if (n.xpair) (pairs[n.xpair] = pairs[n.xpair] || []).push(n); });
  const out = [];
  const seen = {};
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
function netBetween(design, d1, p1, d2, p2) {
  return logicalNets(design).filter(function (n) {
    return (n.a.d === d1 && n.a.p === p1 && n.b.d === d2 && n.b.p === p2) ||
           (n.a.d === d2 && n.a.p === p2 && n.b.d === d1 && n.b.p === p1);
  });
}
function checkTopology(design) {
  const t = {};
  const has = function (d1, p1, d2, p2) { return netBetween(design, d1, p1, d2, p2).length > 0; };
  /* 安全链串联 */
  t.safetyChain = {
    feed_SB1: has('WBT1', 'SB1.V+', 'SB1', '11'),
    SB1_to_SQ1: has('SB1', '12', 'SQ1', '11'),
    SQ1_to_SR1A1: has('SQ1', '12', 'SR1', 'A1'),
    SR1A2_return: has('SR1', 'A2', 'WBT1', 'SR1.V-'),
    ch1_feed: has('WBT1', 'SR1.V+', 'SR1', '1'),
    ch1_out: has('SR1', '2', 'WBSAFE1', 'SR.S1'),
    ch2_feed: has('WBT2', 'SR1C2.V+', 'SR1', '3'),
    ch2_out: has('SR1', '4', 'WBSAFE2', 'SR.S2')
  };
  t.safetyEnable = ['PMU1', 'PMU2'].map(function (id) { return { dev: id, pin: 'DI_SAFE', ok: has(id, 'DI_SAFE', 'WBSAFE1', id + '.S1') }; })
    .concat(['DCU1', 'DCU2', 'CCU1', 'CCU2'].map(function (id) { return { dev: id, pin: 'EN_SAFE', ok: has(id, 'EN_SAFE', 'WBSAFE1', id + '.S1') }; }))
    .concat(['BCU1', 'BCU2'].map(function (id) { return { dev: id, pin: 'EN_SAFE', ok: has(id, 'EN_SAFE', 'WBSAFE2', id + '.S2') }; }));
  /* 预充支路：KMR+RR 串联后与 KMP 并联 */
  t.precharge = [1, 2].map(function (b) {
    return {
      cab: b,
      KMR1_to_KMP1: has('KMR' + b, '1', 'KMP' + b, '1'),
      KMR2_to_RR1: has('KMR' + b, '2', 'RR' + b, '1'),
      RR2_to_FU1: has('RR' + b, '2', 'FU' + b, '1'),
      KMP2_to_FU1: has('KMP' + b, '2', 'FU' + b, '1'),
      packTop_to_KMP1: has('B' + b + '4', 'P', 'KMP' + b, '1')
    };
  });
  /* 双极开断盘点：每个直流开关设备的接线极 */
  const byId = index(design);
  t.dcSwitchPoles = design.devices.filter(function (dv) {
    return dv.sym.isSwitch && !dv.xref && (dv.sym.pins || []).some(function (p) { return p.k === 'DC' || p.k === 'ESS'; });
  }).map(function (dv) {
    const poles = {};
    (dv.sym.pins || []).forEach(function (p) {
      if (!/^[0-9]+$/.test(p.n)) return;
      const pole = Math.ceil(Number(p.n) / 2);
      poles[pole] = poles[pole] || { name: p.name, pins: [] };
      poles[pole].pins.push(p.n);
    });
    const wired = {};
    design.nets.forEach(function (n) {
      [n.a, n.b].forEach(function (e) {
        if (e.d !== dv.id || !/^[0-9]+$/.test(e.p)) return;
        const pole = Math.ceil(Number(e.p) / 2);
        wired[pole] = (wired[pole] || 0) + 1;
      });
    });
    return { dev: dv.id, name: dv.name, spec: dv.spec, poles: Object.keys(poles).map(function (k) { return { pole: k, name: poles[k].name, nets: wired[k] || 0 }; }) };
  });
  /* 母线极性抽查：WB1/WB2 的 B+/B- 抽头网络名与引脚对应 */
  t.busPolarity = [];
  design.nets.forEach(function (n) {
    const m = /^(WB[12])M(\d+)([+-])$/.exec(n.name || '');
    if (!m) return;
    const busPin = n.a.d === m[1] ? n.a.p : (n.b.d === m[1] ? n.b.p : null);
    const modSide = n.a.d === m[1] ? n.b : n.a;
    const want = m[3] === '+' ? 'B+' : 'B-';
    const ok = busPin === 'M' + m[2] + '.' + want && modSide.p === want;
    if (!ok) t.busPolarity.push({ net: n.id, name: n.name, a: n.a, b: n.b });
  });
  /* 枪回路极性链 */
  t.gunChain = [1, 2].map(function (g) {
    return {
      gun: g,
      railP_fuse: has('RAIL' + g, 'OUT.P', 'FG' + g, '1'),
      fuse_KGP: has('FG' + g, '2', 'KGP' + g, '1'),
      KGP_meter: has('KGP' + g, '2', 'PG' + g, 'I+'),
      meter_gunP: has('PG' + g, 'I-', 'XG' + g, 'DC+'),
      gunN_KGN: has('XG' + g, 'DC-', 'KGN' + g, '1'),
      KGN_hall: has('KGN' + g, '2', 'HG' + g, 'P1'),
      hall_railN: has('HG' + g, 'P2', 'RAIL' + g, 'OUT.N'),
      stick_4pts: has('KF' + g, '1', 'KGP' + g, '1') && has('KF' + g, '2', 'KGP' + g, '2') && has('KF' + g, '3', 'KGN' + g, '1') && has('KF' + g, '4', 'KGN' + g, '2'),
      stick_to_DCU: has('KF' + g, 'AO', 'DCU' + g, 'DI_KF')
    };
  });
  return t;
}

function structural(design, label) {
  const byId = index(design);
  const realDevs = design.devices.filter(function (d) { return !d.xref; });
  const r = {
    label: label,
    devices: design.devices.length,
    realDevices: realDevs.length,
    xrefDevices: design.devices.length - realDevs.length,
    nets: design.nets.length,
    endpointErrors: checkEndpoints(design),
    pinReuse: checkPinReuse(design),
    dangling: checkDangling(design),
    xref: checkXrefPairs(design),
    coils: checkCoils(design),
    domainFlags: checkDomains(design),
    topology: checkTopology(design),
    selfNets: design.nets.filter(function (n) { return n.a.d === n.b.d; }).map(function (n) { return { id: n.id, name: n.name, dev: n.a.d, pins: [n.a.p, n.b.p] }; })
  };
  r.coilOpen = r.coils.filter(function (c) { return !c.closed; });
  r.danglingNonBus = r.dangling.filter(function (x) { return !x.bus; });
  r.danglingBusTaps = r.dangling.filter(function (x) { return x.bus; });
  return r;
}

function summarize(r) {
  console.log('== ' + r.label + ' ==');
  console.log('devices=' + r.devices + ' (real ' + r.realDevices + ' + xref ' + r.xrefDevices + '), nets=' + r.nets);
  console.log('endpointErrors=' + r.endpointErrors.length);
  r.endpointErrors.slice(0, 20).forEach(function (e) { console.log('  ' + JSON.stringify(e)); });
  console.log('pinReuse(non-bus)=' + r.pinReuse.length);
  r.pinReuse.forEach(function (e) { console.log('  ' + e.pin + ' ×' + e.nets.length + ' :: ' + e.nets.join(' | ')); });
  console.log('dangling non-bus=' + r.danglingNonBus.length + ', bus-taps=' + r.danglingBusTaps.length);
  r.danglingNonBus.forEach(function (e) { console.log('  DEV ' + e.dev + ':' + e.pin + ' (' + e.k + ') ' + e.name); });
  r.danglingBusTaps.forEach(function (e) { console.log('  BUS ' + e.dev + ':' + e.pin + ' ' + e.name); });
  console.log('xref pairs=' + r.xref.pairs + ', splitNets=' + r.xref.splitNets + ', problems=' + r.xref.problems.length);
  r.xref.problems.slice(0, 20).forEach(function (e) { console.log('  ' + JSON.stringify(e)); });
  console.log('coils total=' + r.coils.length + ', open=' + r.coilOpen.length);
  r.coilOpen.forEach(function (c) { console.log('  OPEN ' + c.dev + ' A1=' + JSON.stringify(c.a1) + ' A2=' + JSON.stringify(c.a2)); });
  console.log('domainFlags=' + r.domainFlags.length);
  r.domainFlags.forEach(function (e) { console.log('  ' + JSON.stringify(e)); });
  console.log('selfNets=' + r.selfNets.length);
  r.selfNets.forEach(function (e) { console.log('  ' + JSON.stringify(e)); });
  console.log('topology.safetyChain=' + JSON.stringify(r.topology.safetyChain));
  console.log('topology.safetyEnable allOk=' + r.topology.safetyEnable.every(function (x) { return x.ok; }));
  console.log('topology.precharge=' + JSON.stringify(r.topology.precharge));
  console.log('topology.busPolarity bad=' + r.topology.busPolarity.length);
  console.log('topology.gunChain=' + JSON.stringify(r.topology.gunChain));
  console.log('dcSwitchPoles:');
  r.topology.dcSwitchPoles.forEach(function (s) {
    console.log('  ' + s.dev + ' [' + s.spec + '] ' + s.poles.map(function (p) { return p.name + '(p' + p.pole + '):' + p.nets; }).join(' '));
  });
}

const result = { mode: MODE, startedAt: new Date().toISOString() };

if (MODE === 'fast') {
  const t0 = Date.now();
  const d = MW.build({ family: 'mwess' });
  result.buildMs = Date.now() - t0;
  MW.route(d); /* 模块自带简易布线：仅用于暴露 DEV/PIN 错误 */
  result.simpleRouteErr = d.nets.filter(function (n) { return n.err; }).map(function (n) { return { id: n.id, name: n.name, err: n.err }; });
  result.structural = structural(d, 'build({family:mwess}) + MWESS.route');
  summarize(result.structural);
  console.log('simpleRouteErr=' + result.simpleRouteErr.length);
} else if (MODE === 'sweep') {
  result.sweep = [];
  const combos = [];
  [2, 4, 6].forEach(function (n) { [40, 80, 160].forEach(function (kw) { combos.push({ acdcCount: n, acdcKw: kw }); }); });
  combos.push({ acdcCount: 6, dcdcKw: 40 });
  combos.push({ acdcCount: 6, dcdcKw: 160 });
  /* 固定架构参数防篡改测试 */
  combos.push({ acdcCount: 6, gunCount: 4, dcdcCount: 12, essCab: 3, acIn: 3, busV: 750, essPack: 8, pmuCount: 1, dcuCount: 1, ccuCount: 1, gunA: 250, gunRated: 250 });
  combos.forEach(function (par) {
    const p = Object.assign({ family: 'mwess' }, par);
    const d = MW.build(p);
    const ep = checkEndpoints(d);
    const coils = checkCoils(d).filter(function (c) { return !c.closed; });
    const dang = checkDangling(d).filter(function (x) { return !x.bus; });
    const xr = checkXrefPairs(d);
    const np = MW.normalize(p);
    result.sweep.push({
      input: par,
      normalized: { acdcCount: np.acdcCount, acdcKw: np.acdcKw, dcdcKw: np.dcdcKw, dcdcCount: np.dcdcCount, gunCount: np.gunCount, essCab: np.essCab, essPack: np.essPack, acIn: np.acIn, busV: np.busV, gunA: np.gunA, gunRated: np.gunRated, pmuCount: np.pmuCount, dcuCount: np.dcuCount, ccuCount: np.ccuCount },
      devices: d.devices.length, nets: d.nets.length,
      endpointErrors: ep.length, openCoils: coils.length, danglingNonBus: dang.length, xrefProblems: xr.problems.length,
      epDetail: ep.slice(0, 10), coilDetail: coils.map(function (c) { return c.dev; }), dangDetail: dang.slice(0, 20)
    });
    console.log(JSON.stringify(result.sweep[result.sweep.length - 1]));
  });
} else if (MODE === 'full') {
  const t0 = Date.now();
  const d = global.window.EVSE_GEO.generate({ family: 'mwess' });
  result.generateMs = Date.now() - t0;
  result.structural = structural(d, 'EVSE_GEO.generate({family:mwess})');
  const errs = d.nets.filter(function (n) { return n.err; });
  result.unrouted = errs.map(function (n) {
    const A = d.map ? d.map[n.a.d] : null, B = d.map ? d.map[n.b.d] : null;
    return {
      id: n.id, name: n.name, cls: n.cls, err: n.err,
      a: n.a.d + ':' + n.a.p, b: n.b.d + ':' + n.b.p,
      sheets: (A ? A.sheet : '?') + '→' + (B ? B.sheet : '?'),
      cross: !!(A && B && A.sheet !== B.sheet)
    };
  });
  const byCls = {}, bySheet = {}, byKind = {};
  result.unrouted.forEach(function (u) {
    byCls[u.cls] = (byCls[u.cls] || 0) + 1;
    bySheet[u.sheets] = (bySheet[u.sheets] || 0) + 1;
    const kind = /CAN/.test(u.name) ? 'CAN' : /PE/.test(u.name) ? 'PE' : /coil|线圈/.test(u.name) ? '线圈回线' : /KF|粘连/.test(u.name) ? '粘连检测' : /24V|V\+|V-/.test(u.name) ? '24V分配' : /L1|L2|L3|AC|相/.test(u.name) ? '交流' : '其他';
    byKind[kind] = (byKind[kind] || 0) + 1;
  });
  result.unroutedByCls = byCls; result.unroutedBySheet = bySheet; result.unroutedByKind = byKind;
  result.audit = d.audit ? { grade: d.audit.grade, status: d.audit.status, blocking: (d.audit.blocking || []).map(function (b) { return b.id || b; }), violations: d.audit.violations } : null;
  summarize(result.structural);
  console.log('generateMs=' + result.generateMs);
  console.log('unrouted=' + result.unrouted.length + ' byCls=' + JSON.stringify(byCls) + ' byKind=' + JSON.stringify(byKind));
  console.log('bySheet=' + JSON.stringify(bySheet));
  result.unrouted.forEach(function (u) { console.log('  ' + u.id + ' [' + u.cls + '] ' + u.name + ' :: ' + u.a + ' → ' + u.b + ' (' + u.sheets + ')' + (u.cross ? ' CROSS' : '')); });
  console.log('audit=' + JSON.stringify(result.audit));
}

result.finishedAt = new Date().toISOString();
/* full 模式写基础名（后台任务已按此名启动）；fast/sweep 写带模式后缀的文件避免互相覆盖 */
const outFile = MODE === 'full' ? '_tmp_check_mwess_result.json' : '_tmp_check_mwess_result_' + MODE + '.json';
fs.writeFileSync(path.join(__dirname, outFile), JSON.stringify(result, null, 2));
console.log('result written: out_audit/' + outFile);
