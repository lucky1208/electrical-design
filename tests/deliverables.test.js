const test = require('node:test');
const assert = require('node:assert');
global.window = global;
require('../evse-deliverables.js');

function fixture() {
  const A = { id: 'A', tag: 'A1', xref: false, pwr: false, sym: { w: 20, h: 20, pins: [{ n: '1', name: 'L', k: 'AC', ercType: 'passive' }] } };
  const B = { id: 'B', tag: 'B1', xref: false, pwr: false, sym: { w: 20, h: 20, pins: [{ n: '2', name: 'L', k: 'AC', ercType: 'passive' }] } };
  return {
    devices: [A, B],
    nets: [{ id: 'N1', name: 'AC-L', cls: 'AC', a: { d: 'A', p: '1' }, b: { d: 'B', p: '2' } }],
    wires: [{ id: 'W1', net: 'N1', cls: 'AC', sheet: 1, pts: [[0, 0], [100, 0]] }],
    sheets: [{ no: 1, id: 'S1', title: 'T', iso: 'A3', scale: 1, printTagMM: 2.75 }],
    params: { name: 'T', tb: {} },
    status: 'CONCEPT_DRAFT',
    audit: { verdict: { geometry: 'PASS', netlist: 'PASS', deliverable: 'REVIEW', reasons: ['未验证 B07'] } }
  };
}

test('接线表由网表派生：起止端子/长度/线型', function () {
  const D = global.window.EVSE_DELIVERABLES;
  const rows = D.connectionTable(fixture());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].wire, '1');
  assert.match(rows[0].from, /A1:L/);
  assert.match(rows[0].to, /B1:L/);
  assert.equal(rows[0].lengthMM, 25); /* 100 单位 × 0.25mm */
  assert.equal(rows[0].routed, true);
  assert.ok(rows[0].color && rows[0].crossSection);
});

test('电缆清册与 I/O 清单', function () {
  const D = global.window.EVSE_DELIVERABLES;
  const cab = D.cableSchedule(fixture());
  assert.equal(cab.length, 1);
  assert.equal(cab[0].from, 'A1');
  assert.equal(cab[0].to, 'B1');
  assert.equal(cab[0].lengthMM, 25);
  assert.equal(D.ioList(fixture()).length, 0); /* AC 不属于 I/O */
});

test('端子排逐引脚并显示对端', function () {
  const D = global.window.EVSE_DELIVERABLES;
  const rows = D.terminalDiagram(fixture());
  assert.equal(rows.length, 2);
  const a = rows.filter(function (r) { return r.device === 'A1'; })[0];
  assert.equal(a.pinNo, '1');
  assert.equal(a.net, 'N1');
  assert.equal(a.peer, 'B1:2');
});

test('三者同源一致性校验通过', function () {
  const D = global.window.EVSE_DELIVERABLES;
  const c = D.consistency(fixture());
  assert.equal(c.ok, true);
  assert.equal(c.netCount, 1);
  assert.equal(c.missingInTable.length, 0);
  assert.equal(c.missingInTerminals.length, 0);
});

test('签署模型反映三态判定且要求人工签署', function () {
  const D = global.window.EVSE_DELIVERABLES;
  const s = D.signOff(fixture());
  assert.equal(s.geometry, 'PASS');
  assert.equal(s.netlist, 'PASS');
  assert.equal(s.deliverable, 'REVIEW');
  assert.equal(s.signatureRequired, true);
  assert.match(s.note, /注册电气工程师/);
});

test('CSV 转义逗号与引号', function () {
  const D = global.window.EVSE_DELIVERABLES;
  const csv = D.toCSV([{ a: 'x,y', b: 'q"z' }]);
  assert.match(csv, /"x,y"/);
  assert.match(csv, /"q""z"/);
});