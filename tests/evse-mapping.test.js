/* 设计输入 → 设计结果 的映射正确性测试（evse 族）。
 * 覆盖用户反馈的“在设计输入里选择后不能对应生成正确的原理图”：
 * 标准→交流电压、GB 9 芯含 A+/A−、储能额定值随容量/簇数变化、输入越界必须告警。 */
const test = require('node:test');
const assert = require('node:assert');
global.window = global;
require('../evse-core.js');
const CORE = global.window.EVSE_CORE;

function build(o) { return CORE.build(Object.assign({ family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: false }, o)); }
function dev(d, id) { return d.devices.filter(function (x) { return x.id === id; })[0]; }
function chk(d, id) { return (d.inputChecks || []).filter(function (c) { return c.id === id; })[0]; }
function num(s, re) { const m = re.exec(String(s)); return m ? Number(m[1]) : NaN; }

test('标准决定交流侧电压与直流母线电压', function () {
  assert.equal(build({ std: 'gb' }).derived.acV, 380);
  assert.equal(build({ std: 'ccs2' }).derived.acV, 400);
  assert.equal(build({ std: 'ccs1' }).derived.acV, 480);
  assert.equal(build({ std: 'nacs' }).derived.acV, 480);
  assert.equal(build({ std: 'chademo', kw: 60, guns: 1, gunA: 125, moduleKw: 30 }).derived.busV, 500, 'CHAdeMO 母线应落在 ≤500V 区间');
});

test('GB 枪头含 A+/A−，并经 KA 继电器受控（非常带电）', function () {
  const d = build({ std: 'gb' });
  const xs = dev(d, 'XS1');
  const names = xs.sym.pins.map(function (p) { return p.name || p.n; });
  assert.ok(names.indexOf('A+') >= 0 && names.indexOf('A-') >= 0, 'GB 枪应有 A+/A−，实际 ' + names.join(','));
  assert.ok(dev(d, 'KA1'), '应有 A+/A− 控制继电器 KA1');
  const direct = d.nets.filter(function (n) { return [n.a, n.b].some(function (e) { return e.d === 'XS1' && /^A[+-]$/.test(e.p); }) && [n.a, n.b].some(function (e) { return /^(WB|PF)/.test(e.d); }); });
  assert.equal(direct.length, 0, 'A+/A− 不得直接接电源');
});

test('非 GB 标准不应出现 A+/A− 与 KA 继电器', function () {
  const d = build({ std: 'ccs2' });
  assert.ok(!dev(d, 'KA1'));
});

test('储能额定值随 essKwh / essClusters 变化（旧版为固定常量）', function () {
  const a = build({ ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' });
  const b = build({ ess: true, essKwh: 800, essClusters: 4, coupling: 'dc' });
  assert.ok(b.derived.essKw > a.derived.essKw, '储能功率应随容量增大');
  const fa = num(dev(a, 'FB1').spec, /(\d+)\s*A/), fb = num(dev(b, 'FB1').spec, /(\d+)\s*A/);
  assert.ok(Number.isFinite(fa) && Number.isFinite(fb) && fa !== fb, '簇熔断器电流应变化：' + fa + ' vs ' + fb);
  const ca = num(dev(a, 'KB1P').spec, /(\d+)\s*A/);
  assert.ok(ca >= fa * 0.8 || ca >= a.derived.clusterA, '簇接触器不得小于簇电流');
  assert.ok(dev(b, 'QM9'), '储能变换器应有断路器 QM9');
});

test('枪电流超出连接器限值 → M01 错误；母线电压超范围 → M02', function () {
  const d = build({ std: 'gb', gunA: 900 });
  assert.ok(chk(d, 'M01') && chk(d, 'M01').level === 'error', 'GB 枪 900A 应报 M01 error');
  const e = build({ std: 'chademo', kw: 60, guns: 1, gunA: 125, moduleKw: 30, busV: 900 });
  assert.ok(chk(e, 'M02'), 'CHAdeMO 900V 应报 M02');
});

test('枪数大于模块数 → M04；功率与模块容量不匹配 → M03', function () {
  const d = build({ kw: 40, guns: 2, moduleKw: 40 });
  assert.ok(chk(d, 'M04'), 'guns>模块数应报 M04');
  const e = build({ kw: 125, guns: 1, moduleKw: 40 });
  assert.ok(chk(e, 'M03'), 'kw 不是模块功率整数倍应报 M03');
});

test('每个 AC 模块有独立 4P 支路断路器，额定 ≥ 1.25×模块电流', function () {
  const d = build({ kw: 120, guns: 1, moduleKw: 40 });
  const m = dev(d, 'M1'), q = dev(d, 'QM1');
  assert.ok(q, 'QM1 应存在');
  const qa = num(q.spec, /(\d+)A/);
  assert.ok(qa >= d.derived.modA * 1.25 - 1, 'QM1 ' + qa + 'A 应 ≥ 1.25×' + d.derived.modA);
  assert.ok(/AC\s*\d+V\s*\d+\s*A/.test(m.spec), '模块规格应显示交流电压与电流：' + m.spec);
});
