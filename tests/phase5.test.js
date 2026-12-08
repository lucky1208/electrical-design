const test = require('node:test');
const assert = require('node:assert');
global.window = global;
require('../evse-symbollib.js');
require('../evse-traceability.js');
const SL = global.window.EVSE_SYMBOLLIB;
const TR = global.window.EVSE_TRACEABILITY;

function sym(extra) { return Object.assign({ w: 20, h: 20, pins: [] }, extra || {}); }

test('符号按类别绑定 IEC/GB 编号', function () {
  const d = {
    devices: [
      { id: 'QF1', name: '断路器', sym: sym({ isSwitch: true }) },
      { id: 'KA1', name: '接触器', sym: sym({ isSwitch: true, hasCoil: true }) },
      { id: 'FU1', name: '熔断器', sym: sym() },
      { id: 'GB1', name: '电池', sym: sym({ isBattery: true }) },
      { id: 'GA1', name: 'AC/DC 组', sym: sym({ glyph: 'acdc' }) },
      { id: 'PE1', name: '接地母排', sym: sym({ isEarth: true }) }
    ]
  };
  const r = SL.apply(d);
  assert.ok(r.covered >= 6, '至少 6 个已绑定，实际 ' + r.covered);
  assert.match(d.devices[0].sym.std.iec, /60617-7/);
  assert.match(d.devices[3].sym.std.gb, /4728\.2/);
  assert.match(d.devices[4].sym.std.iec, /60617-5/);
  assert.ok(d.devices[2].sym.std, '熔断器应有类别编号');
});

test('需求追溯：集团架构覆盖 100%', function () {
  const ids = ['GA1', 'KA1', 'KB1', 'WBA', 'WBB', 'KC1', 'KS1', 'KM1P', 'KM1N', 'KMp1', 'GB1', 'KG1P', 'WCL1', 'FO1', 'KO1P', 'IMD1', 'XS1', 'SB1', 'SR1'];
  const d = { params: { family: 'grouping' }, devices: ids.map(function (id) { return { id: id }; }) };
  const m = TR.matrix(d);
  assert.equal(m.family, 'grouping');
  assert.equal(m.missing.length, 0, '缺失：' + m.missing.join(','));
  assert.equal(m.covered, m.total);
});

test('需求追溯：缺器件时如实报告', function () {
  const d = { params: { family: 'grouping' }, devices: [{ id: 'GA1' }, { id: 'KA1' }] };
  const m = TR.matrix(d);
  assert.ok(m.missing.length > 0);
  assert.ok(m.covered < m.total);
});