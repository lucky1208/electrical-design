/* 生成接触器/继电器/开关符号样张（SVG + 说明），供人工目视验收 */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js', 'evse-render.js'].forEach(f => require(path.join(ROOT, f)));
const C = global.EVSE_CORE, R = global.EVSE_RENDER;

const acPins = (n) => {
  const top = [], bot = [];
  for (let i = 1; i <= n * 2; i++) {
    (i % 2 === 1 ? top : bot).push({ n: String(i), name: String(i), k: 'AC', t: i % 2 === 1 ? 'in' : 'out' });
  }
  return { top, bottom: bot };
};
const coil = [{ n: 'A1', name: 'A1', k: 'CTL', t: 'in' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in' }];
const mk = (o) => C.makeBox(Object.assign({ w: 96, minH: 76 }, o));

/* 横向（左进右出）：主触头 1/3/5 左、2/4/6 右，线圈 A1/A2 下 */
const acPinsH = (n) => {
  const left = [], right = [];
  for (let i = 1; i <= n * 2; i++) {
    (i % 2 === 1 ? left : right).push({ n: String(i), name: String(i), k: 'AC', t: i % 2 === 1 ? 'in' : 'out' });
  }
  return { left, right };
};
const coilB = [{ n: 'A1', name: 'A1', k: 'CTL', t: 'in' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in' }];
const mkH = (o) => C.makeBox(Object.assign({ w: 116, minH: 80, title: '' }, o));

const specs = [
  ['★接触器 3 极·横向·断开', mkH(Object.assign({ body: 'contactor3', dir: 'h', closed: false }, acPinsH(3), { bottom: coilB }))],
  ['★接触器 3 极·横向·闭合', mkH(Object.assign({ body: 'contactor3', dir: 'h', closed: true }, acPinsH(3), { bottom: coilB }))],
  ['接触器 3 极·竖向·断开（备选）', mk(Object.assign({ body: 'contactor3', dir: 'v', closed: false, title: '' }, acPins(3), { left: [] }))],
  ['接触器 3 极·竖向·闭合（备选）', mk(Object.assign({ body: 'contactor3', dir: 'v', closed: true, title: '' }, acPins(3), { left: [] }))],
  ['继电器 · 线圈+触点', C.makeBox({ w: 96, minH: 76, body: 'relay', closed: false, title: '', top: [{ n: '1', name: '1', k: 'CTL', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'CTL', t: 'out' }], left: [{ n: 'A1', name: 'A1', k: 'CTL', t: 'in' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in' }] })],
  ['开关·横向·断开', C.makeBox({ w: 76, minH: 44, body: 'switch_no', dir: 'h', closed: false, title: '', left: [{ n: '1', name: '1', k: 'AC', t: 'in' }], right: [{ n: '2', name: '2', k: 'AC', t: 'out' }] })],
  ['开关·横向·闭合', C.makeBox({ w: 76, minH: 44, body: 'switch_no', dir: 'h', closed: true, title: '', left: [{ n: '1', name: '1', k: 'AC', t: 'in' }], right: [{ n: '2', name: '2', k: 'AC', t: 'out' }] })],
  ['开关 · 断开（斜刀）', C.makeBox({ w: 44, minH: 70, body: 'switch_no', closed: false, title: '', top: [{ n: '1', name: '1', k: 'AC', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'AC', t: 'out' }] })],
  ['开关 · 闭合（直通）', C.makeBox({ w: 44, minH: 70, body: 'switch_no', closed: true, title: '', top: [{ n: '1', name: '1', k: 'AC', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'AC', t: 'out' }] })],
  ['断路器 / 隔离开关', C.makeBox({ w: 44, minH: 70, body: 'breaker', closed: true, title: '', top: [{ n: '1', name: '1', k: 'AC', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'AC', t: 'out' }] })],
  ['常闭触点', C.makeBox({ w: 44, minH: 70, body: 'contact_nc', title: '', top: [{ n: '1', name: '1', k: 'CTL', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'CTL', t: 'out' }] })]
];

/* 简单手工排版：网格 2 列 */
const COL = 2, GAPX = 220, GAPY = 190;
const devices = specs.map(function (s, i) {
  const col = i % COL, row = Math.floor(i / COL);
  return { id: 'D' + i, tag: 'K' + (i + 1), name: s[0], spec: '样张', sym: s[1], x: 90 + col * GAPX, y: 90 + row * GAPY, sheet: 1 };
});
const rows = Math.ceil(specs.length / COL);
const design = {
  version: 'sample', status: 'CONCEPT_DRAFT—PROFESSIONAL_REVIEW_REQUIRED',
  params: { name: '接触器符号样张', family: 'evse', std: 'gb' },
  sheets: [{ no: 1, id: 'S1', title: '接触器/继电器/开关 触头画法样张', frame: { x: 40, y: 40, w: 40 + COL * GAPX + 80, h: 120 + rows * GAPY } }],
  devices: devices, nets: [], wires: [], hops: [], junctions: [], boxes: []
};
design.map = {}; devices.forEach(d => { C.normSym(d.sym); design.map[d.id] = d; });
const svg = R.fullSVG(design, 1, { pinNo: true, pinName: true, devName: true });
const out = path.join(__dirname, 'contactor-sample.svg');
fs.writeFileSync(out, svg);
console.log('written ' + out + ' (' + svg.length + ' bytes)');
specs.forEach(function (s, i) {
  const sym = s[1];
  const cf = sym.draw.filter(p => p[0] === 'CF').length;
  const dashed = sym.draw.filter(p => p[0] === 'D').length;
  const box = sym.draw.some(p => p[0] === 'R' && p[1] === 0 && p[2] === 0 && Math.abs(p[3] - sym.w) < 0.01 && Math.abs(p[4] - sym.h) < 0.01);
  console.log((i + 1) + '. ' + s[0].padEnd(30) + ' 触头=' + cf + ' 虚线=' + dashed + ' 外框=' + (box ? '有' : '无') + ' closed=' + sym.closed);
});