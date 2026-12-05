/* 临时审计脚本（只读审计产物，供 lead 复核）
 * 用法: node out_audit/_tmp_check_evse.js
 * 直接 require evse-core.js 调 build()（不走 60s 的 EVSE_GEO.generate）。
 * 检查: 器件/引脚存在性、引脚重复占用、悬空引脚、域标注、重复位号、
 *       辅助电源取电点连通性、预充支路并联对象、安全链串并联、轨分配。
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'evse-core.js'));
const CORE = global.window.EVSE_CORE;

const SCEN = {
  default: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' },
  guns1: { std: 'gb', kw: 240, guns: 1, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' },
  guns6: { std: 'gb', kw: 240, guns: 6, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' },
  mod30: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 30, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' },
  mod80: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 80, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' },
  mod20kw60: { std: 'gb', kw: 60, guns: 1, gunA: 125, moduleKw: 20, ess: false, essKwh: 200, essClusters: 2, coupling: 'dc' },
  cl1: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 1, coupling: 'dc' },
  cl3: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 3, coupling: 'dc' },
  noess: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: false, essKwh: 200, essClusters: 2, coupling: 'dc' },
  accoup: { std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'ac' },
  ccs2: { std: 'ccs2', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' }
};

function isBus(d) { return !!(d.sym && d.sym.isBus); }
function isAux(d) { return d.xref === true || /^PF\d/.test(d.id) || /^XR\d/.test(d.id); }

function check(name, par) {
  const t0 = Date.now();
  const b = CORE.build(par);
  const D = b.devices, N = b.nets;
  const byId = {}; D.forEach(d => { byId[d.id] = d; });
  const pinOf = (d, p) => d && d.sym && d.sym.pins.filter(q => q.n === p)[0];
  const r = { scenario: name, ms: Date.now() - t0, devices: D.length, nets: N.length, modCount: b.modCount, modShown: b.modShown,
    missingDev: [], missingPin: [], dupPinUse: [], dangling: [], domainMismatch: [], dupDevId: [], selfLoop: [], dupNetName: [], rails: {}, notes: [] };

  const dup = {}; D.forEach(d => { dup[d.id] = (dup[d.id] || 0) + 1; });
  Object.keys(dup).forEach(k => { if (dup[k] > 1) r.dupDevId.push(k + 'x' + dup[k]); });

  const use = {}; // dev:pin -> [net ids]
  const nameCnt = {};
  N.forEach(nn => {
    nameCnt[nn.name] = (nameCnt[nn.name] || 0) + 1;
    if (nn.a.d === nn.b.d && nn.a.p === nn.b.p) r.selfLoop.push(nn.id + ' ' + nn.name);
    [nn.a, nn.b].forEach(ep => {
      const d = byId[ep.d];
      if (!d) { r.missingDev.push(nn.id + ' ' + nn.name + ' -> ' + ep.d + ':' + ep.p); return; }
      const pn = pinOf(d, ep.p);
      if (!pn) { r.missingPin.push(nn.id + ' ' + nn.name + ' -> ' + ep.d + ':' + ep.p); return; }
      const key = ep.d + ':' + ep.p;
      (use[key] = use[key] || []).push(nn.id + '(' + nn.cls + ',' + nn.name + ')');
      if (pn.k && nn.cls && pn.k !== nn.cls && !(pn.k === 'CTL' && nn.cls === 'AUX') && !(pn.k === 'AUX' && nn.cls === 'CTL')) {
        r.domainMismatch.push(nn.id + ' ' + nn.name + ' ' + ep.d + ':' + ep.p + ' pin.k=' + pn.k + ' net.cls=' + nn.cls);
      }
    });
  });
  Object.keys(nameCnt).forEach(k => { if (nameCnt[k] > 1) r.dupNetName.push(k + 'x' + nameCnt[k]); });
  Object.keys(use).forEach(key => {
    const d = byId[key.split(':')[0]];
    if (use[key].length > 1 && !isBus(d) && !isAux(d)) r.dupPinUse.push(key + ' x' + use[key].length + ' :: ' + use[key].join(' | '));
  });
  D.forEach(d => {
    if (isBus(d) || isAux(d)) return;
    (d.sym.pins || []).forEach(pn => {
      if (!use[d.id + ':' + pn.n]) r.dangling.push(d.id + ':' + pn.n + '(' + pn.name + ',k=' + pn.k + ')');
    });
  });

  /* 电源旗标轨统计 */
  D.forEach(d => { if (d.pwr) { (r.rails[d.pwr] = r.rails[d.pwr] || []).push(d.id + '->' + (d.attach ? d.attach.d + ':' + d.attach.p : '?')); } });

  /* 连通性：net 端点 + 母排同 bar 内部连通；开关/接触器触头视为断开 */
  const parent = {};
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (x, y) => { const a = find(x), c = find(y); if (a !== c) parent[a] = c; };
  const node = (d, p) => d + ':' + p;
  D.forEach(d => (d.sym.pins || []).forEach(pn => { parent[node(d.id, pn.n)] = node(d.id, pn.n); }));
  D.forEach(d => { if (isBus(d)) { const bars = {}; d.sym.pins.forEach(pn => { const bar = pn.n.split('.').pop(); (bars[bar] = bars[bar] || []).push(pn.n); }); Object.keys(bars).forEach(bar => { for (let i = 1; i < bars[bar].length; i++) union(node(d.id, bars[bar][0]), node(d.id, bars[bar][i])); }); } });
  N.forEach(nn => { if (byId[nn.a.d] && byId[nn.b.d]) union(node(nn.a.d, nn.a.p), node(nn.b.d, nn.b.p)); });
  /* 跨页符按 xrefTag 配对连通；电源旗标按轨名连通 */
  const xtags = {}, railsU = {};
  D.forEach(d => {
    if (d.xrefTag) (xtags[d.xrefTag] = xtags[d.xrefTag] || []).push(d.id);
    if (d.pwr) (railsU[d.pwr] = railsU[d.pwr] || []).push(d.id);
  });
  Object.keys(xtags).forEach(t => { for (let i = 1; i < xtags[t].length; i++) union(node(xtags[t][0], '1'), node(xtags[t][i], '1')); });
  Object.keys(railsU).forEach(t => { for (let i = 1; i < railsU[t].length; i++) union(node(railsU[t][0], '1'), node(railsU[t][i], '1')); });
  r.auxFeed = {};
  ['T1:L', 'T1:N', 'T2:L', 'T2:N'].forEach(k => {
    const comp = find(k);
    const reach = Object.keys(parent).filter(x => find(x) === comp);
    r.auxFeed[k] = { reachesXT1: reach.some(x => x.startsWith('XT1:')), reachesKM1line: reach.some(x => x === 'KM1:1' || x === 'KM1:3' || x === 'KM1:5' || x === 'KM1:7'), members: reach.filter(x => /^(XT1|QS1|QF1|KM1|WB1|T1|T2|RCM1|PJ1|FE1|FV1|QF2)/.test(x)).sort() };
  });

  /* 预充支路并联对象：KB{i}R.1 接在哪？应与主接触器进侧同节点（熔断器负载侧） */
  r.precharge = [];
  if (par.ess !== false) {
    const cl = Math.max(1, Math.min(4, Math.round(par.essClusters || 2)));
    for (let i = 1; i <= cl; i++) {
      const preIn = N.filter(nn => (nn.a.d === 'KB' + i + 'R' && nn.a.p === '1') || (nn.b.d === 'KB' + i + 'R' && nn.b.p === '1'));
      const mainIn = N.filter(nn => (nn.a.d === 'KB' + i + 'P' && nn.a.p === '1') || (nn.b.d === 'KB' + i + 'P' && nn.b.p === '1'));
      const preNode = preIn.map(nn => nn.a.d === 'KB' + i + 'R' ? nn.b.d + ':' + nn.b.p : nn.a.d + ':' + nn.a.p);
      const mainNode = mainIn.map(nn => nn.a.d === 'KB' + i + 'P' ? nn.b.d + ':' + nn.b.p : nn.a.d + ':' + nn.a.p);
      r.precharge.push({ cluster: i, prechargeFrom: preNode, mainContactorBusSide: mainNode,
        bypassesFuse: preNode.some(x => x === 'FB' + i + ':2' || x === 'GB' + i + ':+') });
    }
  }

  /* 安全链：SB1/SQ1 的 12 脚去向 */
  r.safety = N.filter(nn => /SB1|SQ1/.test(nn.a.d) || /SB1|SQ1/.test(nn.b.d)).map(nn => nn.name + ' :: ' + nn.a.d + ':' + nn.a.p + ' -> ' + nn.b.d + ':' + nn.b.p + ' [' + nn.cls + ']');
  const sb12 = N.filter(nn => (nn.a.d === 'SB1' && nn.a.p === '12') || (nn.b.d === 'SB1' && nn.b.p === '12'));
  const sq11 = N.filter(nn => (nn.a.d === 'SQ1' && nn.a.p === '11') || (nn.b.d === 'SQ1' && nn.b.p === '11'));
  r.safetySeries = sb12.some(nn => (nn.a.d === 'SB1' ? nn.b.d : nn.a.d) === 'SQ1');

  /* 24V- 与 12V- 是否共轨 */
  r.railBond = { '24V-': (r.rails['24V-'] || []).length, '12V-': (r.rails['12V-'] || []).length,
    bonded: N.some(nn => { const a = nn.a, b2 = nn.b; return (a.d === 'T1' && a.p === 'V-' && b2.d === 'T2' && b2.p === 'V-') || (a.d === 'T2' && a.p === 'V-' && b2.d === 'T1' && b2.p === 'V-'); }) };

  /* 枪 A+/A- 引脚 */
  const xs1 = byId['XS1'];
  r.gunPins = xs1 ? xs1.sym.pins.map(p => p.n) : [];
  /* 电子锁回路跨域检查：YV1:V- (12V-轨) 是否与 T1:V- (24V-轨) 连通 */
  r.lockReturn = {
    yvVminusNode: find('YV1:V-'), t1VminusNode: find('T1:V-'), t2VminusNode: find('T2:V-'),
    bonded24minus12minus: find('T1:V-') === find('T2:V-'),
    yvVplusDrivenBy: N.filter(nn => (nn.a.d === 'YV1' && nn.a.p === 'V+') || (nn.b.d === 'YV1' && nn.b.p === 'V+')).map(nn => nn.a.d === 'YV1' ? nn.b.d + ':' + nn.b.p : nn.a.d + ':' + nn.a.p)
  };
  /* 枪直流链存在性：WB2→FU→KP→XS 与 WB2→KN→XS */
  r.gunChain = N.filter(nn => /DC-G1-(FU|FU-KP|KP-GUN|KN|KN-GUN)$/.test(nn.name)).map(nn => nn.name + ' :: ' + nn.a.d + ':' + nn.a.p + ' -> ' + nn.b.d + ':' + nn.b.p);
  return r;
}

