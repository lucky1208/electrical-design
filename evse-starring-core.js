/* ============================================================
 * STAR-RING CORE v1.0 —— 吉利智充 C12 2.0「星环架构」原理图生成器
 * ------------------------------------------------------------
 * 依据《吉利智充C12-2.0系统架构_全套.pdf》（设计：卢继雄 2026-11-29，版本 F）
 *   图1+图2 一次图 / 图3 工况 / 图4 防粘连 / 图5 控制与硬线联锁 / 图6 故障矩阵。
 * 与 evse-core.js / evse-mwess-core.js 并存：params.family === 'starring' 时启用。
 *
 * 「星环」= 星形 DC/DC 簇 + 环网母线：
 *   3×AC/DC 组(2×80kW 并联=160kW) → 母线A/B（KA/KB 硬线互锁）
 *   母线A/B → 枪直供(KC) 或 → 储能母线S1/S2(KS)，KS/KC 互锁
 *   储能母线S1/S2 → 储能柜(KM±+预充) 及 C1~C4 簇 DC/DC 输入(经 FU)
 *   每簇 DC/DC 三组(×3/×3/×2)经 FG 并联 → KG±(独立单极) → 簇母排（星形）
 *   簇母排/枪节点经 S1a/S1b/S2a/S2b/T23/T41 组成环网（闭环设计、开环运行）
 *   枪节点 → FO → KO±(独立两极) → MCS 枪；KR+Rb 泄放；每连通域 1 套 IMD
 *
 * 关键硬线互锁（图5）：
 *   KAi↔KBi（同组只能接 A 或 B）；KSn↔KCn（同母线不能既补电又直供）；
 *   母线A/B 无联络；两枪同充时每环弧≥1 断点；KO 仅 IMD 合格+KR 反馈断时合。
 * ============================================================ */
