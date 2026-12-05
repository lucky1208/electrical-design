/* 独立专业审计：不信任内置 audit 的 PASS，直接检查网表完整性 */
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js','evse-mwess-core.js','evse-starring-core.js','evse-grouping-core.js','evse-vendor-kb.js','evse-source.js','evse-geo.js','evse-labelfix.js'].forEach(f => require(path.join(ROOT, f)));

const fam = process.argv[2] || 'grouping';
const d = window.EVSE_GEO.generate({ family: fam });
const byId = {}; d.devices.forEach(x => byId[x.id] = x);
const wired = {};
d.nets.forEach(n => { [n.a, n.b].forEach(ep => { wired[ep.d + ':' + ep.p] = (wired[ep.d + ':' + ep.p]||0)+1; }); });

console.log('==== ' + fam + ' ====');
console.log('内置审计: grade=' + d.audit.grade + ' status=' + d.audit.status + ' blocking=[' + (d.audit.blocking||[]).map(b=>b.id).join(',') + ']');
console.log('devices=' + d.devices.length + ' nets=' + d.nets.length + ' wires=' + d.wires.length + ' unrouted=' + d.nets.filter(n=>n.err).length);

// 1) 悬空引脚（排除 xref/pwr）
const floating = [];
d.devices.forEach(dv => {
  if (dv.xref || dv.pwr || (dv.sym && dv.sym.isXref)) return;
  (dv.sym.pins||[]).forEach(p => {
    const k = dv.id + ':' + p.n;
    if (!wired[k]) floating.push({ dev: dv.id, tag: dv.tag, pin: p.n, name: p.name, k: p.k, sheet: dv.sheet });
  });
});
console.log('\n[1] 悬空引脚总数 = ' + floating.length);
// 按引脚功能分类
const cat = {};
floating.forEach(f => {
  let c = '其他';
  const n = String(f.name||f.pin);
  if (/^A1$|^A2$/.test(f.pin)) c = '线圈A1/A2';
  else if (/CAN|485|S\+|S-|CC1|CC2|CP|PP|EV/.test(n)) c = '通信/导引';
  else if (/24V|V\+|V-|GND|HEAT|电源/.test(n)) c = '辅助电源';
  else if (/OUT|AO|ALM|采样/.test(n)) c = '传感器信号输出';
  else if (/PE/.test(n)) c = 'PE接地';
  cat[c] = (cat[c]||0)+1;
});
console.log('  分类:', JSON.stringify(cat));
// 按器件聚合 top
const byDev = {};
floating.forEach(f => { byDev[f.dev] = (byDev[f.dev]||0)+1; });
console.log('  悬空最多器件:', Object.keys(byDev).sort((a,b)=>byDev[b]-byDev[a]).slice(0,12).map(k=>k+'='+byDev[k]).join(', '));

// 2) 线圈完整性：每个 hasCoil 器件 A1 和 A2 是否都接
const coils = d.devices.filter(x => x.sym.hasCoil);
let coilBad = [];
coils.forEach(c => {
  const a1 = wired[c.id + ':A1'], a2 = wired[c.id + ':A2'];
  if (!a1 || !a2) coilBad.push(c.id + '(A1=' + (a1||0) + ',A2=' + (a2||0) + ')');
});
console.log('\n[2] 线圈回路不完整 = ' + coilBad.length + '/' + coils.length);
if (coilBad.length) console.log('  ' + coilBad.slice(0,20).join(', '));

// 3) 未布线网络
const un = d.nets.filter(n => n.err);
console.log('\n[3] 未布线网络 = ' + un.length);
un.slice(0,15).forEach(n => console.log('  ' + n.id + ' ' + n.name));

// 4) 交叉/端点接触
const c03 = d.audit.items.find(i=>i.id==='C03');
console.log('\n[4] C03: ' + (c03 ? c03.detail : 'n/a'));

// 5) 独立极性短路取证（不直接采用内置 B05 结果）。
// 每条网络只合并网络两端；器件内部的两引脚不会因为同属一个器件而被合并。
const parent = Object.create(null);
function find(k) {
  if (parent[k] == null) parent[k] = k;
  while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; }
  return k;
}
function union(a, b) {
  const ra = find(a), rb = find(b);
  if (ra !== rb) parent[ra] = rb;
}
d.nets.forEach(n => union(n.a.d + ':' + n.a.p, n.b.d + ':' + n.b.p));
const componentPins = Object.create(null);
for (const device of d.devices) {
  if (device.xref || device.pwr || (device.sym && device.sym.isXref)) continue;
  for (const pin of (device.sym && device.sym.pins) || []) {
    const key = device.id + ':' + pin.n;
    if (parent[key] == null) continue;
    const label = String(pin.name || pin.n);
    const rootKey = find(key);
    (componentPins[rootKey] || (componentPins[rootKey] = [])).push(label);
  }
}
const polarityShorts = [];
Object.keys(componentPins).forEach(rootKey => {
  const labels = componentPins[rootKey];
  labels.forEach(label => {
    if (!/\+$/.test(label)) return;
    const negative = label.replace(/\+$/, '-');
    if (labels.includes(negative)) polarityShorts.push(label + '/' + negative);
  });
});
console.log('\n[5] 独立极性短路取证 = ' + polarityShorts.length);
if (polarityShorts.length) console.log('  ' + polarityShorts.slice(0, 20).join(', '));

// 6) 熔断器/接触器额定是否标注（spec 含 RFQ/暂定）
let rfq = 0; d.devices.forEach(x => { if (/RFQ|暂定|待确认/.test(x.spec||'')) rfq++; });
console.log('\n[6] 规格含 RFQ/暂定/待确认 的器件 = ' + rfq + '/' + d.devices.length);

const hardFailures = floating.length || coilBad.length || un.length || polarityShorts.length || (c03 && c03.ok === false);
process.exitCode = hardFailures ? 2 : 0;