const out = {};
Object.keys(SCEN).forEach(k => { out[k] = check(k, SCEN[k]); });
const reportPath = path.join(__dirname, '_tmp_check_evse_report.json');
fs.writeFileSync(reportPath, JSON.stringify(out, null, 2));
/* 控制台摘要 */
Object.keys(out).forEach(k => {
  const r = out[k];
  console.log('=== ' + k + ' === dev=' + r.devices + ' nets=' + r.nets + ' modCount=' + r.modCount + '/' + r.modShown + ' (' + r.ms + 'ms)');
  console.log(' missingDev=' + r.missingDev.length + ' missingPin=' + r.missingPin.length + ' dupDevId=' + r.dupDevId.length + ' selfLoop=' + r.selfLoop.length + ' dupNetName=' + r.dupNetName.length);
  if (r.missingDev.length) console.log('  missingDev: ' + JSON.stringify(r.missingDev));
  if (r.missingPin.length) console.log('  missingPin: ' + JSON.stringify(r.missingPin));
  if (r.dupDevId.length) console.log('  dupDevId: ' + JSON.stringify(r.dupDevId));
  if (r.dupNetName.length) console.log('  dupNetName: ' + JSON.stringify(r.dupNetName.slice(0, 10)));
  console.log(' dupPinUse(non-bus)=' + r.dupPinUse.length + ' dangling=' + r.dangling.length + ' domainMismatch=' + r.domainMismatch.length);
  if (r.dangling.length) console.log('  dangling: ' + JSON.stringify(r.dangling));
  if (k !== 'default') console.log('  auxFeed.T1:L reachesXT1=' + r.auxFeed['T1:L'].reachesXT1 + ' reachesKM1line=' + r.auxFeed['T1:L'].reachesKM1line + ' members=' + JSON.stringify(r.auxFeed['T1:L'].members));
  if (k === 'default') {
    console.log(' --- dupPinUse detail ---'); r.dupPinUse.forEach(x => console.log('  ' + x));
    console.log(' --- dangling detail ---'); r.dangling.forEach(x => console.log('  ' + x));
    console.log(' --- domainMismatch detail ---'); r.domainMismatch.forEach(x => console.log('  ' + x));
    console.log(' --- auxFeed ---'); console.log(JSON.stringify(r.auxFeed, null, 1));
    console.log(' --- precharge ---'); console.log(JSON.stringify(r.precharge, null, 1));
    console.log(' --- safety ---'); console.log(JSON.stringify(r.safety, null, 1)); console.log(' safetySeries=' + r.safetySeries);
    console.log(' --- railBond ---'); console.log(JSON.stringify(r.railBond));
    console.log(' --- gunPins XS1 ---'); console.log(JSON.stringify(r.gunPins));
    console.log(' --- lockReturn ---'); console.log(JSON.stringify(r.lockReturn, null, 1));
    console.log(' --- gunChain G1 ---'); console.log(JSON.stringify(r.gunChain, null, 1));
    console.log(' --- rails ---'); Object.keys(r.rails).forEach(rk => console.log('  ' + rk + ' x' + r.rails[rk].length + ': ' + r.rails[rk].join(', ')));
  }
});
console.log('report -> ' + reportPath);