window.EVSE_STARRING = (function () {
  'use strict';

  const CORE = () => window.EVSE_CORE;
  const VERSION = '1.0.0';

  /* ---------- 默认参数 ---------- */
  function defaults() {
    return {
      family: 'starring',
      name: '吉利智充 C12 · 星环架构',
      acdcKw: 80,          // 单台 AC/DC
      acdcPerGroup: 2,     // 每组并联台数
      acdcGroups: 3,       // AC/DC 组数（GA1~GA3）
      dcdcKw: 60,          // 单台双向 DC/DC
      clusterCount: 4,     // C1~C4 簇
      clusterMod: 8,       // 每簇模块数（×3/×3/×2）
      busV: 1500,          // Side A 母线最高电压
      gunV: 1250,          // Side B 枪侧限压
      gunA: 1000,          // 枪节点持续电流
      gunCount: 2,         // MCS 枪
      essCab: 2,           // 储能柜
      essS: 400,           // 1P400S
      essAh: 113,          // 电芯容量
      essKwh: 144.6        // 每柜容量（400×3.2V×113Ah≈144.6kWh）
    };
  }

  /* 架构性参数固定（双母线/双柜/四簇/双枪/环网）；仅模块功率与组数可调。 */
  function normalize(par) {
    const p = Object.assign(defaults(), par || {});
    const num = function (v, f) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : f; };
    p.acdcKw = Math.max(20, Math.min(160, Math.round(num(p.acdcKw, 80))));
    p.dcdcKw = Math.max(20, Math.min(120, Math.round(num(p.dcdcKw, 60))));
    const gChoices = [2, 3, 4];
    p.acdcGroups = gChoices.reduce(function (b, n) { return Math.abs(n - num(p.acdcGroups, 3)) < Math.abs(b - num(p.acdcGroups, 3)) ? n : b; }, 3);
    p.acdcPerGroup = 2;
    p.clusterCount = 4;
    p.clusterMod = 8;
    p.busV = 1500;
    p.gunV = 1250;
    p.gunA = 1000;
    p.gunCount = 2;
    p.essCab = 2;
    p.essS = 400;
    p.essAh = 113;
    p.essKwh = Math.round(p.essS * 3.2 * p.essAh / 1000 * 10) / 10;
    p.family = 'starring';
    return p;
  }

  /* ============================================================
   * 符号库 —— 基于 EVSE_CORE.makeBox / makeSwitch / makeFuse / makeRes / makeBus
   * ============================================================ */
  const S = {};
  const P = (n, name, x, y, d, k, t, len, ercType) => ({
    n, name, x, y, d, k, t: t || 'pas', len: len == null ? 8 : len,
    ercType: ercType || 'unclassified', ercStatus: ercType ? 'modeled' : 'unknown', ercSourceId: null
  });

  /* AC/DC 组（2×80kW 输出并联）：上进 L1~N，下出 DC±/PE */
  S.acdcGroup = function (tag, kw, nMod) {
    const C = CORE();
    return C.makeBox({
      w: 150, minH: 110, glyph: 'acdc', title: 'AC/DC 组 ' + tag, sub: nMod + '×' + kw + 'kW 并联',
      top: [
        { n: 'L1', name: '1 L1', k: 'AC', t: 'in' },
        { n: 'L2', name: '2 L2', k: 'AC', t: 'in' },
        { n: 'L3', name: '3 L3', k: 'AC', t: 'in' }
      ],
      bottom: [
        { n: 'DC+', name: 'DC+', k: 'DC', t: 'out' },
        { n: 'DC-', name: 'DC-', k: 'DC', t: 'out' },
        { n: 'PE', name: 'PE', k: 'PE', t: 'in' }
      ],
      right: [
        { n: 'CANH', name: '5 CAN+ / CANH', k: 'COMM', t: 'bi' },
        { n: 'CANL', name: '6 CAN- / CANL', k: 'COMM', t: 'bi' },
        { n: 'STOP+', name: '11 STOP+ (9~15V)', k: 'SAF', t: 'in' },
        { n: 'STOP-', name: '12 STOP-', k: 'SAF', t: 'in' }
      ],
      tpitch: 28, bpitch: 46
    });
  };

  /* 双向隔离 DC/DC 模块：左 B+/B-（储能母线侧输入），右 V+/V-（簇母排侧输出） */
  S.dcdcMod = function (tag, kw) {
    const C = CORE();
    return C.makeBox({
      w: 132, minH: 100, glyph: 'dcdc', title: 'DC/DC', sub: kw + 'kW 隔离·反灌阻断',
      left: [{ n: 'B+', name: 'B+', k: 'ESS', t: 'bi' }, { n: 'B-', name: 'B-', k: 'ESS', t: 'bi' }],
      right: [{ n: 'V+', name: 'V+', k: 'DC', t: 'bi' }, { n: 'V-', name: 'V-', k: 'DC', t: 'bi' }],
      bottom: [{ n: 'PE', name: 'PE', k: 'PE', t: 'in' }],
      pitch: 30, bpitch: 40
    });
  };

  /* 叠框 DC/DC 组（×N 台并联，PDF 注6 叠框符号）：左 B+/B-，右 V+/V- */
  S.dcdcStack = function (tag, kw, n) {
    const C = CORE();
    const sym = C.makeBox({
      w: 150, minH: 110, glyph: 'dcdc', title: 'DC/DC ×' + n, sub: kw + 'kW 并联·隔离·反灌阻断',
      left: [{ n: 'B+', name: 'B+', k: 'ESS', t: 'bi' }, { n: 'B-', name: 'B-', k: 'ESS', t: 'bi' }],
      right: [{ n: 'V+', name: 'V+', k: 'DC', t: 'bi' }, { n: 'V-', name: 'V-', k: 'DC', t: 'bi' }],
      bottom: [{ n: 'PE', name: 'PE', k: 'PE', t: 'in' }],
      pitch: 34, bpitch: 44
    });
    /* 叠框：背后两层偏移框，表示 N 台并联 */
    sym.draw.unshift(['R', 8, -8, sym.w, sym.h], ['R', 4, -4, sym.w, sym.h]);
    return sym;
  };

  /* 电压传感器（V 圆圈）：跨接 +/−，高阻测量 */
  S.voltsens = function (tag) {
    const d = [['C', 20, 20, 16], ['T', 20, 25, 'V', 12, 'm', 'title'],
      ['L', 20, 0, 20, 4], ['L', 20, 36, 20, 40]];
    return {
      w: 40, h: 40, draw: d, nameIn: true, tagAt: { x: 44, y: 24, a: 's' },
      pins: [P('+', '+', 20, 0, 'N', 'DC', 'in', 0, 'passive'), P('-', '-', 20, 40, 'S', 'DC', 'in', 0, 'passive')]
    };
  };

  /* MCS 大功率充电枪（液冷）：DC+/DC-/PE/CC1/CC2/S+/S- */
  S.mcsGun = function (tag) {
    const C = CORE();
    return C.makeBox({
      w: 150, minH: 130, title: 'MCS 充电枪 ' + tag, sub: '液冷 · ≤1250V',
      left: [
        { n: 'DC+', name: 'DC+', k: 'DC', t: 'bi' },
        { n: 'DC-', name: 'DC-', k: 'DC', t: 'bi' },
        { n: 'PE', name: 'PE', k: 'PE', t: 'bi' },
        { n: 'CC1', name: 'CC1', k: 'CTL', t: 'bi' },
        { n: 'CC2', name: 'CC2', k: 'CTL', t: 'bi' },
        { n: 'S+', name: 'S+', k: 'COMM', t: 'bi' },
        { n: 'S-', name: 'S-', k: 'COMM', t: 'bi' }
      ],
      pitch: 18
    });
  };

  /* 控制器框（EMS/DCU/BMS/组控/簇控） */
  S.ctrl = function (title, sub, left, right, bottom) {
    const C = CORE();
    return C.makeBox({ w: 150, minH: 90, title: title, sub: sub || '', left: left || [], right: right || [], bottom: bottom || [], pitch: 18 });
  };

  /* ============================================================
   * build —— 器件 + 引脚级网表
   * ============================================================ */
  function build(par) {
    const p = normalize(par);
    const C = CORE();
    const D = [], N = [];
    const dev = function (o) {
      if (o && o.sym) C.normSym(o.sym);
      o.electrical = C.normalizeElectrical ? C.normalizeElectrical(o.electrical) : (o.electrical || { schema: 'evse-device-electrical/v1', status: 'unknown', manufacturer: '', model: '', ratings: {}, sourceId: null, sourceRevision: '', note: '' });
      D.push(o); return o.id;
    };
    let seq = 0;
    const net = function (a, b, cls, o) {
      seq++;
      const id = 'N' + String(seq).padStart(3, '0');
      N.push(Object.assign({ id: id, name: (o && o.name) || (a.d + ':' + a.p + '→' + b.d + ':' + b.p), cls: cls, a: a, b: b }, o || {}));
      return id;
    };
    const pin = (d, q) => ({ d: d, p: q });

    const SH = { AC: 1, ESS: 2, DCDC: 3, RING: 4, GUN: 5, CTL: 6 };
    const G = p.acdcGroups;                 // AC/DC 组数
    const PHASES = ['L1', 'L2', 'L3', 'N'];
    const MODULE_AC_PHASES = ['L1', 'L2', 'L3'];
    const DCBARS = [{ name: 'DC+', k: 'DC' }, { name: 'DC-', k: 'DC' }];
    const ESSBARS = [{ name: 'S+', k: 'ESS' }, { name: 'S-', k: 'ESS' }];

    /* ---------- 页1：交流进线 + 3×AC/DC 组 + 母线A/B + KA/KB/KC/KS ---------- */
    dev({ id: 'XT1', sheet: SH.AC, tag: 'XT1', name: '交流进线端子排', spec: 'AC 3~ 380V 50Hz 3P+N+PE', sym: C.S.termStrip(['L1', 'L2', 'L3', 'N', 'PE'], 'AC'), x: 120, y: 160 });
    dev({ id: 'QF0', sheet: SH.AC, tag: 'QF0', name: '进线总断路器', spec: '4P 800A MCCB', sym: C.makeSwitch({ poles: 4, marker: 'cb' }), x: 320, y: 140 });
    PHASES.forEach(function (ph, i) { net(pin('XT1', ph), pin('QF0', String(2 * i + 1)), 'AC', { name: 'AC-IN-' + ph }); });
    /* 交流分配母排：总断路器 → 各组断路器 QF1~G */
    const acTaps = [{ id: 'IN', wires: PHASES, side: 'N', label: 'QF0', gap: 70 }];
    for (let i = 1; i <= G; i++) acTaps.push({ id: 'G' + i, wires: PHASES, side: 'S', label: 'QF' + i, gap: 70 });
    acTaps.push({ id: 'T1', wires: ['L1', 'N'], side: 'S', label: '辅源T1', gap: 70 });
    dev({ id: 'WAC', sheet: SH.AC, tag: 'WAC', name: '交流分配母排', spec: 'AC 380V 3P+N 分相', sym: C.makeBus({ bars: [{ name: 'L1', k: 'AC' }, { name: 'L2', k: 'AC' }, { name: 'L3', k: 'AC' }, { name: 'N', k: 'AC' }], taps: acTaps, dropPitch: 26, barPitch: 30 }), x: 560, y: 160 });
    net(pin('WAC', 'T1.L1'), pin('T1', 'L'), 'AC', { name: 'WAC-T1-L' });
    net(pin('WAC', 'T1.N'), pin('T1', 'N'), 'AC', { name: 'WAC-T1-N' });
    PHASES.forEach(function (ph, i) { net(pin('QF0', String(2 * i + 2)), pin('WAC', 'IN.' + ph), 'AC', { name: 'QF0-' + ph }); });

    /* 每组：QFi 断路器 → GAi AC/DC 组 → FAi 直流熔断 → KAi(母线A)/KBi(母线B) */
    for (let i = 1; i <= G; i++) {
      const y = 420 + (i - 1) * 460;
      dev({ id: 'QF' + i, sheet: SH.AC, tag: 'QF' + i, name: '组断路器 ' + i, spec: '3P 400A（模块无 N；每组约253A）', sym: C.makeSwitch({ poles: 3, marker: 'cb' }), x: 560, y: y });
      MODULE_AC_PHASES.forEach(function (ph, k) { net(pin('WAC', 'G' + i + '.' + ph), pin('QF' + i, String(2 * k + 1)), 'AC', { name: 'WAC-QF' + i + '-' + ph }); });
      dev({ id: 'GA' + i, sheet: SH.AC, tag: 'GA' + i, name: 'AC/DC 组 ' + i, spec: p.acdcPerGroup + '×' + p.acdcKw + 'kW 并联 · DC≤1500V', sym: S.acdcGroup('GA' + i, p.acdcKw, p.acdcPerGroup), x: 820, y: y });
      MODULE_AC_PHASES.forEach(function (ph, k) { net(pin('QF' + i, String(2 * k + 2)), pin('GA' + i, ph), 'AC', { name: 'QF' + i + '-GA' + i + '-' + ph }); });
      dev({ id: 'FA' + i, sheet: SH.AC, tag: 'FA' + i, name: '组输出直流熔断 ' + i, spec: 'DC 1500V 400A（QF 仅交流侧保护）', sym: C.makeFuse({ k: 'DC' }), x: 1080, y: y });
      net(pin('GA' + i, 'DC+'), pin('FA' + i, '1'), 'DC', { name: 'GA' + i + '-FA' + i + '+' });
      /* KA/KB 两极联动，硬线互锁：同组只能接 A 或 B */
      dev({ id: 'KA' + i, sheet: SH.AC, tag: 'KA' + i, name: '组' + i + '→母线A 接触器', spec: '2极联动 DC1500V 500A', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 1280, y: y });
      dev({ id: 'KB' + i, sheet: SH.AC, tag: 'KB' + i, name: '组' + i + '→母线B 接触器', spec: '2极联动 DC1500V 500A', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 1280, y: y + 150 });
      net(pin('FA' + i, '2'), pin('KA' + i, '1'), 'DC', { name: 'FA' + i + '-KA' + i + '+' });
      net(pin('FA' + i, '2'), pin('KB' + i, '1'), 'DC', { name: 'FA' + i + '-KB' + i + '+' });
      net(pin('GA' + i, 'DC-'), pin('KA' + i, '3'), 'DC', { name: 'GA' + i + '-KA' + i + '-' });
      net(pin('GA' + i, 'DC-'), pin('KB' + i, '3'), 'DC', { name: 'GA' + i + '-KB' + i + '-' });
    }

    /* 母线A / 母线B（AC/DC 输出）：KA/KB 汇入，KC 直供枪、KS 接储能母线 */
    const tapsA = [], tapsB = [];
    for (let i = 1; i <= G; i++) { tapsA.push({ id: 'KA' + i, wires: ['DC+', 'DC-'], side: 'N', label: 'KA' + i, gap: 64 }); tapsB.push({ id: 'KB' + i, wires: ['DC+', 'DC-'], side: 'N', label: 'KB' + i, gap: 64 }); }
    tapsA.push({ id: 'KC1', wires: ['DC+', 'DC-'], side: 'S', label: 'KC1→枪1', gap: 80 });
    tapsA.push({ id: 'KS1', wires: ['DC+', 'DC-'], side: 'S', label: 'KS1→S1', gap: 80 });
    tapsA.push({ id: 'VA', wires: ['DC+', 'DC-'], side: 'S', label: 'VA', gap: 60 });
    tapsB.push({ id: 'KC2', wires: ['DC+', 'DC-'], side: 'S', label: 'KC2→枪2', gap: 80 });
    tapsB.push({ id: 'KS2', wires: ['DC+', 'DC-'], side: 'S', label: 'KS2→S2', gap: 80 });
    tapsB.push({ id: 'VB', wires: ['DC+', 'DC-'], side: 'S', label: 'VB', gap: 60 });
    dev({ id: 'WBA', sheet: SH.AC, tag: 'WBA', name: '母线A（AC/DC 输出）', spec: 'DC ≤1500V · Side A', sym: C.makeBus({ bars: DCBARS, taps: tapsA, dropPitch: 30, barPitch: 22 }), x: 1620, y: 420 });
    dev({ id: 'WBB', sheet: SH.AC, tag: 'WBB', name: '母线B（AC/DC 输出）', spec: 'DC ≤1500V · Side A', sym: C.makeBus({ bars: DCBARS, taps: tapsB, dropPitch: 30, barPitch: 22 }), x: 1620, y: 900 });
    for (let i = 1; i <= G; i++) {
      net(pin('KA' + i, '2'), pin('WBA', 'KA' + i + '.DC+'), 'DC', { name: 'KA' + i + '-母线A+' });
      net(pin('KA' + i, '4'), pin('WBA', 'KA' + i + '.DC-'), 'DC', { name: 'KA' + i + '-母线A-' });
      net(pin('KB' + i, '2'), pin('WBB', 'KB' + i + '.DC+'), 'DC', { name: 'KB' + i + '-母线B+' });
      net(pin('KB' + i, '4'), pin('WBB', 'KB' + i + '.DC-'), 'DC', { name: 'KB' + i + '-母线B-' });
    }
    /* KC1/KC2 直供枪（闭合时母线限压≤1250V，与 KS 互锁）；KS1/KS2 接储能母线 */
    dev({ id: 'KC1', sheet: SH.AC, tag: 'KC1', name: '母线A→枪1 直供接触器', spec: '2极联动 DC1500V 500A · 限压≤1250V', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 2050, y: 420 });
    dev({ id: 'KS1', sheet: SH.AC, tag: 'KS1', name: '母线A⇄储能母线S1 接触器', spec: '2极联动 DC1500V 500A', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 2050, y: 560 });
    dev({ id: 'KC2', sheet: SH.AC, tag: 'KC2', name: '母线B→枪2 直供接触器', spec: '2极联动 DC1500V 500A · 限压≤1250V', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 2050, y: 900 });
    dev({ id: 'KS2', sheet: SH.AC, tag: 'KS2', name: '母线B⇄储能母线S2 接触器', spec: '2极联动 DC1500V 500A', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 2050, y: 1040 });
    net(pin('WBA', 'KC1.DC+'), pin('KC1', '1'), 'DC', { name: '母线A-KC1+' });
    net(pin('WBA', 'KC1.DC-'), pin('KC1', '3'), 'DC', { name: '母线A-KC1-' });
    net(pin('WBA', 'KS1.DC+'), pin('KS1', '1'), 'DC', { name: '母线A-KS1+' });
    net(pin('WBA', 'KS1.DC-'), pin('KS1', '3'), 'DC', { name: '母线A-KS1-' });
    net(pin('WBB', 'KC2.DC+'), pin('KC2', '1'), 'DC', { name: '母线B-KC2+' });
    net(pin('WBB', 'KC2.DC-'), pin('KC2', '3'), 'DC', { name: '母线B-KC2-' });
    net(pin('WBB', 'KS2.DC+'), pin('KS2', '1'), 'DC', { name: '母线B-KS2+' });
    net(pin('WBB', 'KS2.DC-'), pin('KS2', '3'), 'DC', { name: '母线B-KS2-' });
    /* 母线电压传感器 VA/VB */
    dev({ id: 'VA', sheet: SH.AC, tag: 'VA', name: '母线A 电压', spec: 'V 传感器', sym: S.voltsens('VA'), x: 2350, y: 420 });
    dev({ id: 'VB', sheet: SH.AC, tag: 'VB', name: '母线B 电压', spec: 'V 传感器', sym: S.voltsens('VB'), x: 2350, y: 900 });
    net(pin('WBA', 'VA.DC+'), pin('VA', '+'), 'DC', { name: 'VA+' });
    net(pin('WBA', 'VA.DC-'), pin('VA', '-'), 'DC', { name: 'VA-' });
    net(pin('WBB', 'VB.DC+'), pin('VB', '+'), 'DC', { name: 'VB+' });
    net(pin('WBB', 'VB.DC-'), pin('VB', '-'), 'DC', { name: 'VB-' });
    /* PE 母排 */
    const peTaps = [{ id: 'IN', wires: ['PE'], side: 'N', label: '进线', gap: 60 }];
    for (let i = 1; i <= G; i++) peTaps.push({ id: 'GA' + i, wires: ['PE'], side: 'S', label: 'GA' + i, gap: 50 });
    ['XS1', 'XS2', 'IMD1', 'IMD2'].forEach(function (t) { peTaps.push({ id: t, wires: ['PE'], side: 'S', label: t, gap: 50 }); });
    for (let k = 1; k <= 4; k++) for (let g = 1; g <= 3; g++) peTaps.push({ id: 'DG' + k + '_' + g, wires: ['PE'], side: 'S', label: 'DG' + k + '_' + g, gap: 36 });
    dev({ id: 'PE1', sheet: SH.AC, tag: 'PE1', name: '保护接地母排', spec: 'PE · 逐设备抽头', sym: C.makeBus({ bars: [{ name: 'PE', k: 'PE' }], taps: peTaps, dropPitch: 20 }), x: 120, y: 1300 });
    net(pin('XT1', 'PE'), pin('PE1', 'IN.PE'), 'PE', { name: 'PE-IN' });
    for (let i = 1; i <= G; i++) net(pin('GA' + i, 'PE'), pin('PE1', 'GA' + i + '.PE'), 'PE', { name: 'GA' + i + '-PE' });
    for (let k = 1; k <= 4; k++) for (let g = 1; g <= 3; g++) { const dg = 'DG' + k + '_' + g; net(pin(dg, 'PE'), pin('PE1', dg + '.PE'), 'PE', { name: dg + '-PE' }); }

    /* ---------- 页2：储能母线S1/S2 + 2储能柜 + 预充 + 簇输入熔断 ---------- */
    /* S1 自 KS1 引出：接储能柜1(FU1/KM1) 及 C1/C2 簇输入(FU2/FU3) */
    const s1Taps = [
      { id: 'IN', wires: ['S+', 'S-'], side: 'N', label: 'KS1', gap: 70 },
      { id: 'GB1', wires: ['S+', 'S-'], side: 'S', label: 'FU1→柜1', gap: 80 },
      { id: 'C1', wires: ['S+', 'S-'], side: 'S', label: 'FU2→C1', gap: 80 },
      { id: 'C2', wires: ['S+', 'S-'], side: 'S', label: 'FU3→C2', gap: 80 },
      { id: 'VS1', wires: ['S+', 'S-'], side: 'S', label: 'VS1', gap: 60 }
    ];
    const s2Taps = [
      { id: 'IN', wires: ['S+', 'S-'], side: 'N', label: 'KS2', gap: 70 },
      { id: 'GB2', wires: ['S+', 'S-'], side: 'S', label: 'FU6→柜2', gap: 80 },
      { id: 'C3', wires: ['S+', 'S-'], side: 'S', label: 'FU4→C3', gap: 80 },
      { id: 'C4', wires: ['S+', 'S-'], side: 'S', label: 'FU5→C4', gap: 80 },
      { id: 'VS2', wires: ['S+', 'S-'], side: 'S', label: 'VS2', gap: 60 }
    ];
    dev({ id: 'WS1', sheet: SH.ESS, tag: 'WS1', name: '储能母线S1（DC/DC 输入）', spec: 'DC ≤1500V · Side A', sym: C.makeBus({ bars: ESSBARS, taps: s1Taps, dropPitch: 30, barPitch: 22 }), x: 300, y: 200 });
    dev({ id: 'WS2', sheet: SH.ESS, tag: 'WS2', name: '储能母线S2（DC/DC 输入）', spec: 'DC ≤1500V · Side A', sym: C.makeBus({ bars: ESSBARS, taps: s2Taps, dropPitch: 30, barPitch: 22 }), x: 300, y: 900 });
    net(pin('KS1', '2'), pin('WS1', 'IN.S+'), 'ESS', { name: 'KS1-S1+' });
    net(pin('KS1', '4'), pin('WS1', 'IN.S-'), 'ESS', { name: 'KS1-S1-' });
    net(pin('KS2', '2'), pin('WS2', 'IN.S+'), 'ESS', { name: 'KS2-S2+' });
    net(pin('KS2', '4'), pin('WS2', 'IN.S-'), 'ESS', { name: 'KS2-S2-' });
    dev({ id: 'VS1', sheet: SH.ESS, tag: 'VS1', name: '储能母线S1 电压', spec: 'V 传感器', sym: S.voltsens('VS1'), x: 1500, y: 200 });
    dev({ id: 'VS2', sheet: SH.ESS, tag: 'VS2', name: '储能母线S2 电压', spec: 'V 传感器', sym: S.voltsens('VS2'), x: 1500, y: 900 });
    net(pin('WS1', 'VS1.S+'), pin('VS1', '+'), 'ESS', { name: 'VS1+' });
    net(pin('WS1', 'VS1.S-'), pin('VS1', '-'), 'ESS', { name: 'VS1-' });
    net(pin('WS2', 'VS2.S+'), pin('VS2', '+'), 'ESS', { name: 'VS2+' });
    net(pin('WS2', 'VS2.S-'), pin('VS2', '-'), 'ESS', { name: 'VS2-' });

    /* 每储能柜：FU → KM±(独立单极) → 电池；KMp+R 预充并联于 KM+；VB/BI 测点 */
    const cabFU = { 1: 'FU1', 2: 'FU6' };
    for (let c = 1; c <= 2; c++) {
      const y = c === 1 ? 420 : 1120;
      const WS = c === 1 ? 'WS1' : 'WS2';
      dev({ id: cabFU[c], sheet: SH.ESS, tag: cabFU[c], name: '柜' + c + ' 主熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'ESS' }), x: 620, y: y });
      net(pin(WS, 'GB' + c + '.S+'), pin(cabFU[c], '1'), 'ESS', { name: WS + '-' + cabFU[c] + '+' });
      dev({ id: 'KM' + c + 'P', sheet: SH.ESS, tag: 'KM' + c + '+', name: '柜' + c + ' 主正接触器', spec: '单极 DC1500V 250A', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'ESS' }), x: 820, y: y });
      dev({ id: 'KM' + c + 'N', sheet: SH.ESS, tag: 'KM' + c + '-', name: '柜' + c + ' 主负接触器', spec: '单极 DC1500V 250A', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['-'], k: 'ESS' }), x: 820, y: y + 150 });
      net(pin(cabFU[c], '2'), pin('KM' + c + 'P', '1'), 'ESS', { name: cabFU[c] + '-KM' + c + '+' });
      net(pin(WS, 'GB' + c + '.S-'), pin('KM' + c + 'N', '1'), 'ESS', { name: WS + '-KM' + c + '-' });
      /* 预充：KMp + R 串联后并联于 KM+ */
      dev({ id: 'KMp' + c, sheet: SH.ESS, tag: 'KMp' + c, name: '柜' + c + ' 预充接触器', spec: '单极 DC1500V 10A', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'ESS' }), x: 1020, y: y - 120 });
      dev({ id: 'R' + c, sheet: SH.ESS, tag: 'R' + c, name: '柜' + c + ' 预充电阻', spec: '预充限流', sym: C.makeRes({ k: 'ESS' }), x: 1180, y: y - 120 });
      net(pin(cabFU[c], '2'), pin('KMp' + c, '1'), 'ESS', { name: cabFU[c] + '-KMp' + c });
      net(pin('KMp' + c, '2'), pin('R' + c, '1'), 'ESS', { name: 'KMp' + c + '-R' + c });
      net(pin('R' + c, '2'), pin('KM' + c + 'P', '2'), 'ESS', { name: 'R' + c + '-KM' + c + '+出' });
      /* 电池电流霍尔 BI（串于主正）+ 电池端电压 VB */
      dev({ id: 'BI' + c, sheet: SH.ESS, tag: 'BI' + c, name: '柜' + c + ' 电池电流', spec: '霍尔电流传感器', sym: C.S.hall(), x: 1020, y: y });
      net(pin('KM' + c + 'P', '2'), pin('BI' + c, 'P1'), 'ESS', { name: 'KM' + c + '+-BI' + c });
      dev({ id: 'GB' + c, sheet: SH.ESS, tag: 'GB' + c, name: '储能柜' + c, spec: '1P' + p.essS + 'S · ' + p.essAh + 'Ah · ' + p.essKwh + 'kWh', sym: C.S.battery(c), x: 1280, y: y });
      net(pin('BI' + c, 'P2'), pin('GB' + c, '+'), 'ESS', { name: 'BI' + c + '-GB' + c + '+' });
      net(pin('KM' + c + 'N', '2'), pin('GB' + c, '-'), 'ESS', { name: 'KM' + c + '--GB' + c + '-' });
      dev({ id: 'VB' + c, sheet: SH.ESS, tag: 'VB' + c, name: '柜' + c + ' 电池端电压', spec: 'V 传感器', sym: S.voltsens('VB' + c), x: 1520, y: y });
      net(pin('GB' + c, '+'), pin('VB' + c, '+'), 'ESS', { name: 'VB' + c + '+' });
      net(pin('GB' + c, '-'), pin('VB' + c, '-'), 'ESS', { name: 'VB' + c + '-' });
    }
    /* 簇输入熔断 FU2/FU3(S1→C1/C2)、FU4/FU5(S2→C3/C4) */
    const cluFU = { 1: 'FU2', 2: 'FU3', 3: 'FU4', 4: 'FU5' };
    const cluWS = { 1: 'WS1', 2: 'WS1', 3: 'WS2', 4: 'WS2' };
    for (let k = 1; k <= 4; k++) {
      const y = 300 + (k - 1) * 260;
      dev({ id: cluFU[k], sheet: SH.ESS, tag: cluFU[k], name: 'C' + k + ' 簇输入熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'ESS' }), x: 1850, y: y });
      net(pin(cluWS[k], 'C' + k + '.S+'), pin(cluFU[k], '1'), 'ESS', { name: cluWS[k] + '-' + cluFU[k] + '+' });
      /* AUDIT-PRO: 负极不得与正极同接熔断器一端（原接法造成 S+/S- 短路）；负极直连簇输入母排 */
      net(pin(cluWS[k], 'C' + k + '.S-'), pin('WIN' + k, 'IN.S-'), 'ESS', { name: cluWS[k] + '-WIN' + k + '-负极' });
    }

    /* ---------- 页3：4簇 DC/DC 星形 + FG 熔断 + KG± + 簇母排 ---------- */
    /* 每簇 3 组叠框(×3/×3/×2 台并联，PDF 注6 叠框符号)，输入取自 FU(储能母线)，
     * 输出经 FG 并联 → KG±(独立单极) → 簇母排（星形）。叠框大幅降低布线密度。 */
    const groupSizes = [3, 3, 2];
    for (let k = 1; k <= 4; k++) {
      const baseY = 160 + (k - 1) * 640;
      const fu = cluFU[k];
      /* 簇输入母排（FU 输出 → 3 组 B+/B-） */
      const inTaps = [{ id: 'IN', wires: ['S+', 'S-'], side: 'N', label: fu, gap: 80 }];
      for (let g = 0; g < 3; g++) inTaps.push({ id: 'G' + (g + 1), wires: ['S+', 'S-'], side: 'S', label: '×' + groupSizes[g], gap: 90 });
      dev({ id: 'WIN' + k, sheet: SH.DCDC, tag: 'WIN' + k, name: 'C' + k + ' 簇输入母排', spec: 'DC/DC 输入 · 来自储能母线', sym: C.makeBus({ bars: ESSBARS, taps: inTaps, dropPitch: 30, barPitch: 24 }), x: 280, y: baseY });
      net(pin(fu, '2'), pin('WIN' + k, 'IN.S+'), 'ESS', { name: fu + '-WIN' + k + '+' });
      /* 3 组叠框 + 每组输出 FG 熔断 */
      const fgIds = [];
      const grpIds = [];
      for (let g = 0; g < 3; g++) {
        const gid = 'DG' + k + '_' + (g + 1);
        const fg = 'FG' + k + '_' + (g + 1);
        grpIds.push(gid); fgIds.push(fg);
        const gy = baseY + 60 + g * 180;
        dev({ id: gid, sheet: SH.DCDC, tag: gid, name: 'C' + k + ' DC/DC 组' + (g + 1), spec: '×' + groupSizes[g] + ' 台 ' + p.dcdcKw + 'kW 并联·隔离·反灌阻断', sym: S.dcdcStack(gid, p.dcdcKw, groupSizes[g]), x: 640, y: gy });
        net(pin('WIN' + k, 'G' + (g + 1) + '.S+'), pin(gid, 'B+'), 'ESS', { name: 'WIN' + k + '-' + gid + '+入' });
        net(pin('WIN' + k, 'G' + (g + 1) + '.S-'), pin(gid, 'B-'), 'ESS', { name: 'WIN' + k + '-' + gid + '-入' });
        dev({ id: fg, sheet: SH.DCDC, tag: fg, name: 'C' + k + ' 组' + (g + 1) + ' 输出熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'DC' }), x: 1080, y: gy });
        net(pin(gid, 'V+'), pin(fg, '1'), 'DC', { name: gid + '-' + fg + '+' });
      }
      /* 三组 FG 输出并联 → KG+/KG-（独立单极）→ 簇母排（星形） */
      dev({ id: 'KG' + k + 'P', sheet: SH.DCDC, tag: 'KG' + k + '+', name: 'C' + k + ' 簇正接触器', spec: '单极 DC1500V 1250A · I簇限≤1000A', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'DC' }), x: 1350, y: baseY + 60 });
      dev({ id: 'KG' + k + 'N', sheet: SH.DCDC, tag: 'KG' + k + '-', name: 'C' + k + ' 簇负接触器', spec: '单极 DC1500V 1250A', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['-'], k: 'DC' }), x: 1350, y: baseY + 240 });
      fgIds.forEach(function (fg) { net(pin(fg, '2'), pin('KG' + k + 'P', '1'), 'DC', { name: fg + '-KG' + k + '+' }); });
      /* 簇负母排：3 组 V- 汇流 → KG- */
      const negTaps = [];
      for (let g = 0; g < 3; g++) negTaps.push({ id: 'G' + (g + 1), wires: ['V-'], side: 'N', label: '×' + groupSizes[g], gap: 90 });
      negTaps.push({ id: 'OUT', wires: ['V-'], side: 'S', label: 'KG-', gap: 80 });
      dev({ id: 'WNEG' + k, sheet: SH.DCDC, tag: 'WNEG' + k, name: 'C' + k + ' 簇负汇流', spec: 'DC-', sym: C.makeBus({ bars: [{ name: 'V-', k: 'DC' }], taps: negTaps, dropPitch: 30, barPitch: 16 }), x: 640, y: baseY + 560 });
      for (let g = 0; g < 3; g++) net(pin(grpIds[g], 'V-'), pin('WNEG' + k, 'G' + (g + 1) + '.V-'), 'DC', { name: grpIds[g] + '-负极汇流' });
      net(pin('WNEG' + k, 'OUT.V-'), pin('KG' + k + 'N', '1'), 'DC', { name: 'WNEG' + k + '-KG' + k + '-' });
      /* 簇母排（KG 输出 → 环网） */
      dev({ id: 'WCL' + k, sheet: SH.DCDC, tag: 'WCL' + k, name: 'C' + k + ' 簇母排', spec: '星形输出 · 接环网', sym: C.makeBus({ bars: DCBARS, taps: [{ id: 'IN', wires: ['DC+', 'DC-'], side: 'N', label: 'KG' + k, gap: 80 }, { id: 'OUT', wires: ['DC+', 'DC-'], side: 'S', label: '→环网', gap: 80 }], dropPitch: 30, barPitch: 24 }), x: 1650, y: baseY + 60 });
      net(pin('KG' + k + 'P', '2'), pin('WCL' + k, 'IN.DC+'), 'DC', { name: 'KG' + k + '+-WCL' + k });
      net(pin('KG' + k + 'N', '2'), pin('WCL' + k, 'IN.DC-'), 'DC', { name: 'KG' + k + '--WCL' + k });
    }

    /* ---------- 页4：环网（S1a/S1b/S2a/S2b/T23/T41 + VN1~VN6） ---------- */
    /* 环网节点：VN1(C1) VN2(枪1) VN3(C2) | VN4(C3) VN5(枪2) VN6(C4)
     * S1a: VN1-VN2, S1b: VN2-VN3, S2a: VN5-VN4, S2b: VN6-VN5, T41: VN1-VN3, T23: VN6-VN4
     * 闭环设计、开环运行：T23/T41 常开；两枪同充时每环弧≥1 断点。 */
    const ringNodes = [
      { id: 'VN1', label: 'VN1 · C1', x: 300, y: 200 },
      { id: 'VN2', label: 'VN2 · 枪1', x: 820, y: 200 },
      { id: 'VN3', label: 'VN3 · C2', x: 1340, y: 200 },
      { id: 'VN6', label: 'VN6 · C4', x: 300, y: 760 },
      { id: 'VN5', label: 'VN5 · 枪2', x: 820, y: 760 },
      { id: 'VN4', label: 'VN4 · C3', x: 1340, y: 760 }
    ];
    ringNodes.forEach(function (n) {
      const taps = [{ id: 'L', wires: ['DC+', 'DC-'], side: 'N', label: '', gap: 50 }, { id: 'R', wires: ['DC+', 'DC-'], side: 'S', label: '', gap: 50 }, { id: 'V', wires: ['DC+', 'DC-'], side: 'S', label: n.id, gap: 50 }];
      if (n.id === 'VN2' || n.id === 'VN5') taps.push({ id: 'KC', wires: ['DC+', 'DC-'], side: 'N', label: 'KC直供', gap: 50 });
      dev({ id: n.id, sheet: SH.RING, tag: n.id, name: '环网节点 ' + n.label, spec: '节点母排 · V 测点', sym: C.makeBus({ bars: DCBARS, taps: taps, dropPitch: 24, barPitch: 20 }), x: n.x, y: n.y });
    });
    /* KC 直供：母线A→KC1→枪1节点(VN2)；母线B→KC2→枪2节点(VN5)（与环网路径互为备选，KC/KS 互锁） */
    net(pin('KC1', '2'), pin('VN2', 'KC.DC+'), 'DC', { name: 'KC1-枪1直供+' });
    net(pin('KC1', '4'), pin('VN2', 'KC.DC-'), 'DC', { name: 'KC1-枪1直供-' });
    net(pin('KC2', '2'), pin('VN5', 'KC.DC+'), 'DC', { name: 'KC2-枪2直供+' });
    net(pin('KC2', '4'), pin('VN5', 'KC.DC-'), 'DC', { name: 'KC2-枪2直供-' });
    /* 簇母排 → 环网节点（跨页）；枪节点 → 枪页（跨页） */
    net(pin('WCL1', 'OUT.DC+'), pin('VN1', 'L.DC+'), 'DC', { name: 'C1簇母排-VN1+' });
    net(pin('WCL1', 'OUT.DC-'), pin('VN1', 'L.DC-'), 'DC', { name: 'C1簇母排-VN1-' });
    net(pin('WCL2', 'OUT.DC+'), pin('VN3', 'R.DC+'), 'DC', { name: 'C2簇母排-VN3+' });
    net(pin('WCL2', 'OUT.DC-'), pin('VN3', 'R.DC-'), 'DC', { name: 'C2簇母排-VN3-' });
    net(pin('WCL3', 'OUT.DC+'), pin('VN4', 'R.DC+'), 'DC', { name: 'C3簇母排-VN4+' });
    net(pin('WCL3', 'OUT.DC-'), pin('VN4', 'R.DC-'), 'DC', { name: 'C3簇母排-VN4-' });
    net(pin('WCL4', 'OUT.DC+'), pin('VN6', 'L.DC+'), 'DC', { name: 'C4簇母排-VN6+' });
    net(pin('WCL4', 'OUT.DC-'), pin('VN6', 'L.DC-'), 'DC', { name: 'C4簇母排-VN6-' });
    /* 环网分段/联络接触器（2极联动） */
    const ringSw = [
      { id: 'S1a', a: 'VN1', b: 'VN2', x: 560, y: 180, name: '环网 S1a（VN1-VN2）' },
      { id: 'S1b', a: 'VN2', b: 'VN3', x: 1080, y: 180, name: '环网 S1b（VN2-VN3）' },
      { id: 'S2b', a: 'VN6', b: 'VN5', x: 560, y: 740, name: '环网 S2b（VN6-VN5）' },
      { id: 'S2a', a: 'VN5', b: 'VN4', x: 1080, y: 740, name: '环网 S2a（VN5-VN4）' },
      { id: 'T41', a: 'VN1', b: 'VN3', x: 820, y: 420, name: '环网联络 T41（VN1-VN3）常开' },
      { id: 'T23', a: 'VN6', b: 'VN4', x: 820, y: 980, name: '环网联络 T23（VN6-VN4）常开' }
    ];
    ringSw.forEach(function (s) {
      dev({ id: s.id, sheet: SH.RING, tag: s.id, name: s.name, spec: '2极联动 DC1500V 1000A · 零电流动作', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: s.x, y: s.y });
      net(pin(s.a, 'R.DC+'), pin(s.id, '1'), 'DC', { name: s.a + '-' + s.id + '+' });
      net(pin(s.id, '2'), pin(s.b, 'L.DC+'), 'DC', { name: s.id + '-' + s.b + '+' });
      net(pin(s.a, 'R.DC-'), pin(s.id, '3'), 'DC', { name: s.a + '-' + s.id + '-' });
      net(pin(s.id, '4'), pin(s.b, 'L.DC-'), 'DC', { name: s.id + '-' + s.b + '-' });
    });
    /* 节点电压传感器 VN1~VN6 */
    ringNodes.forEach(function (n, i) {
      dev({ id: 'V' + n.id, sheet: SH.RING, tag: 'V' + n.id, name: n.label + ' 电压', spec: 'V 传感器', sym: S.voltsens('V' + n.id), x: n.x + 120, y: n.y + 120 });
      net(pin(n.id, 'V.DC+'), pin('V' + n.id, '+'), 'DC', { name: n.id + '-V+' });
      net(pin(n.id, 'V.DC-'), pin('V' + n.id, '-'), 'DC', { name: n.id + '-V-' });
    });

    /* ---------- 页5：枪出口（FO → KO± → MCS 枪 + KR/Rb 泄放 + IMD + DCU） ---------- */
    for (let g = 1; g <= 2; g++) {
      const y = 200 + (g - 1) * 560;
      const node = g === 1 ? 'VN2' : 'VN5';
      dev({ id: 'FO' + g, sheet: SH.GUN, tag: 'FO' + g, name: '枪' + g + ' 出口熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'DC' }), x: 300, y: y });
      net(pin(node, 'V.DC+'), pin('FO' + g, '1'), 'DC', { name: node + '-FO' + g + '+' });
      dev({ id: 'KO' + g + 'P', sheet: SH.GUN, tag: 'KO' + g + '+', name: '枪' + g + ' 出口正接触器', spec: '单极 DC1500V 1000A · 独立两极', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'DC' }), x: 520, y: y });
      dev({ id: 'KO' + g + 'N', sheet: SH.GUN, tag: 'KO' + g + '-', name: '枪' + g + ' 出口负接触器', spec: '单极 DC1500V 1000A · 独立两极', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['-'], k: 'DC' }), x: 520, y: y + 150 });
      net(pin('FO' + g, '2'), pin('KO' + g + 'P', '1'), 'DC', { name: 'FO' + g + '-KO' + g + '+' });
      net(pin(node, 'V.DC-'), pin('KO' + g + 'N', '1'), 'DC', { name: node + '-KO' + g + '-' });
      dev({ id: 'XS' + g, sheet: SH.GUN, tag: 'XS' + g, name: 'MCS 充电枪' + g, spec: '液冷 · ≤1250V / ' + p.gunA + 'A', sym: S.mcsGun('XS' + g), x: 820, y: y });
      net(pin('KO' + g + 'P', '2'), pin('XS' + g, 'DC+'), 'DC', { name: 'KO' + g + '+-XS' + g });
      net(pin('KO' + g + 'N', '2'), pin('XS' + g, 'DC-'), 'DC', { name: 'KO' + g + '--XS' + g });
      net(pin('XS' + g, 'PE'), pin('PE1', 'XS' + g + '.PE'), 'PE', { name: 'XS' + g + '-PE' });
      /* KR + Rb 泄放（仅 KO± 两极 FB 均断且上游已隔离时合） */
      dev({ id: 'KR' + g, sheet: SH.GUN, tag: 'KR' + g, name: '枪' + g + ' 泄放接触器', spec: '单极 · 联锁约束', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'DC' }), x: 1120, y: y });
      dev({ id: 'Rb' + g, sheet: SH.GUN, tag: 'Rb' + g, name: '枪' + g + ' 泄放电阻', spec: '温度/电流监测+热熔断', sym: C.makeRes({ k: 'DC' }), x: 1280, y: y });
      net(pin('KO' + g + 'P', '2'), pin('KR' + g, '1'), 'DC', { name: 'KO' + g + '+-KR' + g });
      net(pin('KR' + g, '2'), pin('Rb' + g, '1'), 'DC', { name: 'KR' + g + '-Rb' + g });
      net(pin('Rb' + g, '2'), pin('KO' + g + 'N', '2'), 'DC', { name: 'Rb' + g + '-KO' + g + '-' });
      /* 枪端电压 VG + IMD（每连通域唯一） */
      dev({ id: 'VG' + g, sheet: SH.GUN, tag: 'VG' + g, name: '枪' + g + ' 端电压', spec: 'V 传感器', sym: S.voltsens('VG' + g), x: 1120, y: y + 150 });
      net(pin('XS' + g, 'DC+'), pin('VG' + g, '+'), 'DC', { name: 'VG' + g + '+' });
      net(pin('XS' + g, 'DC-'), pin('VG' + g, '-'), 'DC', { name: 'VG' + g + '-' });
      dev({ id: 'IMD' + g, sheet: SH.GUN, tag: 'IMD' + g, name: '绝缘监测 ' + g, spec: '每电气连通域仅 1 套生效', sym: C.S.imd(), x: 1240, y: y + 360 });
      net(pin('VG' + g, '+'), pin('IMD' + g, 'DC+'), 'DC', { name: 'IMD' + g + '-DC+' });
      net(pin('VG' + g, '-'), pin('IMD' + g, 'DC-'), 'DC', { name: 'IMD' + g + '-DC-' });
      net(pin('IMD' + g, 'PE'), pin('PE1', 'IMD' + g + '.PE'), 'PE', { name: 'IMD' + g + '-PE' });
      /* DCU 枪节点控制器 */
      dev({ id: 'DCU' + g, sheet: SH.GUN, tag: 'DCU' + g, name: '枪' + g + ' 电气连通域控制器', spec: '唯一电压主控 · 均流 · EV通信(CC/S±)', sym: S.ctrl('DCU' + g, '枪' + g + ' 连通域', [{ n: 'VN', name: 'VN采样', k: 'CTL', t: 'in' }, { n: 'VG', name: 'VG采样', k: 'CTL', t: 'in' }, { n: 'IMD', name: 'IMD', k: 'CTL', t: 'in' }, { n: 'EN', name: 'SC使能', k: 'SAF', t: 'in' }, { n: 'A', name: 'IMD-485A', k: 'COMM', t: 'bi' }, { n: 'B', name: 'IMD-485B', k: 'COMM', t: 'bi' }], [{ n: 'KO', name: 'KO驱动', k: 'CTL', t: 'out' }, { n: 'KR', name: 'KR驱动', k: 'CTL', t: 'out' }, { n: 'CC1', name: 'CC1', k: 'CTL', t: 'bi' }, { n: 'CC2', name: 'CC2', k: 'CTL', t: 'bi' }, { n: 'S+', name: 'S+', k: 'COMM', t: 'bi' }, { n: 'S-', name: 'S-', k: 'COMM', t: 'bi' }]), x: 1750, y: y });
      net(pin('VG' + g, '+'), pin('DCU' + g, 'VG'), 'CTL', { name: 'VG' + g + '-DCU' + g });
      net(pin('V' + node, '+'), pin('DCU' + g, 'VN'), 'CTL', { name: node + '-DCU' + g + '-VN采样' });
      net(pin('IMD' + g, 'ALM'), pin('DCU' + g, 'IMD'), 'CTL', { name: 'IMD' + g + '-DCU' + g });
      net(pin('IMD' + g, 'A'), pin('DCU' + g, 'A'), 'COMM', { name: 'IMD' + g + '-485A-DCU' + g });
      net(pin('IMD' + g, 'B'), pin('DCU' + g, 'B'), 'COMM', { name: 'IMD' + g + '-485B-DCU' + g });
      net(pin('DCU' + g, 'KO'), pin('KO' + g + 'P', 'A1'), 'CTL', { name: 'DCU' + g + '-KO' + g + '+' });
      net(pin('DCU' + g, 'KO'), pin('KO' + g + 'N', 'A1'), 'CTL', { name: 'DCU' + g + '-KO' + g + '-' });
      net(pin('DCU' + g, 'KR'), pin('KR' + g, 'A1'), 'CTL', { name: 'DCU' + g + '-KR' + g });
      net(pin('XS' + g, 'CC1'), pin('DCU' + g, 'CC1'), 'CTL', { name: 'XS' + g + '-CC1-DCU' + g });
      net(pin('XS' + g, 'CC2'), pin('DCU' + g, 'CC2'), 'CTL', { name: 'XS' + g + '-CC2-DCU' + g });
      net(pin('XS' + g, 'S+'), pin('DCU' + g, 'S+'), 'COMM', { name: 'XS' + g + '-S+-DCU' + g });
      net(pin('XS' + g, 'S-'), pin('DCU' + g, 'S-'), 'COMM', { name: 'XS' + g + '-S--DCU' + g });
    }

    /* ---------- 页6：控制架构 + 硬线安全链 + 互锁 ---------- */
    const emsRight = [{ n: 'DCU1', name: 'DCU1', k: 'COMM', t: 'bi' }, { n: 'DCU2', name: 'DCU2', k: 'COMM', t: 'bi' }, { n: 'CANM', name: 'AC/DC模块CAN', k: 'COMM', t: 'bi' }];
    for (let i = 1; i <= G; i++) emsRight.push({ n: 'GA' + i, name: '组控' + i, k: 'COMM', t: 'bi' });
    for (let k = 1; k <= 4; k++) emsRight.push({ n: 'CL' + k, name: '簇控' + k, k: 'COMM', t: 'bi' });
    ['S1a', 'S1b', 'S2a', 'S2b', 'T23', 'T41'].forEach(function (r) { emsRight.push({ n: 'R' + r, name: '环网' + r, k: 'CTL', t: 'out' }); });
    dev({ id: 'EMS', sheet: SH.CTL, tag: 'EMS', name: '站控 / 能量管理', spec: 'SOC·BMS许可·优先级(EV>储能)·工况调度·故障降级', sym: S.ctrl('EMS', '站控/能量管理', [{ n: 'SOC1', name: 'SOC1', k: 'CTL', t: 'in' }, { n: 'SOC2', name: 'SOC2', k: 'CTL', t: 'in' }], emsRight), x: 300, y: 200 });
    dev({ id: 'BMS1', sheet: SH.CTL, tag: 'BMS1', name: '电池管理 1', spec: '许可功率/电压/电流/故障', sym: S.ctrl('BMS1', '储能柜1', [{ n: 'VB', name: 'VB1', k: 'CTL', t: 'in' }, { n: 'BI', name: 'BI1', k: 'CTL', t: 'in' }], [{ n: 'KM', name: 'KM1驱动', k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }, { n: 'CANH', name: 'CANH', k: 'COMM', t: 'bi' }, { n: 'CANL', name: 'CANL', k: 'COMM', t: 'bi' }]), x: 300, y: 500 });
    dev({ id: 'BMS2', sheet: SH.CTL, tag: 'BMS2', name: '电池管理 2', spec: '许可功率/电压/电流/故障', sym: S.ctrl('BMS2', '储能柜2', [{ n: 'VB', name: 'VB2', k: 'CTL', t: 'in' }, { n: 'BI', name: 'BI2', k: 'CTL', t: 'in' }], [{ n: 'KM', name: 'KM2驱动', k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }, { n: 'CANH', name: 'CANH', k: 'COMM', t: 'bi' }, { n: 'CANL', name: 'CANL', k: 'COMM', t: 'bi' }]), x: 300, y: 760 });
    net(pin('BMS1', 'CAN'), pin('EMS', 'SOC1'), 'COMM', { name: 'BMS1-EMS' });
    net(pin('BMS2', 'CAN'), pin('EMS', 'SOC2'), 'COMM', { name: 'BMS2-EMS' });
    net(pin('VB1', '+'), pin('BMS1', 'VB'), 'CTL', { name: 'VB1-BMS1' });
    net(pin('VB2', '+'), pin('BMS2', 'VB'), 'CTL', { name: 'VB2-BMS2' });
    /* AC/DC 组控 ×G */
    for (let i = 1; i <= G; i++) {
      dev({ id: 'GAC' + i, sheet: SH.CTL, tag: 'GAC' + i, name: 'AC/DC 组控 ' + i, spec: '限压≤1250V(KC闭合)·软启/调压', sym: S.ctrl('组控' + i, 'AC/DC 组' + i, [{ n: 'V', name: '母线V', k: 'CTL', t: 'in' }, { n: 'EN', name: 'SC使能', k: 'SAF', t: 'in' }], [{ n: 'KA', name: 'KA' + i, k: 'CTL', t: 'out' }, { n: 'KB', name: 'KB' + i, k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }]), x: 700, y: 160 + (i - 1) * 220 });
      net(pin('GAC' + i, 'KA'), pin('KA' + i, 'A1'), 'CTL', { name: 'GAC' + i + '-KA' + i });
      net(pin('GAC' + i, 'KB'), pin('KB' + i, 'A1'), 'CTL', { name: 'GAC' + i + '-KB' + i });
      net(pin('GAC' + i, 'CAN'), pin('EMS', 'GA' + i), 'COMM', { name: 'GAC' + i + '-EMS' });
    }
    /* DC/DC 簇控 ×4 */
    for (let k = 1; k <= 4; k++) {
      dev({ id: 'CLC' + k, sheet: SH.CTL, tag: 'CLC' + k, name: 'DC/DC 簇控 ' + k, spec: '输出预置/限流·反灌阻断', sym: S.ctrl('簇控' + k, 'C' + k, [{ n: 'V', name: '簇V', k: 'CTL', t: 'in' }, { n: 'EN', name: 'SC使能', k: 'SAF', t: 'in' }], [{ n: 'KG', name: 'KG' + k, k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }]), x: 1100, y: 160 + (k - 1) * 220 });
      net(pin('CLC' + k, 'KG'), pin('KG' + k + 'P', 'A1'), 'CTL', { name: 'CLC' + k + '-KG' + k + '+' });
      net(pin('CLC' + k, 'KG'), pin('KG' + k + 'N', 'A1'), 'CTL', { name: 'CLC' + k + '-KG' + k + '-' });
      net(pin('CLC' + k, 'CAN'), pin('EMS', 'CL' + k), 'COMM', { name: 'CLC' + k + '-EMS' });
    }
    /* 硬线安全链：急停 → 安全继电器（独立于软件，封脉冲+断使能） */
    dev({ id: 'SB1', sheet: SH.CTL, tag: 'SB1', name: '急停按钮', spec: '蘑菇头 自锁 常闭', sym: C.S.estop(), x: 1550, y: 200 });
    dev({ id: 'SR1', sheet: SH.CTL, tag: 'SR1', name: '硬线安全继电器', spec: '急停·IMD/过压/过流·BMS故障 → 封脉冲+断使能', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['SC1', 'SC2'], k: 'SAF', coilK: 'SAF' }), x: 1750, y: 200 });
    net(pin('SB1', '12'), pin('SR1', 'A1'), 'SAF', { name: 'SB1-SR1' });
    /* 24V 控制电源 */
    dev({ id: 'T1', sheet: SH.CTL, tag: 'T1', name: '控制辅源 24V', spec: 'AC→DC24V', sym: C.makeBox({ w: 120, minH: 80, glyph: 'acdc', title: '辅源', sub: 'DC24V', left: [{ n: 'L', name: 'L', k: 'AC', t: 'in' }, { n: 'N', name: 'N', k: 'AC', t: 'in' }], right: [{ n: 'V+', name: '24V+', k: 'AUX', t: 'out' }, { n: 'V-', name: '24V-', k: 'AUX', t: 'out' }] }), x: 1550, y: 500 });

    /* ---------- AC/DC 组 CAN 总线 → EMS ---------- */
    const canTaps = [{ id: 'OUT', wires: ['CANH', 'CANL'], side: 'N', label: '→EMS', gap: 60 }];
    for (let i = 1; i <= G; i++) canTaps.push({ id: 'GA' + i, wires: ['CANH', 'CANL'], side: 'S', label: 'GA' + i, gap: 50 });
    dev({ id: 'WBCAN', sheet: SH.AC, tag: 'WBCAN', name: 'AC/DC 组 CAN 总线', spec: 'CANH/CANL 多点', sym: C.makeBus({ bars: [{ name: 'CANH', k: 'COMM' }, { name: 'CANL', k: 'COMM' }], taps: canTaps, dropPitch: 14, barPitch: 16 }), x: 1150, y: 300 });
    for (let i = 1; i <= G; i++) {
      net(pin('GA' + i, 'CANH'), pin('WBCAN', 'GA' + i + '.CANH'), 'COMM', { name: 'GA' + i + '-CANH' });
      net(pin('GA' + i, 'CANL'), pin('WBCAN', 'GA' + i + '.CANL'), 'COMM', { name: 'GA' + i + '-CANL' });
    }
    net(pin('WBCAN', 'OUT.CANH'), pin('EMS', 'CANM'), 'COMM', { name: 'WBCAN-EMS-H' });
    net(pin('WBCAN', 'OUT.CANL'), pin('EMS', 'CANM'), 'COMM', { name: 'WBCAN-EMS-L' });

    /* ---------- 线圈回线母排 WRTN（T1 24V-）：全部接触器线圈 A2 回线 ---------- */
    const coilIds = [];
    for (let i = 1; i <= G; i++) coilIds.push('KA' + i, 'KB' + i);
    coilIds.push('KC1', 'KC2', 'KS1', 'KS2');
    for (let c = 1; c <= 2; c++) coilIds.push('KM' + c + 'P', 'KM' + c + 'N', 'KMp' + c);
    for (let k = 1; k <= 4; k++) coilIds.push('KG' + k + 'P', 'KG' + k + 'N');
    for (let g = 1; g <= 2; g++) coilIds.push('KO' + g + 'P', 'KO' + g + 'N', 'KR' + g);
    coilIds.push('SR1');
    ['S1a', 'S1b', 'S2a', 'S2b', 'T23', 'T41'].forEach(function (r) { coilIds.push(r); });
    const rtnTaps = [{ id: 'IN', wires: ['V-'], side: 'N', label: 'T1 24V-', gap: 60 }];
    coilIds.forEach(function (id) { rtnTaps.push({ id: id, wires: ['V-'], side: 'S', label: id, gap: 34 }); });
    const auxRtn = [['BI1', 'GND'], ['BI2', 'GND'], ['GB1', '24V-'], ['GB2', '24V-'], ['IMD1', '24V-'], ['IMD2', '24V-']];
    auxRtn.forEach(function (a) { rtnTaps.push({ id: 'R' + a[0], wires: ['V-'], side: 'S', label: a[0], gap: 34 }); });
    for (let i = 1; i <= G; i++) rtnTaps.push({ id: 'STOP' + i, wires: ['V-'], side: 'S', label: 'GA' + i + 'STOP-', gap: 34 });
    dev({ id: 'WRTN', sheet: SH.CTL, tag: 'WRTN', name: '线圈/辅助回线母排 24V-', spec: '接触器线圈 A2 + 传感器/电池/IMD 回线', sym: C.makeBus({ bars: [{ name: 'V-', k: 'AUX' }], taps: rtnTaps, dropPitch: 12, barPitch: 14 }), x: 700, y: 1150 });
    net(pin('T1', 'V-'), pin('WRTN', 'IN.V-'), 'AUX', { name: 'T1-WRTN' });
    coilIds.forEach(function (id) { net(pin(id, 'A2'), pin('WRTN', id + '.V-'), 'AUX', { name: id + '-线圈回线' }); });
    auxRtn.forEach(function (a) { net(pin(a[0], a[1]), pin('WRTN', 'R' + a[0] + '.V-'), 'AUX', { name: a[0] + '-' + a[1] + '-回线' }); });

    /* 24V+ 辅助电源母排 WPOS */
    const posIds = [['BI1', '24V+'], ['BI2', '24V+'], ['GB1', '24V+'], ['GB2', '24V+'], ['IMD1', '24V+'], ['IMD2', '24V+'], ['GB1', 'HEAT'], ['GB2', 'HEAT']];
    const posTaps = [{ id: 'IN', wires: ['V+'], side: 'N', label: 'T1 24V+', gap: 60 }, { id: 'SB', wires: ['V+'], side: 'S', label: '安全链', gap: 50 }, { id: 'SR', wires: ['V+'], side: 'S', label: 'SR1', gap: 50 }];
    posIds.forEach(function (a, i) { posTaps.push({ id: 'P' + i, wires: ['V+'], side: 'S', label: a[0] + '.' + a[1], gap: 40 }); });
    dev({ id: 'WPOS', sheet: SH.CTL, tag: 'WPOS', name: '辅助电源母排 24V+', spec: '传感器/电池/IMD 供电 · 加热 · 安全链', sym: C.makeBus({ bars: [{ name: 'V+', k: 'AUX' }], taps: posTaps, dropPitch: 12, barPitch: 14 }), x: 700, y: 1400 });
    net(pin('T1', 'V+'), pin('WPOS', 'IN.V+'), 'AUX', { name: 'T1-WPOS' });
    posIds.forEach(function (a, i) { net(pin(a[0], a[1]), pin('WPOS', 'P' + i + '.V+'), 'AUX', { name: a[0] + '-' + a[1] + '-供电' }); });

    /* 硬线安全链：24V+ → SB1 → SR1 线圈；SR1 SC1/SC2 → WSC → 控制器 EN */
    net(pin('WPOS', 'SB.V+'), pin('SB1', '11'), 'SAF', { name: 'WPOS-SB1-安全链电源' });
    net(pin('WPOS', 'SR.V+'), pin('SR1', '1'), 'SAF', { name: 'WPOS-SR1-SC1入' });
    net(pin('WPOS', 'SR.V+'), pin('SR1', '3'), 'SAF', { name: 'WPOS-SR1-SC2入' });
    const enTargets = [];
    for (let i = 1; i <= G; i++) enTargets.push('GAC' + i);
    for (let k = 1; k <= 4; k++) enTargets.push('CLC' + k);
    enTargets.push('DCU1', 'DCU2');
    const scTaps = [{ id: 'IN1', wires: ['SC'], side: 'N', label: 'SR1.SC1', gap: 60 }, { id: 'IN2', wires: ['SC'], side: 'N', label: 'SR1.SC2', gap: 60 }];
    enTargets.forEach(function (t) { scTaps.push({ id: t, wires: ['SC'], side: 'S', label: t, gap: 44 }); });
    for (let i = 1; i <= G; i++) scTaps.push({ id: 'STOP' + i, wires: ['SC'], side: 'S', label: 'GA' + i + 'STOP', gap: 40 });
    dev({ id: 'WSC', sheet: SH.CTL, tag: 'WSC', name: '安全使能母排 SC', spec: 'SR1 双通道触点 → 控制器使能(封脉冲)', sym: C.makeBus({ bars: [{ name: 'SC', k: 'SAF' }], taps: scTaps, dropPitch: 12, barPitch: 14 }), x: 1100, y: 1400 });
    net(pin('SR1', '2'), pin('WSC', 'IN1.SC'), 'SAF', { name: 'SR1-SC1-WSC' });
    net(pin('SR1', '4'), pin('WSC', 'IN2.SC'), 'SAF', { name: 'SR1-SC2-WSC' });
    enTargets.forEach(function (t) { net(pin('WSC', t + '.SC'), pin(t, 'EN'), 'SAF', { name: 'WSC-' + t + '-EN' }); });
    /* AC/DC 模块 STOP+/STOP- 安全停止输入（9~15V 使能）：接安全使能母排与 0V 回线 */
    for (let i = 1; i <= G; i++) {
      net(pin('GA' + i, 'STOP+'), pin('WSC', 'STOP' + i + '.SC'), 'SAF', { name: 'GA' + i + '-STOP+' });
      net(pin('GA' + i, 'STOP-'), pin('WRTN', 'STOP' + i + '.V-'), 'SAF', { name: 'GA' + i + '-STOP-' });
    }

    /* 电池 CAN → BMS；BI.OUT → BMS；环网 S/T 线圈由 EMS 驱动 */
    for (let c = 1; c <= 2; c++) {
      net(pin('GB' + c, 'CANH'), pin('BMS' + c, 'CANH'), 'COMM', { name: 'GB' + c + '-CANH-BMS' + c });
      net(pin('GB' + c, 'CANL'), pin('BMS' + c, 'CANL'), 'COMM', { name: 'GB' + c + '-CANL-BMS' + c });
      net(pin('BI' + c, 'OUT'), pin('BMS' + c, 'BI'), 'CTL', { name: 'BI' + c + '-OUT-BMS' + c });
    }
    ['S1a', 'S1b', 'S2a', 'S2b', 'T23', 'T41'].forEach(function (r) { net(pin('EMS', 'R' + r), pin(r, 'A1'), 'CTL', { name: 'EMS-环网' + r }); });
    /* 组控电压采样 */
    for (let i = 1; i <= G; i++) net(pin('VA', '+'), pin('GAC' + i, 'V'), 'CTL', { name: 'VA-GAC' + i + '-母线V' });
    for (let k = 1; k <= 4; k++) net(pin('WCL' + k, 'OUT.DC+'), pin('CLC' + k, 'V'), 'CTL', { name: 'WCL' + k + '-CLC' + k + '-簇V' });
    /* 剩余线圈 A1 驱动：KC/KS 由 EMS，KM/KMp 由 BMS */
    net(pin('EMS', 'DCU1'), pin('KC1', 'A1'), 'CTL', { name: 'EMS-KC1' });
    net(pin('EMS', 'DCU2'), pin('KC2', 'A1'), 'CTL', { name: 'EMS-KC2' });
    net(pin('EMS', 'DCU1'), pin('KS1', 'A1'), 'CTL', { name: 'EMS-KS1' });
    net(pin('EMS', 'DCU2'), pin('KS2', 'A1'), 'CTL', { name: 'EMS-KS2' });
    for (let c = 1; c <= 2; c++) {
      net(pin('BMS' + c, 'KM'), pin('KM' + c + 'P', 'A1'), 'CTL', { name: 'BMS' + c + '-KM' + c + '+' });
      net(pin('BMS' + c, 'KM'), pin('KM' + c + 'N', 'A1'), 'CTL', { name: 'BMS' + c + '-KM' + c + '-' });
      net(pin('BMS' + c, 'KM'), pin('KMp' + c, 'A1'), 'CTL', { name: 'BMS' + c + '-KMp' + c });
    }

    const sheets = [
      { no: SH.AC, id: 'AC', title: '交流进线 · AC/DC 组 · 母线A/B 投切' },
      { no: SH.ESS, id: 'ESS', title: '储能母线S1/S2 · 储能柜 · 预充' },
      { no: SH.DCDC, id: 'DCDC', title: 'DC/DC 簇（星形）· KG 投切' },
      { no: SH.RING, id: 'RING', title: '环网 · S/T 分段联络 · VN 节点' },
      { no: SH.GUN, id: 'GUN', title: '枪出口 · KO/KR · IMD · MCS 枪' },
      { no: SH.CTL, id: 'CTL', title: '控制架构 · 硬线安全链 · 互锁' }
    ];

    const design = {
      params: Object.assign({ family: 'starring', name: p.name, std: 'GB' }, p),
      sheets: sheets, devices: D, nets: N, wires: [], status: 'CONCEPT_DRAFT—PROFESSIONAL_REVIEW_REQUIRED', _ni: null
    };
    reflow(design);
    splitCrossSheet(design);
    return design;
  }

  /* 按页展开坐标到 20 单位网格，给正交走线留车道 */
  function reflow(design) {
    const spacing = { 1: { x: 2.4, y: 2.1 }, 2: { x: 1.5, y: 1.5 }, 3: { x: 1.5, y: 1.4 }, 4: { x: 1.5, y: 1.5 }, 5: { x: 1.8, y: 1.8 }, 6: { x: 1.5, y: 1.5 } };
    design.devices.forEach(function (d) {
      const s = spacing[d.sheet];
      if (!s || d.x == null || d.y == null) return;
      d.x = Math.round(d.x * s.x / 20) * 20;
      d.y = Math.round(d.y * s.y / 20) * 20;
    });
  }

  /* ---------- 跨页网 → 跨页符对（对齐 mwess / EVSE attach/xref 机制） ---------- */
  function pinDirOf(dv, pn) { const p = (dv.sym.pins || []).find(function (q) { return q.n === pn; }); return p ? p.d : 'W'; }
  function splitCrossSheet(design) {
    const byId = {}; design.devices.forEach(function (d) { byId[d.id] = d; });
    const keep = []; let xn = 0;
    design.nets.forEach(function (n) {
      const A = byId[n.a.d], B = byId[n.b.d];
      if (!A || !B || A.sheet === B.sheet) { keep.push(n); return; }
      xn++;
      const sA = 'XR' + String(xn).padStart(3, '0') + 'A', sB = 'XR' + String(xn).padStart(3, '0') + 'B';
      const labA = '→' + B.sheet + '/' + B.id + ':' + n.b.p, labB = '→' + A.sheet + '/' + A.id + ':' + n.a.p;
      const xtag = 'XP' + String(xn).padStart(3, '0');
      const XREF_K = { AC: 'AC', DC: 'DC', ESS: 'ESS', PE: 'PE', AUX: 'AUX', COMM: 'COMM', CTL: 'CTL', SAF: 'SAF' };
      const xk = XREF_K[n.cls] || 'CTL';
      const symA = window.EVSE_CORE.S.xref(labA, pinDirOf(A, n.a.p), xtag);
      const symB = window.EVSE_CORE.S.xref(labB, pinDirOf(B, n.b.p), xtag);
      if (symA.pins && symA.pins[0]) symA.pins[0].k = xk;
      if (symB.pins && symB.pins[0]) symB.pins[0].k = xk;
      design.devices.push({ id: sA, sheet: A.sheet, tag: '', name: '跨页连接符', spec: n.name || '', xref: true, xrefLabel: labA, xrefTag: xtag, sym: symA, attach: { d: A.id, p: n.a.p } });
      design.devices.push({ id: sB, sheet: B.sheet, tag: '', name: '跨页连接符', spec: n.name || '', xref: true, xrefLabel: labB, xrefTag: xtag, sym: symB, attach: { d: B.id, p: n.b.p } });
      keep.push({ id: n.id + 'a', name: n.name + '/1', cls: n.cls, a: n.a, b: { d: sA, p: '1' }, xpair: n.name });
      keep.push({ id: n.id + 'b', name: n.name + '/2', cls: n.cls, a: { d: sB, p: '1' }, b: n.b, xpair: n.name });
    });
    design.nets = keep;
    positionXrefs(design);
  }
  function positionXrefs(design) {
    const byId = {}; design.devices.forEach(function (d) { byId[d.id] = d; });
    const bodies = {};
    design.devices.forEach(function (d) { if (d.xref || d.x == null) return; (bodies[d.sheet] = bodies[d.sheet] || []).push({ x: d.x - 8, y: d.y - 8, w: d.sym.w + 16, h: d.sym.h + 16 }); });
    const hit = function (sheet, x, y, w, h) { return (bodies[sheet] || []).some(function (b) { return x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y; }); };
    design.devices.forEach(function (d) {
      if (!d.xref || !d.attach) return;
      const anc = byId[d.attach.d]; if (!anc || anc.x == null) return;
      const p = (anc.sym.pins || []).find(function (q) { return q.n === d.attach.p; }); if (!p) return;
      const ax = anc.x + p.x, ay = anc.y + p.y, dir = p.d, w = d.sym.w, h = d.sym.h;
      const DV = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[dir] || [1, 0];
      const PER = (dir === 'N' || dir === 'S') ? [1, 0] : [0, 1];
      let placed = false;
      for (let dist = 46; dist <= 760 && !placed; dist += 22) {
        for (let li = 0; li < 11 && !placed; li++) {
          const lat = [0, 20, -20, 40, -40, 62, -62, 86, -86, 110, -110][li];
          const x = ax + DV[0] * dist + PER[0] * lat - w / 2, y = ay + DV[1] * dist + PER[1] * lat - h / 2;
          if (!hit(d.sheet, x, y, w, h)) { d.x = Math.round(x); d.y = Math.round(y); placed = true; }
        }
      }
      if (!placed) { d.x = Math.round(ax + DV[0] * 800); d.y = Math.round(ay + DV[1] * 800); }
    });
  }

  return { VERSION: VERSION, defaults: defaults, normalize: normalize, S: S, P: P, build: build };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_STARRING;
