/* lead: EVSE 单场景快速迭代验证 */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js', 'evse-render.js', 'evse-sim.js'].forEach(f => require(path.join(ROOT, f)));
const e2e = require(path.join(ROOT, 'tests', 'e2e-scenarios.js'));
const run = e2e.runScenario('evse');
const d = run.design;
const a = e2e.artifact(run);
fs.writeFileSync(path.join(__dirname, '_lead_evse-audit.json'), JSON.stringify(a, null, 2));
fs.writeFileSync(path.join(__dirname, '_lead_evse-design.json'), JSON.stringify({
  sheets: d.sheets, devices: d.devices.map(q => ({ id: q.id, sheet: q.sheet, x: q.x, y: q.y, tag: q.tag, w: q.sym.w, h: q.sym.h })),
  wires: d.wires, hops: d.hops, junctions: d.junctions,
  nets: d.nets.map(n => ({ id: n.id, name: n.name, cls: n.cls, a: n.a, b: n.b, err: n.err || null }))
}));
d.sheets.forEach(s => {
  fs.writeFileSync(path.join(__dirname, '_lead_svg', 'evse_sheet' + s.no + '.svg'), global.EVSE_RENDER.fullSVG(d, s.no, { pinNo: true, pinName: true, devName: true }));
});
const h = {}; d.wires.forEach(w => { h[w.via || 'normal'] = (h[w.via || 'normal'] || 0) + 1; });
console.log('evse: ' + run.ms + 'ms dev=' + a.devices + ' nets=' + a.nets + ' unrouted=' + a.unrouted + ' ' + a.grade + '/' + a.status + ' blocking=' + a.blocking.join(',') + ' violations=' + JSON.stringify(a.violations));
console.log('via=' + JSON.stringify(h));
a.items.filter(i => i.ok === false).forEach(i => console.log(i.id + ' [' + i.level + '] ' + i.detail));
