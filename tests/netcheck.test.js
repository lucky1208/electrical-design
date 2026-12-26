/* 网表级电气校核（evse-netcheck）测试：正例 + 反例。
 * 反例用来证明校核器真能发现错误，而不是永远报“通过”。 */
const test = require('node:test');
const assert = require('node:assert');
global.window = global;
require('../evse-core.js');
const CORE = global.window.EVSE_CORE;
require('../evse-netcheck.js');
const NC = global.window.EVSE_NETCHECK;

const P = { family: 'evse', std: 'gb', kw: 120, guns: 1, gunA: 250, moduleKw: 40, ess: false };
const P_ESS = { family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' };

function item(d, id) { return NC.check(d).filter(function (i) { return i.id === id; })[0]; }
function build(p) { return CORE.build(Object.assign({}, p)); }

test('默认网表：N01–N05 全部通过，且无模块支路/储能保护告警', function () {
  [P, P_ESS].forEach(function (p) {
    const d = build(p);
    ['N01', 'N02', 'N03', 'N04', 'N05'].forEach(function (id) {
      const it = item(d, id);
      assert.ok(it && it.ok, id + ' 应通过：' + (it && it.detail));
    });
    assert.ok(item(d, 'N06').ok, '每个 AC 模块应有独立支路断路器 QM');
    if (p.ess) assert.ok(item(d, 'N07').ok, '储能变换器应有独立断路器 QM9');
  });
});

test('反例 N04：跨接 K1P 触点 → 断开所有开关后枪端仍带电，必须报错', function () {
  const d = build(P);
  d.nets.push({ id: 'NX_BYPASS', name: 'BYPASS', cls: 'DC', a: { d: 'K1P', p: '1' }, b: { d: 'K1P', p: '2' } });
  const it = item(d, 'N04');
  assert.ok(it && !it.ok && it.level === 'error', 'N04 应为 error：' + JSON.stringify(it));
});

test('反例 N02：枪头 DC+ 与 DC− 误连 → 极性短路，必须报错', function () {
  const d = build(P);
  d.nets.push({ id: 'NX_SHORT', name: 'SHORT', cls: 'DC', a: { d: 'XS1', p: 'DC+' }, b: { d: 'XS1', p: 'DC-' } });
  const it = item(d, 'N02');
  assert.ok(it && !it.ok && it.level === 'error', 'N02 应为 error：' + JSON.stringify(it));
});

test('反例 N01：删掉一根网络 → 出现悬空引脚，必须报错', function () {
  const d = build(P);
  const k = d.nets.findIndex(function (n) { return /^DC-G1-FU-KP$/.test(n.name); });
  assert.ok(k >= 0);
  d.nets.splice(k, 1);
  const it = item(d, 'N01');
  assert.ok(it && !it.ok && it.level === 'error', 'N01 应为 error：' + JSON.stringify(it));
});

test('反例 N06：模块直接挂 WB1（去掉 QM）→ 给出支路保护告警', function () {
  const d = build(P);
  d.devices = d.devices.filter(function (x) { return !/^QM\d$/.test(x.id); });
  d.nets = d.nets.filter(function (n) { return !((n.a && /^QM\d$/.test(n.a.d)) || (n.b && /^QM\d$/.test(n.b.d))); });
  d.devices.filter(function (x) { return /^M\d$/.test(x.id); }).forEach(function (m) {
    ['L1', 'L2', 'L3', 'N'].forEach(function (nm) {
      d.nets.push({ id: 'NX_' + m.id + nm, name: 'AC-' + m.id + '-' + nm, cls: 'AC', a: { d: 'WB1', p: m.id + '.' + nm }, b: { d: m.id, p: nm } });
    });
  });
  const it = item(d, 'N06');
  assert.ok(it && !it.ok && it.level === 'warn', 'N06 应为 warn：' + JSON.stringify(it));
});
