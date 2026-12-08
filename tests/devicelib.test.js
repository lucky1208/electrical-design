const test = require('node:test');
const assert = require('node:assert');
global.window = global;
require('../evse-devicelib.js');
const DL = global.window.EVSE_DEVICELIB;

function dev(id, tag, name, spec, pins) {
  return { id: id, tag: tag, name: name, spec: spec, xref: false, pwr: false, sym: { w: 20, h: 20, pins: pins || [] } };
}
function fixture() {
  return {
    params: { family: 'grouping', acdcKw: 80, acdcPerGroup: 2, busV: 1500, gunA: 1000, essAh: 113, gunV: 1250, dcdcKw: 60 },
    devices: [
      dev('GA1', 'GA1', 'AC/DC 组', '2×80kW 并联 · DC≤1500V'),
      dev('FA1', 'FA1', '组输出直流熔断', 'DC 1500V 400A'),
      dev('KA1', 'KA1', '组→母线A 接触器', '2极联动 DC1500V 500A'),
      dev('KO1P', 'KO1P', '枪出口正接触器', '单极 DC1500V 1000A'),
      dev('XS1', 'XS1', 'MCS 充电枪', '液冷 ≤1250V / 1000A'),
      dev('GB1', 'GB1', '储能柜', '1P400S · 113Ah')
    ],
    audit: {}
  };
}

test('设计节点电流按族参数估算', function () {
  const nc = DL.nodeCurrents({ family: 'grouping', acdcKw: 80, acdcPerGroup: 2, busV: 1500, gunA: 1000, essAh: 113, gunV: 1250, dcdcKw: 60 });
  assert.ok(Math.abs(nc.acPerGroup - 253.2) < 3, 'AC 组电流≈253A，实际 ' + nc.acPerGroup);
  assert.ok(Math.abs(nc.dcGroup - 106.7) < 1, 'DC 组电流≈106.7A，实际 ' + nc.dcGroup);
  assert.ok(Math.abs(nc.battery - 870.1) < 1, '电池 7.7C≈870A，实际 ' + nc.battery);
  assert.equal(nc.gun, 1000);
});

test('器件绑定 assumption 级额定值（消除 unknown）', function () {
  const d = fixture();
  DL.bind(d);
  assert.equal(d.devices[1].electrical.status, 'assumption');
  assert.equal(d.devices[1].electrical.ratings.current.value, 400);
  assert.equal(d.devices[2].electrical.ratings.current.value, 500);
  assert.equal(d.devices[1].electrical.sourceId, null); /* 未核验来源 */
  assert.ok(d.nodeCurrents);
});

test('保护/载流裕度核算：熔断器 1.25×、接触器 1.0×', function () {
  const d = fixture();
  DL.apply(d);
  const cs = d.calcSummary;
  assert.ok(cs.checked >= 3, '至少校核 3 项，实际 ' + cs.checked);
  const fa = cs.rows.filter(function (r) { return r.tag === 'FA1'; })[0];
  assert.ok(fa && fa.ok, 'FA1 400A 应满足 106.7A×1.25');
  const ka = cs.rows.filter(function (r) { return r.tag === 'KA1'; })[0];
  assert.ok(ka && ka.ok, 'KA1 500A 应满足 106.7A');
  const ko = cs.rows.filter(function (r) { return r.tag === 'KO1P'; })[0];
  assert.ok(ko && ko.ok, 'KO1P 1000A 应满足 1000A');
});

test('裕度不足时如实标记 failed', function () {
  const d = fixture();
  d.devices[2].spec = '2极联动 DC1500V 50A'; /* 人为改小接触器额定 */
  DL.apply(d);
  const ka = d.calcSummary.rows.filter(function (r) { return r.tag === 'KA1'; })[0];
  assert.equal(ka.ok, false);
  assert.ok(d.calcSummary.failed >= 1);
});