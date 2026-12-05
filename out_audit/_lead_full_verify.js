/* lead 完整验证：两场景 generate + 审计产物 + 全页 SVG + 仿真统计 */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js', 'evse-render.js', 'evse-sim.js'].forEach(f => require(path.join(ROOT, f)));
const e2e = require(path.join(ROOT, 'tests', 'e2e-scenarios.js'));
const OUT = __dirname;
const SVGDIR = path.join(OUT, '_lead_svg');
fs.mkdirSync(SVGDIR, { recursive: true });

const summary = {};
Object.keys(e2e.SCENARIOS).forEach(key => {
  console.log('generating ' + key + ' ...');
  const run = e2e.runScenario(key);
  const d = run.design;
  const a = e2e.artifact(run);
  fs.writeFileSync(path.join(OUT, '_lead_' + key + '-audit.json'), JSON.stringify(a, null, 2));
  d.sheets.forEach(s => {
    const svg = global.EVSE_RENDER.fullSVG(d, s.no, { pinNo: true, pinName: true, devName: true });
    fs.writeFileSync(path.join(SVGDIR, key + '_sheet' + s.no + '.svg'), svg);
  });
  /* 导出设计数据供 SVG 保真度校验复用（避免重复 generate） */
  fs.writeFileSync(path.join(OUT, '_lead_' + key + '-design.json'), JSON.stringify({
    sheets: d.sheets, devices: d.devices.map(q => ({ id: q.id, sheet: q.sheet, x: q.x, y: q.y, tag: q.tag, w: q.sym.w, h: q.sym.h })),
    wires: d.wires, hops: d.hops, junctions: d.junctions,
    nets: d.nets.map(n => ({ id: n.id, name: n.name, cls: n.cls, a: n.a, b: n.b, err: n.err || null }))
  }));
  const sim = global.EVSE_SIM.computeLive(d);
  summary[key] = {
    ms: run.ms, devices: a.devices, nets: a.nets, wires: a.wires, unrouted: a.unrouted,
    grade: a.grade, status: a.status, blocking: a.blocking, violations: a.violations,
    simLive: sim.liveCount, simSrc: sim.srcCount,
    failedItems: a.items.filter(i => i.ok === false).map(i => i.id + '[' + i.level + '] ' + i.detail)
  };
  console.log(key + ': ' + a.ms + 'ms dev=' + a.devices + ' nets=' + a.nets + ' wires=' + a.wires + ' unrouted=' + a.unrouted + ' ' + a.grade + '/' + a.status + ' blocking=' + a.blocking.join(',') + ' violations=' + JSON.stringify(a.violations));
});
fs.writeFileSync(path.join(OUT, '_lead_full_verify_summary.json'), JSON.stringify(summary, null, 1));
console.log('DONE. SVGs in ' + SVGDIR);
