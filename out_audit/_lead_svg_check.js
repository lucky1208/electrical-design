/* lead SVG 保真度验证：渲染产物与 design 数据逐项比对（无视觉条件下的程序化验收） */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js', 'evse-render.js', 'evse-sim.js'].forEach(f => require(path.join(ROOT, f)));
const e2e = require(path.join(ROOT, 'tests', 'e2e-scenarios.js'));
const SVGDIR = path.join(__dirname, '_lead_svg');

/* 从 SVG 提取 wireview path 的 d 属性 */
function parseWirePaths(svg) {
  const out = {};
  const re = /<path data-k="wireview"[^>]*data-id="([^"]+)"[^>]*d="([^"]+)"/g;
  let m;
  while ((m = re.exec(svg))) out[m[1]] = m[2];
  return out;
}
function countArcs(d) { return (d.match(/A /g) || []).length; }
function pathEnds(d) {
  const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
  /* M x y ... 最后两个数 */
  return { start: [nums[0], nums[1]], end: [nums[nums.length - 2], nums[nums.length - 1]] };
}

const report = {};
Object.keys(e2e.SCENARIOS).forEach(key => {
  /* 复用 full_verify 导出的设计数据（同版本引擎确定性生成，避免重复 generate） */
  const dumpFile = path.join(__dirname, '_lead_' + key + '-design.json');
  if (!fs.existsSync(dumpFile)) { console.log(key + ': design dump missing, run _lead_full_verify.js first'); return; }
  const d = JSON.parse(fs.readFileSync(dumpFile, 'utf8'));
  d.map = {}; d.devices.forEach(q => { d.map[q.id] = q; });
  const perSheet = {};
  d.sheets.forEach(s => {
    const svgFile = path.join(SVGDIR, key + '_sheet' + s.no + '.svg');
    if (!fs.existsSync(svgFile)) { perSheet[s.no] = { error: 'SVG missing' }; return; }
    const svg = fs.readFileSync(svgFile, 'utf8');
    const paths = parseWirePaths(svg);
    const wires = d.wires.filter(w => w.sheet === s.no);
    const hops = (d.hops || []).filter(h => h.sheet === s.no);
    const juncs = (d.junctions || []).filter(j => j.sheet === s.no);
    let missingPath = 0, arcMismatch = 0, endMismatch = 0, horizHopWires = 0, horizHopDrawn = 0;
    const examples = [];
    wires.forEach(w => {
      const pd = paths[w.id];
      if (!pd) { missingPath++; if (examples.length < 5) examples.push('missing path ' + w.id); return; }
      const wHops = hops.filter(h => h.w === w.id);
      const arcs = countArcs(pd);
      if (arcs !== wHops.length) { arcMismatch++; if (examples.length < 8) examples.push('arcs ' + w.id + ' svg=' + arcs + ' data=' + wHops.length); }
      /* 端点比对（允许 0.6 误差：n2 取整） */
      const pe = pathEnds(pd);
      const p0 = w.pts[0], pN = w.pts[w.pts.length - 1];
      if (Math.abs(pe.start[0] - p0[0]) > 0.6 || Math.abs(pe.start[1] - p0[1]) > 0.6 ||
          Math.abs(pe.end[0] - pN[0]) > 0.6 || Math.abs(pe.end[1] - pN[1]) > 0.6) {
        endMismatch++; if (examples.length < 8) examples.push('ends ' + w.id);
      }
      /* 水平段跨越绘制验证：hop 落在水平段上 */
      const sg = global.EVSE_GEO.segsOf(w.pts);
      wHops.forEach(h => {
        const onHoriz = sg.some(q => !q.v && Math.abs(q.y1 - h.y) < 0.6 && h.x > Math.min(q.x1, q.x2) + 1 && h.x < Math.max(q.x1, q.x2) - 1);
        if (onHoriz) { horizHopWires++; if (arcs >= wHops.length) horizHopDrawn++; }
      });
    });
    const juncSvg = (svg.match(/data-k="junc"/g) || []).length / 2; /* 每个结点 2 圆（本体+命中） */
    const devSvg = (svg.match(/data-k="dev"/g) || []).length;
    const devs = d.devices.filter(q => q.sheet === s.no && q.x != null);
    perSheet[s.no] = {
      wires: wires.length, paths: Object.keys(paths).length, missingPath,
      hopsData: hops.length, arcMismatch, endMismatch,
      horizHops: horizHopWires, horizHopDrawn,
      juncData: juncs.length, juncSvg,
      devData: devs.length, devSvg,
      examples
    };
  });
  report[key] = perSheet;
  console.log('=== ' + key + ' ===');
  Object.keys(perSheet).forEach(no => {
    const r = perSheet[no];
    console.log('sheet' + no + ': wires=' + r.wires + '/' + r.paths + ' missing=' + r.missingPath + ' arcMismatch=' + r.arcMismatch + ' endMismatch=' + r.endMismatch + ' horizHops=' + r.horizHopDrawn + '/' + r.horizHops + ' junc=' + r.juncSvg + '/' + r.juncData + ' dev=' + r.devSvg + '/' + r.devData + (r.examples.length ? ' ex=' + JSON.stringify(r.examples) : ''));
  });
});
fs.writeFileSync(path.join(__dirname, '_lead_svg_check.json'), JSON.stringify(report, null, 1));
console.log('SVG CHECK DONE');
