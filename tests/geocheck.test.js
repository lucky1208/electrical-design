const test = require('node:test');
const assert = require('node:assert');
global.window = global;
require('../evse-core.js');
require('../evse-geo.js');
require('../evse-geocheck.js');

function mkDev(id, x, y, pins) {
  return { id: id, x: x, y: y, sheet: 1, tag: id, name: id, xref: false,
    sym: { w: 40, h: 40, pins: pins } };
}
function pin(n, x, y, d) { return { n: n, name: n, x: x, y: y, d: d || 'N', k: 'DC', len: 0 }; }

test('geocheck 检出他网走线穿过引脚（端子压线）', function () {
  const A = mkDev('A', 0, 0, [pin('1', 20, 0)]);
  const B = mkDev('B', 200, 100, [pin('2', 200, 100)]);
  const C = mkDev('C', 0, 0, [pin('9', 20, 50)]);     /* C 的引脚 (20,50) 落在 W1 竖直段内部 */
  const D = mkDev('D', 0, 0, [pin('8', 20, 120)]);
  const design = {
    devices: [A, B, C, D],
    nets: [
      { id: 'N1', a: { d: 'A', p: '1' }, b: { d: 'B', p: '2' } },
      { id: 'N2', a: { d: 'C', p: '9' }, b: { d: 'D', p: '8' } }
    ],
    wires: [{ id: 'W1', net: 'N1', sheet: 1, pts: [[20, 0], [20, 100], [200, 100]] }],
    sheets: [{ no: 1, id: 'S1', frame: { x: 0, y: 0, w: 800, h: 600 } }],
    map: {}, hops: [], junctions: []
  };
  design.devices.forEach(function (d) { design.map[d.id] = d; });
  const r = window.EVSE_GEOMCHECK.check(design);
  assert.ok(r.summary.distinctPinCrossings >= 1, '应检出端子压线，实际 ' + r.summary.distinctPinCrossings);
});

test('geocheck 干净设计无压线/无穿体/无未布线', function () {
  const A = mkDev('A', 0, 0, [pin('1', 20, 0)]);
  const B = mkDev('B', 200, 100, [pin('2', 200, 100)]);
  const design = {
    devices: [A, B],
    nets: [{ id: 'N1', a: { d: 'A', p: '1' }, b: { d: 'B', p: '2' } }],
    wires: [{ id: 'W1', net: 'N1', sheet: 1, pts: [[20, 0], [20, 100], [200, 100]] }],
    sheets: [{ no: 1, id: 'S1', frame: { x: 0, y: 0, w: 800, h: 600 } }],
    map: {}, hops: [], junctions: []
  };
  design.devices.forEach(function (d) { design.map[d.id] = d; });
  const r = window.EVSE_GEOMCHECK.check(design);
  assert.equal(r.summary.distinctPinCrossings, 0);
  assert.equal(r.summary.bodyCrossings, 0);
  assert.equal(r.summary.unrouted, 0);
  assert.equal(r.summary.nonOrtho, 0);
});

test('geocheck 检出未布线网络', function () {
  const A = mkDev('A', 0, 0, [pin('1', 20, 0)]);
  const B = mkDev('B', 200, 100, [pin('2', 200, 100)]);
  const design = {
    devices: [A, B],
    nets: [{ id: 'N1', a: { d: 'A', p: '1' }, b: { d: 'B', p: '2' } }],
    wires: [],
    sheets: [{ no: 1, id: 'S1', frame: { x: 0, y: 0, w: 800, h: 600 } }],
    map: {}, hops: [], junctions: []
  };
  design.devices.forEach(function (d) { design.map[d.id] = d; });
  const r = window.EVSE_GEOMCHECK.check(design);
  assert.equal(r.summary.unrouted, 1);
});

test('geocheck 将网络标号表示的连接视为已连接（不算未布线）', function () {
  const A = mkDev('A', 0, 0, [pin('1', 20, 0)]);
  const B = mkDev('B', 200, 100, [pin('2', 200, 100)]);
  const design = {
    devices: [A, B],
    nets: [{ id: 'N1', a: { d: 'A', p: '1' }, b: { d: 'B', p: '2' }, byLabel: true }],
    wires: [],
    sheets: [{ no: 1, id: 'S1', frame: { x: 0, y: 0, w: 800, h: 600 } }],
    map: {}, hops: [], junctions: []
  };
  design.devices.forEach(function (d) { design.map[d.id] = d; });
  const r = window.EVSE_GEOMCHECK.check(design);
  assert.equal(r.summary.unrouted, 0);
});