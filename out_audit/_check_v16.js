/* V16 自检：自定义外形符号 + routeNets 复制粘贴布线 */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js', 'evse-render.js'].forEach(f => require(path.join(ROOT, f)));
const C = global.EVSE_CORE, G = global.EVSE_GEO, R = global.EVSE_RENDER;
let fail = 0;
const ok = (cond, label, extra) => { console.log((cond ? '  ✔ ' : '  ✘ ') + label + (extra ? ' — ' + extra : '')); if (!cond) fail++; };

console.log('1) 各外形符号：构造 / 规整 / 渲染');
C.BOX_BODIES.concat(['custom-shapes']).forEach(k => {
  const spec = {
    w: k === 'ground' ? 44 : 60, minH: 70, body: k === 'custom-shapes' ? 'none' : k,
    shapes: k === 'custom-shapes' ? [['L', 0, 0, 0, 20], ['CF', 30, 35, 2], ['P', 'M 10 10 L 20 20']] : [],
    top: [{ n: '1', name: '1', k: 'DC', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'DC', t: 'out' }]
  };
  let sym, err = null;
  try { sym = C.makeBox(spec); C.normSym(JSON.parse(JSON.stringify(sym))); } catch (e) { err = e.message; }
  ok(!err, k + ' 构造+规整', err);
  if (err) return;
  const dev = { id: 'T1', tag: 'T1', name: '测试', spec: 'x', sym: sym, x: 100, y: 100, sheet: 1 };
  let svg = '';
  try { svg = R.fullSVG({ sheets: [{ no: 1, id: 'S1', title: 't', frame: { x: 0, y: 0, w: 600, h: 400 } }], devices: [dev], wires: [], hops: [], junctions: [], boxes: [], nets: [], params: { name: 't' }, status: 'CONCEPT_DRAFT', audit: { blocking: [] } }, 1, {}); } catch (e) { err = e.message; }
  ok(!err && /<svg/.test(svg) && svg.indexOf('data-id="T1"') > 0, k + ' 渲染为 SVG', err || (svg.length + ' bytes'));
  /* 无边框外形不应出现符号方框（R 0 0 w h）——除非 body 本身是矩形类 */
  const rectOnly = k === 'rect' || k === 'round';
  const hasBoxRect = sym.draw.some(pr => pr[0] === 'R' && pr[1] === 0 && pr[2] === 0 && Math.abs(pr[3] - sym.w) < 0.01 && Math.abs(pr[4] - sym.h) < 0.01);
  ok(rectOnly ? hasBoxRect : !hasBoxRect, k + (rectOnly ? ' 有外框（应为矩形）' : ' 无外框（符合无边框要求）'));
});

console.log('2) 无边框开关：引脚在上下边、尺寸可小');
const sw = C.makeBox({ w: 30, minH: 60, body: 'switch_no', top: [{ n: '1', name: '1', k: 'AC', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'AC', t: 'out' }] });
ok(sw.pins.length === 2, '开关两个引脚');
ok(sw.pins[0].d === 'N' && sw.pins[1].d === 'S', '引脚在 上(N)/下(S) 边', sw.pins.map(p => p.d).join('/'));
ok(sw.w === 30 && sw.h >= 60, '尺寸可窄（w=30）', 'w=' + sw.w + ' h=' + sw.h);

console.log('3) routeNets：只为新网布线，不动既有走线');
const d = {
  params: { family: 'evse' }, sheets: [{ no: 1, id: 'S1', title: 't', frame: { x: 0, y: 0, w: 900, h: 700 } }],
  devices: [
    { id: 'A', tag: 'A', name: 'a', sheet: 1, x: 100, y: 100, sym: C.makeBox({ w: 80, minH: 60, left: [{ n: '1', name: '1', k: 'DC', t: 'out' }] }) },
    { id: 'B', tag: 'B', name: 'b', sheet: 1, x: 500, y: 300, sym: C.makeBox({ w: 80, minH: 60, left: [{ n: '1', name: '1', k: 'DC', t: 'in' }] }) }
  ],
  nets: [{ id: 'N1', name: 'old', cls: 'DC', a: { d: 'A', p: '1' }, b: { d: 'B', p: '1' } }],
  wires: [{ id: 'W-N1', net: 'N1', cls: 'DC', name: 'old', sheet: 1, pts: [[80, 130], [60, 130], [60, 330], [490, 330]], a: { d: 'A', p: '1', x: 80, y: 130, d: 'W' }, b: { d: 'B', p: '1', x: 490, y: 330, d: 'W' }, via: 'manual' }],
  boxes: [], hops: [], junctions: [], soft: { 1: [] }
};
d.map = {}; d.devices.forEach(x => { if (x.sym) C.normSym(x.sym); d.map[x.id] = x; });
const oldPts = JSON.stringify(d.wires[0].pts);
d.nets.push({ id: 'N2', name: 'copy', cls: 'DC', a: { d: 'A', p: '1' }, b: { d: 'B', p: '1' } });
const made = G.routeNets(d, ['N2']);
ok(made === 1, '新网已布线', 'made=' + made);
ok(d.wires.length === 2, '走线条数 1→2');
ok(JSON.stringify(d.wires[0].pts) === oldPts, '既有走线未被改动');
ok(!d.nets[1].err, '新网无布线错误');

console.log('\n' + (fail ? ('✘ 失败 ' + fail + ' 项') : '✔ 全部通过'));
process.exit(fail ? 1 : 0);