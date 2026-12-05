/* lead 验证：用通电仿真引擎核实 EVSE P0/P1 修复（辅源上游取电、安全链、预充、锁域） */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'evse-core.js'));
require(path.join(ROOT, 'evse-sim.js'));
const CORE = global.EVSE_CORE, SIM = global.EVSE_SIM;

function mkDesign(params) {
  const d = CORE.build(params);
  d.map = {}; d.devices.forEach(q => { q.x = 0; q.y = 0; d.map[q.id] = q; });
  d.wires = [];
  return d;
}
const live = (r, k) => !!r.level[k];
const out = {};

/* 场景1：默认，全开关合闸 */
const d1 = mkDesign({ family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' });
const r1 = SIM.computeLive(d1);
out.default = {
  liveCount: r1.liveCount,
  T1L_live: live(r1, 'T1:L'), T1Vplus_live: live(r1, 'T1:V+'),
  rail24plus_live: d1.devices.filter(q => q.pwr === '24V+').some(q => live(r1, q.id + ':1')),
  CCU_power_live: live(r1, 'A1:X1.1'),
  safetyChain_SR1A1_live: live(r1, 'SR1:A1'),
  rail24VS_live: d1.devices.filter(q => q.pwr === '24VS-').some(q => live(r1, q.id + ':1')),
  rail24VSE_live: d1.devices.filter(q => q.pwr === '24VSE-').some(q => live(r1, q.id + ':1')),
  KM1_A2_live: live(r1, 'KM1:A2'),
  lock_YV1_Vplus_live: live(r1, 'YV1:V+'), lock_YV1_Vminus_live: live(r1, 'YV1:V-'),
  bond0V: d1.nets.some(n => n.name === '0V-BOND')
};

/* 场景2：KM1 分闸 —— 辅源必须仍带电（P0 核心） */
const d2 = mkDesign({ family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' });
d2.map.KM1.simOpen = true;
const r2 = SIM.computeLive(d2);
out.KM1_open = {
  T1L_live: live(r2, 'T1:L'), CCU_power_live: live(r2, 'A1:X1.1'),
  rail24plus_live: d2.devices.filter(q => q.pwr === '24V+').some(q => live(r2, q.id + ':1')),
  WB1_L1_tap_live: live(r2, 'WB1:IN.L1')
};

/* 场景3：SR1 分闸 —— 安全回线轨必须失电（硬切生效） */
const d3 = mkDesign({ family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' });
d3.map.SR1.simOpen = true;
const r3 = SIM.computeLive(d3);
out.SR1_open = {
  rail24VS_live: d3.devices.filter(q => q.pwr === '24VS-').some(q => live(r3, q.id + ':1')),
  rail24VSE_live: d3.devices.filter(q => q.pwr === '24VSE-').some(q => live(r3, q.id + ':1')),
  KM1_A2_live: live(r3, 'KM1:A2'),
  K0_A2_live: live(r3, 'K0:A2'),
  CCU_power_live: live(r3, 'A1:X1.1')
};

/* 场景4：急停按下（SB1 断开）—— SR1 线圈失电 */
const d4 = mkDesign({ family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' });
/* SB1/SQ1 为两端常闭器件，仿真恒导通；用网络删除模拟触点断开 */
d4.nets = d4.nets.filter(n => !(n.a.d === 'SB1' && n.a.p === '12' && n.b.d === 'SQ1'));
const r4 = SIM.computeLive(d4);
out.estop_pressed = { SR1A1_live: live(r4, 'SR1:A1'), SR1A2_live: live(r4, 'SR1:A2') };

/* 拓扑断言：预充取电点在熔断器负载侧 */
const pre = d1.nets.filter(n => n.name && n.name.indexOf('PRE-IN') >= 0).map(n => n.a.d + ':' + n.a.p + '->' + n.b.d + ':' + n.b.p);
out.prechargeTakeoff = pre;
out.prechargeOK = pre.every(s => /^FB\d:1->/.test(s));
/* 锁回路同域 */
out.lockNets = d1.nets.filter(n => n.name && n.name.indexOf('YV1') >= 0).map(n => n.name + ' ' + n.a.d + ':' + n.a.p + '->' + n.b.d + ':' + n.b.p + ' [' + n.cls + ']');

fs.writeFileSync(path.join(__dirname, '_lead_evse_fix_verify.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
