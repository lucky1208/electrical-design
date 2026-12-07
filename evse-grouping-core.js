/* ============================================================
 * GROUPING CORE v1.0 —— 吉利智充 C12 2.0「分组架构」原理图生成器
 * ------------------------------------------------------------
 * 依据《吉利智充C12-2.0系统架构_全套2.pdf》（设计：卢继雄 2026-12-01）
 *   相对上一版（4 簇星形 + 环网）：取消星形/环网，DC/DC 分 2 组固定对应两枪。
 * 与 evse-core / evse-mwess-core / evse-starring-core 并存：family==='grouping' 启用。
 *
 * 「分组架构」= DC/DC 分组 + 组↔枪固定一对一（无环网、不借用）：
 *   3×AC/DC 组(2×80kW) → 母线A/B（KA/KB 互锁）→ KC 直供枪 / KS 接储能母线S1/S2
 *   2 储能柜(1P400S·KM±+预充)
 *   DC/DC 共 24×80kW 分 2 组：
 *     G1：10×80kW=800kW，取自 S1 → 枪节点1；每台输入 FU/输出 FG，并联成组汇流排，经 KG1±(1对)
 *     G2：7 子组×2×80kW=1120kW，取自 S2 → 枪节点2；每子组输入 FU/输出 FG，各带 KG2.k±(7对，可单独投退)
 *   每枪节点由本组 DC/DC 与 ACDC 直供(KC)并联供电；每枪节点 1 套 IMD
 *
 * 可配置（对应 PDF 待确认项 #1/#2）：
 *   每组模块数 g1Mod/g2Mod、子组大小 g1Sub/g2Sub（决定 KG 接触器对数 = 模块数/子组大小）、
 *   对应枪 g1Gun/g2Gun、来源母线 g1Bus/g2Bus。子组大小=模块数 → 整组 1 对 KG；子组大小<模块数 → 分子组投退。
 * ============================================================ */
window.EVSE_GROUPING = (function () {
  'use strict';

  const CORE = () => window.EVSE_CORE;
  const VERSION = '1.0.0';

  function defaults() {
    return {
      family: 'grouping',
      name: '吉利智充 C12 · 分组架构',
      acdcKw: 80, acdcPerGroup: 2, acdcGroups: 3,
      dcdcKw: 80,
      g1Mod: 10, g1Sub: 10, g1Gun: 1, g1Bus: 1,
      g2Mod: 14, g2Sub: 2, g2Gun: 2, g2Bus: 2,
      busV: 1500, gunV: 1250, gunA: 1000, gunCount: 2,
      essCab: 2, essS: 400, essAh: 113, essKwh: 144.6
    };
  }

  /* 子组大小须整除模块数：取最接近请求值的约数 */
  function snapDivisor(mod, want) {
    const divs = [];
    for (let i = 1; i <= mod; i++) if (mod % i === 0) divs.push(i);
    let best = divs[0];
    divs.forEach(function (d) { if (Math.abs(d - want) < Math.abs(best - want)) best = d; });
    return best;
  }

  function normalize(par) {
    const p = Object.assign(defaults(), par || {});
    const num = function (v, f) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : f; };
    p.acdcKw = Math.max(20, Math.min(160, Math.round(num(p.acdcKw, 80))));
    p.dcdcKw = Math.max(20, Math.min(160, Math.round(num(p.dcdcKw, 80))));
    const gChoices = [2, 3, 4];
    p.acdcGroups = gChoices.reduce(function (b, n) { return Math.abs(n - num(p.acdcGroups, 3)) < Math.abs(b - num(p.acdcGroups, 3)) ? n : b; }, 3);
    p.acdcPerGroup = 2;
    p.g1Mod = Math.max(1, Math.min(24, Math.round(num(p.g1Mod, 10))));
    p.g2Mod = Math.max(1, Math.min(24, Math.round(num(p.g2Mod, 14))));
    p.g1Sub = snapDivisor(p.g1Mod, Math.round(num(p.g1Sub, p.g1Mod)));
    p.g2Sub = snapDivisor(p.g2Mod, Math.round(num(p.g2Sub, 2)));
    p.g1Gun = num(p.g1Gun, 1) === 2 ? 2 : 1;
    p.g2Gun = num(p.g2Gun, 2) === 2 ? 2 : 1;
    p.g1Bus = num(p.g1Bus, 1) === 2 ? 2 : 1;
    p.g2Bus = num(p.g2Bus, 2) === 2 ? 2 : 1;
    p.busV = 1500; p.gunV = 1250; p.gunA = 1000; p.gunCount = 2;
    p.essCab = 2; p.essS = 400; p.essAh = 113;
    p.essKwh = Math.round(p.essS * 3.2 * p.essAh / 1000 * 10) / 10;
    p.family = 'grouping';
    return p;
  }

  /* ---------- 符号库 ---------- */
  const S = {};
  const P = (n, name, x, y, d, k, t, len, ercType) => ({
    n, name, x, y, d, k, t: t || 'pas', len: len == null ? 8 : len,
    ercType: ercType || 'unclassified', ercStatus: ercType ? 'modeled' : 'unknown', ercSourceId: null
  });
  S.acdcGroup = function (tag, kw, nMod) {
    const C = CORE();
    return C.makeBox({
      w: 150, minH: 110, glyph: 'acdc', title: 'AC/DC 组 ' + tag, sub: nMod + '×' + kw + 'kW 并联',
      top: [
        { n: 'L1', name: '1 L1', k: 'AC', t: 'in' },
        { n: 'L2', name: '2 L2', k: 'AC', t: 'in' },
        { n: 'L3', name: '3 L3', k: 'AC', t: 'in' }
      ],
      bottom: [{ n: 'DC+', name: 'DC+', k: 'DC', t: 'out' }, { n: 'DC-', name: 'DC-', k: 'DC', t: 'out' }, { n: 'PE', name: 'PE', k: 'PE', t: 'in' }],
      right: [
        { n: 'CANH', name: '5 CAN+ / CANH', k: 'COMM', t: 'bi' },
        { n: 'CANL', name: '6 CAN- / CANL', k: 'COMM', t: 'bi' },
        { n: 'STOP+', name: '11 STOP+ (9~15V)', k: 'SAF', t: 'in' },
        { n: 'STOP-', name: '12 STOP-', k: 'SAF', t: 'in' }
      ],
      tpitch: 28, bpitch: 46
    });
  };
  S.dcdcStack = function (tag, kw, n) {
    const C = CORE();
    const sym = C.makeBox({
      w: 150, minH: 110, glyph: 'dcdc', title: 'DC/DC ×' + n, sub: kw + 'kW 并联·隔离·反灌阻断',
      left: [{ n: 'B+', name: 'B+', k: 'ESS', t: 'bi' }, { n: 'B-', name: 'B-', k: 'ESS', t: 'bi' }],
      right: [{ n: 'V+', name: 'V+', k: 'DC', t: 'bi' }, { n: 'V-', name: 'V-', k: 'DC', t: 'bi' }],
      bottom: [{ n: 'PE', name: 'PE', k: 'PE', t: 'in' }],
      pitch: 34, bpitch: 44
    });
    sym.draw.unshift(['R', 8, -8, sym.w, sym.h], ['R', 4, -4, sym.w, sym.h]);
    return sym;
  };
  S.voltsens = function () {
    const d = [['C', 20, 20, 16], ['T', 20, 25, 'V', 12, 'm', 'title'], ['L', 20, 0, 20, 4], ['L', 20, 36, 20, 40]];
    return { w: 40, h: 40, draw: d, nameIn: true, tagAt: { x: 44, y: 24, a: 's' }, pins: [P('+', '+', 20, 0, 'N', 'DC', 'in', 0, 'passive'), P('-', '-', 20, 40, 'S', 'DC', 'in', 0, 'passive')] };
  };
  S.mcsGun = function (tag) {
    const C = CORE();
    return C.makeBox({
      w: 150, minH: 130, title: 'MCS 充电枪 ' + tag, sub: '液冷 · ≤1250V',
      left: [{ n: 'DC+', name: 'DC+', k: 'DC', t: 'bi' }, { n: 'DC-', name: 'DC-', k: 'DC', t: 'bi' }, { n: 'PE', name: 'PE', k: 'PE', t: 'bi' }, { n: 'CC1', name: 'CC1', k: 'CTL', t: 'bi' }, { n: 'CC2', name: 'CC2', k: 'CTL', t: 'bi' }, { n: 'S+', name: 'S+', k: 'COMM', t: 'bi' }, { n: 'S-', name: 'S-', k: 'COMM', t: 'bi' }],
      pitch: 18
    });
  };
  S.ctrl = function (title, sub, left, right, bottom) {
    const C = CORE();
    return C.makeBox({ w: 150, minH: 90, title: title, sub: sub || '', left: left || [], right: right || [], bottom: bottom || [], pitch: 18 });
  };

  /* 子组位号：整组(nSub==1)用 base+g，分子组用 base+g.k */
  function sid(g, k, nSub, base) { return nSub === 1 ? base + g : base + g + '.' + k; }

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

    const SH = { AC: 1, ESS: 2, DCDC: 3, GUN: 4, CTL: 5 };
    const G = p.acdcGroups;
    const PHASES = ['L1', 'L2', 'L3', 'N'];
    const MODULE_AC_PHASES = ['L1', 'L2', 'L3'];
    const DCBARS = [{ name: 'DC+', k: 'DC' }, { name: 'DC-', k: 'DC' }];
    const ESSBARS = [{ name: 'S+', k: 'ESS' }, { name: 'S-', k: 'ESS' }];
    const groups = [
      { g: 1, mod: p.g1Mod, sub: p.g1Sub, gun: p.g1Gun, bus: p.g1Bus },
      { g: 2, mod: p.g2Mod, sub: p.g2Sub, gun: p.g2Gun, bus: p.g2Bus }
    ];
    groups.forEach(function (gr) { gr.nSub = gr.mod / gr.sub; });

    /* ---------- 页1：交流进线 + AC/DC 组 + 母线A/B + KA/KB/KC/KS ---------- */
    dev({ id: 'XT1', sheet: SH.AC, tag: 'XT1', name: '交流进线端子排', spec: 'AC 3~ 380V 50Hz 3P+N+PE', sym: C.S.termStrip(['L1', 'L2', 'L3', 'N', 'PE'], 'AC'), x: 120, y: 160 });
    dev({ id: 'QF0', sheet: SH.AC, tag: 'QF0', name: '进线总断路器', spec: '4P 800A MCCB', sym: C.makeSwitch({ poles: 4, marker: 'cb' }), x: 320, y: 140 });
    PHASES.forEach(function (ph, i) { net(pin('XT1', ph), pin('QF0', String(2 * i + 1)), 'AC', { name: 'AC-IN-' + ph }); });
    const acTaps = [{ id: 'IN', wires: PHASES, side: 'N', label: 'QF0', gap: 70 }];
    for (let i = 1; i <= G; i++) acTaps.push({ id: 'G' + i, wires: PHASES, side: 'S', label: 'QF' + i, gap: 70 });
    acTaps.push({ id: 'T1', wires: ['L1', 'N'], side: 'S', label: '辅源T1', gap: 70 });
    dev({ id: 'WAC', sheet: SH.AC, tag: 'WAC', name: '交流分配母排', spec: 'AC 380V 3P+N 分相', sym: C.makeBus({ bars: [{ name: 'L1', k: 'AC' }, { name: 'L2', k: 'AC' }, { name: 'L3', k: 'AC' }, { name: 'N', k: 'AC' }], taps: acTaps, dropPitch: 26, barPitch: 30 }), x: 560, y: 160 });
    PHASES.forEach(function (ph, i) { net(pin('QF0', String(2 * i + 2)), pin('WAC', 'IN.' + ph), 'AC', { name: 'QF0-' + ph }); });
    net(pin('WAC', 'T1.L1'), pin('T1', 'L'), 'AC', { name: 'WAC-T1-L' });
    net(pin('WAC', 'T1.N'), pin('T1', 'N'), 'AC', { name: 'WAC-T1-N' });
    for (let i = 1; i <= G; i++) {
      const y = 420 + (i - 1) * 460;
      dev({ id: 'QF' + i, sheet: SH.AC, tag: 'QF' + i, name: '组断路器 ' + i, spec: '3P 400A（模块无 N；每组约253A）', sym: C.makeSwitch({ poles: 3, marker: 'cb' }), x: 560, y: y });
      MODULE_AC_PHASES.forEach(function (ph, k) { net(pin('WAC', 'G' + i + '.' + ph), pin('QF' + i, String(2 * k + 1)), 'AC', { name: 'WAC-QF' + i + '-' + ph }); });
      dev({ id: 'GA' + i, sheet: SH.AC, tag: 'GA' + i, name: 'AC/DC 组 ' + i, spec: p.acdcPerGroup + '×' + p.acdcKw + 'kW 并联 · DC≤1500V', sym: S.acdcGroup('GA' + i, p.acdcKw, p.acdcPerGroup), x: 820, y: y });
      MODULE_AC_PHASES.forEach(function (ph, k) { net(pin('QF' + i, String(2 * k + 2)), pin('GA' + i, ph), 'AC', { name: 'QF' + i + '-GA' + i + '-' + ph }); });
      dev({ id: 'FA' + i, sheet: SH.AC, tag: 'FA' + i, name: '组输出直流熔断 ' + i, spec: 'DC 1500V 400A', sym: C.makeFuse({ k: 'DC' }), x: 1080, y: y });
      net(pin('GA' + i, 'DC+'), pin('FA' + i, '1'), 'DC', { name: 'GA' + i + '-FA' + i + '+' });
      dev({ id: 'KA' + i, sheet: SH.AC, tag: 'KA' + i, name: '组' + i + '→母线A 接触器', spec: '2极联动 DC1500V 500A', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 1280, y: y });
      dev({ id: 'KB' + i, sheet: SH.AC, tag: 'KB' + i, name: '组' + i + '→母线B 接触器', spec: '2极联动 DC1500V 500A', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['+', '-'], k: 'DC' }), x: 1280, y: y + 150 });
      net(pin('FA' + i, '2'), pin('KA' + i, '1'), 'DC', { name: 'FA' + i + '-KA' + i + '+' });
      net(pin('FA' + i, '2'), pin('KB' + i, '1'), 'DC', { name: 'FA' + i + '-KB' + i + '+' });
      net(pin('GA' + i, 'DC-'), pin('KA' + i, '3'), 'DC', { name: 'GA' + i + '-KA' + i + '-' });
      net(pin('GA' + i, 'DC-'), pin('KB' + i, '3'), 'DC', { name: 'GA' + i + '-KB' + i + '-' });
    }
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
    dev({ id: 'VA', sheet: SH.AC, tag: 'VA', name: '母线A 电压', spec: 'V 传感器', sym: S.voltsens(), x: 2350, y: 420 });
    dev({ id: 'VB', sheet: SH.AC, tag: 'VB', name: '母线B 电压', spec: 'V 传感器', sym: S.voltsens(), x: 2350, y: 900 });
    net(pin('WBA', 'VA.DC+'), pin('VA', '+'), 'DC', { name: 'VA+' });
    net(pin('WBA', 'VA.DC-'), pin('VA', '-'), 'DC', { name: 'VA-' });
    net(pin('WBB', 'VB.DC+'), pin('VB', '+'), 'DC', { name: 'VB+' });
    net(pin('WBB', 'VB.DC-'), pin('VB', '-'), 'DC', { name: 'VB-' });
    const peTaps = [{ id: 'IN', wires: ['PE'], side: 'N', label: '进线', gap: 60 }];
    for (let i = 1; i <= G; i++) peTaps.push({ id: 'GA' + i, wires: ['PE'], side: 'S', label: 'GA' + i, gap: 50 });
    ['XS1', 'XS2', 'IMD1', 'IMD2'].forEach(function (t) { peTaps.push({ id: t, wires: ['PE'], side: 'S', label: t, gap: 50 }); });
    groups.forEach(function (gr) { for (let k = 1; k <= gr.nSub; k++) { const dg = sid(gr.g, k, gr.nSub, 'DG'); peTaps.push({ id: dg, wires: ['PE'], side: 'S', label: dg, gap: 40 }); } });
    dev({ id: 'PE1', sheet: SH.AC, tag: 'PE1', name: '保护接地母排', spec: 'PE · 逐设备抽头', sym: C.makeBus({ bars: [{ name: 'PE', k: 'PE' }], taps: peTaps, dropPitch: 20 }), x: 120, y: 1300 });
    net(pin('XT1', 'PE'), pin('PE1', 'IN.PE'), 'PE', { name: 'PE-IN' });
    for (let i = 1; i <= G; i++) net(pin('GA' + i, 'PE'), pin('PE1', 'GA' + i + '.PE'), 'PE', { name: 'GA' + i + '-PE' });
    groups.forEach(function (gr) { for (let k = 1; k <= gr.nSub; k++) { const dg = sid(gr.g, k, gr.nSub, 'DG'); net(pin(dg, 'PE'), pin('PE1', dg + '.PE'), 'PE', { name: dg + '-PE' }); } });

    /* ---------- 页2：储能母线S1/S2 + 2储能柜 + 预充 + 组输入 ---------- */
    const s1Taps = [{ id: 'IN', wires: ['S+', 'S-'], side: 'N', label: 'KS1', gap: 70 }, { id: 'GB1', wires: ['S+', 'S-'], side: 'S', label: 'FU1→柜1', gap: 80 }, { id: 'VS1', wires: ['S+', 'S-'], side: 'S', label: 'VS1', gap: 60 }];
    const s2Taps = [{ id: 'IN', wires: ['S+', 'S-'], side: 'N', label: 'KS2', gap: 70 }, { id: 'GB2', wires: ['S+', 'S-'], side: 'S', label: 'FU6→柜2', gap: 80 }, { id: 'VS2', wires: ['S+', 'S-'], side: 'S', label: 'VS2', gap: 60 }];
    groups.forEach(function (gr) { (gr.bus === 1 ? s1Taps : s2Taps).push({ id: 'G' + gr.g, wires: ['S+', 'S-'], side: 'S', label: '→G' + gr.g, gap: 80 }); });
    dev({ id: 'WS1', sheet: SH.ESS, tag: 'WS1', name: '储能母线S1（DC/DC 输入）', spec: 'DC ≤1500V · Side A', sym: C.makeBus({ bars: ESSBARS, taps: s1Taps, dropPitch: 30, barPitch: 22 }), x: 300, y: 200 });
    dev({ id: 'WS2', sheet: SH.ESS, tag: 'WS2', name: '储能母线S2（DC/DC 输入）', spec: 'DC ≤1500V · Side A', sym: C.makeBus({ bars: ESSBARS, taps: s2Taps, dropPitch: 30, barPitch: 22 }), x: 300, y: 900 });
    net(pin('KS1', '2'), pin('WS1', 'IN.S+'), 'ESS', { name: 'KS1-S1+' });
    net(pin('KS1', '4'), pin('WS1', 'IN.S-'), 'ESS', { name: 'KS1-S1-' });
    net(pin('KS2', '2'), pin('WS2', 'IN.S+'), 'ESS', { name: 'KS2-S2+' });
    net(pin('KS2', '4'), pin('WS2', 'IN.S-'), 'ESS', { name: 'KS2-S2-' });
    dev({ id: 'VS1', sheet: SH.ESS, tag: 'VS1', name: '储能母线S1 电压', spec: 'V 传感器', sym: S.voltsens(), x: 1500, y: 200 });
    dev({ id: 'VS2', sheet: SH.ESS, tag: 'VS2', name: '储能母线S2 电压', spec: 'V 传感器', sym: S.voltsens(), x: 1500, y: 900 });
    net(pin('WS1', 'VS1.S+'), pin('VS1', '+'), 'ESS', { name: 'VS1+' });
    net(pin('WS1', 'VS1.S-'), pin('VS1', '-'), 'ESS', { name: 'VS1-' });
    net(pin('WS2', 'VS2.S+'), pin('VS2', '+'), 'ESS', { name: 'VS2+' });
    net(pin('WS2', 'VS2.S-'), pin('VS2', '-'), 'ESS', { name: 'VS2-' });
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
      dev({ id: 'KMp' + c, sheet: SH.ESS, tag: 'KMp' + c, name: '柜' + c + ' 预充接触器', spec: '单极 DC1500V 10A', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'ESS' }), x: 1020, y: y - 120 });
      dev({ id: 'R' + c, sheet: SH.ESS, tag: 'R' + c, name: '柜' + c + ' 预充电阻', spec: '预充限流', sym: C.makeRes({ k: 'ESS' }), x: 1180, y: y - 120 });
      net(pin(cabFU[c], '2'), pin('KMp' + c, '1'), 'ESS', { name: cabFU[c] + '-KMp' + c });
      net(pin('KMp' + c, '2'), pin('R' + c, '1'), 'ESS', { name: 'KMp' + c + '-R' + c });
      net(pin('R' + c, '2'), pin('KM' + c + 'P', '2'), 'ESS', { name: 'R' + c + '-KM' + c + '+出' });
      dev({ id: 'BI' + c, sheet: SH.ESS, tag: 'BI' + c, name: '柜' + c + ' 电池电流', spec: '霍尔电流传感器', sym: C.S.hall(), x: 1020, y: y });
      net(pin('KM' + c + 'P', '2'), pin('BI' + c, 'P1'), 'ESS', { name: 'KM' + c + '+-BI' + c });
      dev({ id: 'GB' + c, sheet: SH.ESS, tag: 'GB' + c, name: '储能柜' + c, spec: '1P' + p.essS + 'S · ' + p.essAh + 'Ah · ' + p.essKwh + 'kWh', sym: C.S.battery(c), x: 1280, y: y });
      net(pin('BI' + c, 'P2'), pin('GB' + c, '+'), 'ESS', { name: 'BI' + c + '-GB' + c + '+' });
      net(pin('KM' + c + 'N', '2'), pin('GB' + c, '-'), 'ESS', { name: 'KM' + c + '--GB' + c + '-' });
      dev({ id: 'VB' + c, sheet: SH.ESS, tag: 'VB' + c, name: '柜' + c + ' 电池端电压', spec: 'V 传感器', sym: S.voltsens(), x: 1520, y: y });
      net(pin('GB' + c, '+'), pin('VB' + c, '+'), 'ESS', { name: 'VB' + c + '+' });
      net(pin('GB' + c, '-'), pin('VB' + c, '-'), 'ESS', { name: 'VB' + c + '-' });
    }
    /* 组输入熔断 FUIN{g}：S 母线 → G{g} 输入母排 */
    groups.forEach(function (gr) {
      const WS = gr.bus === 1 ? 'WS1' : 'WS2';
      const y = gr.g === 1 ? 300 : 1000;
      dev({ id: 'FUIN' + gr.g, sheet: SH.ESS, tag: 'FUIN' + gr.g, name: 'G' + gr.g + ' 组输入熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'ESS' }), x: 1850, y: y });
      net(pin(WS, 'G' + gr.g + '.S+'), pin('FUIN' + gr.g, '1'), 'ESS', { name: WS + '-FUIN' + gr.g + '+' });
    });

    /* ---------- 页3：DC/DC 分组（可配置子组 + KG 分配） ---------- */
    let bandY = 160;
    groups.forEach(function (gr) {
      const g = gr.g, nSub = gr.nSub, sub = gr.sub;
      /* 子组网格排布：4 列折行，列/行距留足走线车道 */
      const cols = Math.min(4, nSub), rows = Math.ceil(nSub / cols);
      const colW = 500;
      /* 组输入母排 WIN{g}（FUIN 输出 → 各子组 B+/B-） */
      const inTaps = [{ id: 'IN', wires: ['S+', 'S-'], side: 'N', label: 'FUIN' + g, gap: 80 }];
      for (let k = 1; k <= nSub; k++) inTaps.push({ id: 'S' + k, wires: ['S+', 'S-'], side: 'S', label: (nSub === 1 ? '×' + sub : '子组' + k), gap: 70 });
      dev({ id: 'WIN' + g, sheet: SH.DCDC, tag: 'WIN' + g, name: 'G' + g + ' 组输入母排', spec: 'DC/DC 输入 · 来自 S' + gr.bus, sym: C.makeBus({ bars: ESSBARS, taps: inTaps, dropPitch: 26, barPitch: 22 }), x: 280, y: bandY });
      net(pin('FUIN' + g, '2'), pin('WIN' + g, 'IN.S+'), 'ESS', { name: 'FUIN' + g + '-WIN' + g + '+' });
      net(pin('WS' + gr.bus, 'G' + g + '.S-'), pin('WIN' + g, 'IN.S-'), 'ESS', { name: 'S' + gr.bus + '-WIN' + g + '-负极' });
      /* 各子组：FU(输入) → DG 叠框×sub → FG(输出) → KG± */
      const wclTaps = [];
      for (let k = 1; k <= nSub; k++) {
        const idx = k - 1, col = idx % cols, row = Math.floor(idx / cols);
        const dx = 620 + col * colW, dy = bandY + 60 + row * 400;
        const fu = sid(g, k, nSub, 'FU'), dg = sid(g, k, nSub, 'DG'), fg = sid(g, k, nSub, 'FG');
        const kgp = sid(g, k, nSub, 'KG') + 'P', kgn = sid(g, k, nSub, 'KG') + 'N';
        dev({ id: fu, sheet: SH.DCDC, tag: fu, name: 'G' + g + (nSub === 1 ? '' : ' 子组' + k) + ' 输入熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'ESS' }), x: dx - 120, y: dy });
        net(pin('WIN' + g, 'S' + k + '.S+'), pin(fu, '1'), 'ESS', { name: 'WIN' + g + '-' + fu + '+' });
        dev({ id: dg, sheet: SH.DCDC, tag: dg, name: 'G' + g + (nSub === 1 ? '' : ' 子组' + k) + ' DC/DC', spec: '×' + sub + ' 台 ' + p.dcdcKw + 'kW 并联·隔离·反灌阻断', sym: S.dcdcStack(dg, p.dcdcKw, sub), x: dx, y: dy });
        net(pin(fu, '2'), pin(dg, 'B+'), 'ESS', { name: fu + '-' + dg + '+入' });
        net(pin('WIN' + g, 'S' + k + '.S-'), pin(dg, 'B-'), 'ESS', { name: 'WIN' + g + '-' + dg + '-入' });
        dev({ id: fg, sheet: SH.DCDC, tag: fg, name: 'G' + g + (nSub === 1 ? '' : ' 子组' + k) + ' 输出熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'DC' }), x: dx + 210, y: dy });
        net(pin(dg, 'V+'), pin(fg, '1'), 'DC', { name: dg + '-' + fg + '+' });
        const kgA = nSub === 1 ? '1250A · I组限≤1000A' : '500A · I子组限≤400A';
        dev({ id: kgp, sheet: SH.DCDC, tag: kgp, name: 'G' + g + (nSub === 1 ? '' : ' 子组' + k) + ' 正接触器', spec: '单极 DC1500V ' + kgA, sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'DC' }), x: dx + 330, y: dy });
        dev({ id: kgn, sheet: SH.DCDC, tag: kgn, name: 'G' + g + (nSub === 1 ? '' : ' 子组' + k) + ' 负接触器', spec: '单极 DC1500V ' + kgA, sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['-'], k: 'DC' }), x: dx + 330, y: dy + 130 });
        net(pin(fg, '2'), pin(kgp, '1'), 'DC', { name: fg + '-' + kgp });
        net(pin(dg, 'V-'), pin(kgn, '1'), 'DC', { name: dg + '-' + kgn });
        wclTaps.push({ id: 'S' + k, wires: ['DC+', 'DC-'], side: 'N', label: (nSub === 1 ? 'KG' + g : 'KG' + g + '.' + k), gap: 60 });
        net(pin(kgp, '2'), pin('WCL' + g, 'S' + k + '.DC+'), 'DC', { name: kgp + '-WCL' + g });
        net(pin(kgn, '2'), pin('WCL' + g, 'S' + k + '.DC-'), 'DC', { name: kgn + '-WCL' + g });
      }
      /* 组汇流排 WCL{g} → 枪节点 VN{gun}（无环网，固定一对一） */
      wclTaps.push({ id: 'V', wires: ['DC+', 'DC-'], side: 'S', label: 'VD' + g, gap: 60 });
      wclTaps.push({ id: 'OUT', wires: ['DC+', 'DC-'], side: 'S', label: '→枪' + gr.gun, gap: 80 });
      dev({ id: 'WCL' + g, sheet: SH.DCDC, tag: 'WCL' + g, name: 'G' + g + ' 组汇流排', spec: gr.mod + '×' + p.dcdcKw + 'kW=' + (gr.mod * p.dcdcKw) + 'kW · 接枪' + gr.gun, sym: C.makeBus({ bars: DCBARS, taps: wclTaps, dropPitch: 26, barPitch: 22 }), x: 620 + cols * colW + 80, y: bandY + 60 });
      net(pin('WCL' + g, 'OUT.DC+'), pin('VN' + gr.gun, 'G' + g + '.DC+'), 'DC', { name: 'G' + g + '汇流排-枪' + gr.gun + '+' });
      net(pin('WCL' + g, 'OUT.DC-'), pin('VN' + gr.gun, 'G' + g + '.DC-'), 'DC', { name: 'G' + g + '汇流排-枪' + gr.gun + '-' });
      /* 组汇流排电压 VD{g} */
      dev({ id: 'VD' + g, sheet: SH.DCDC, tag: 'VD' + g, name: 'G' + g + ' 汇流排电压', spec: 'V 传感器', sym: S.voltsens(), x: 620 + cols * colW + 80, y: bandY + 220 });
      net(pin('WCL' + g, 'V.DC+'), pin('VD' + g, '+'), 'DC', { name: 'VD' + g + '+' });
      net(pin('WCL' + g, 'V.DC-'), pin('VD' + g, '-'), 'DC', { name: 'VD' + g + '-' });
      bandY += 60 + rows * 400 + 160;
    });

    /* ---------- 页4：枪节点 + 枪出口（FO→KO±→MCS + KR/Rb + IMD + DCU） ---------- */
    for (let n = 1; n <= 2; n++) {
      const y = 200 + (n - 1) * 620;
      /* 枪节点 VN{n}：本组 DC/DC(WCL) + ACDC 直供(KC) 并联 */
      const vnTaps = [];
      groups.forEach(function (gr) { if (gr.gun === n) vnTaps.push({ id: 'G' + gr.g, wires: ['DC+', 'DC-'], side: 'N', label: 'G' + gr.g, gap: 70 }); });
      vnTaps.push({ id: 'KC', wires: ['DC+', 'DC-'], side: 'N', label: 'KC' + n + '直供', gap: 70 });
      vnTaps.push({ id: 'V', wires: ['DC+', 'DC-'], side: 'S', label: 'VN' + n, gap: 60 });
      vnTaps.push({ id: 'OUT', wires: ['DC+', 'DC-'], side: 'S', label: '→FO', gap: 60 });
      dev({ id: 'VN' + n, sheet: SH.GUN, tag: 'VN' + n, name: '枪节点' + n + '（DCU' + n + '）', spec: 'Side B ≤1250V · 本组DC/DC+ACDC直供并联', sym: C.makeBus({ bars: DCBARS, taps: vnTaps, dropPitch: 26, barPitch: 22 }), x: 300, y: y });
      net(pin('KC' + n, '2'), pin('VN' + n, 'KC.DC+'), 'DC', { name: 'KC' + n + '-枪节点' + n + '+' });
      net(pin('KC' + n, '4'), pin('VN' + n, 'KC.DC-'), 'DC', { name: 'KC' + n + '-枪节点' + n + '-' });
      dev({ id: 'VNN' + n, sheet: SH.GUN, tag: 'VNN' + n, name: '枪节点' + n + ' 电压', spec: 'V 传感器', sym: S.voltsens(), x: 300, y: y + 200 });
      net(pin('VN' + n, 'V.DC+'), pin('VNN' + n, '+'), 'DC', { name: 'VN' + n + '-V+' });
      net(pin('VN' + n, 'V.DC-'), pin('VNN' + n, '-'), 'DC', { name: 'VN' + n + '-V-' });
      dev({ id: 'FO' + n, sheet: SH.GUN, tag: 'FO' + n, name: '枪' + n + ' 出口熔断', spec: 'DC 1500V', sym: C.makeFuse({ k: 'DC' }), x: 620, y: y });
      net(pin('VN' + n, 'OUT.DC+'), pin('FO' + n, '1'), 'DC', { name: 'VN' + n + '-FO' + n + '+' });
      dev({ id: 'KO' + n + 'P', sheet: SH.GUN, tag: 'KO' + n + '+', name: '枪' + n + ' 出口正接触器', spec: '单极 DC1500V 1250A · 独立两极', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'DC' }), x: 820, y: y });
      dev({ id: 'KO' + n + 'N', sheet: SH.GUN, tag: 'KO' + n + '-', name: '枪' + n + ' 出口负接触器', spec: '单极 DC1500V 1250A · 独立两极', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['-'], k: 'DC' }), x: 820, y: y + 150 });
      net(pin('FO' + n, '2'), pin('KO' + n + 'P', '1'), 'DC', { name: 'FO' + n + '-KO' + n + '+' });
      net(pin('VN' + n, 'OUT.DC-'), pin('KO' + n + 'N', '1'), 'DC', { name: 'VN' + n + '-KO' + n + '-' });
      dev({ id: 'XS' + n, sheet: SH.GUN, tag: 'XS' + n, name: 'MCS 充电枪' + n, spec: '液冷 · ≤1250V / ' + p.gunA + 'A', sym: S.mcsGun('XS' + n), x: 1120, y: y });
      net(pin('KO' + n + 'P', '2'), pin('XS' + n, 'DC+'), 'DC', { name: 'KO' + n + '+-XS' + n });
      net(pin('KO' + n + 'N', '2'), pin('XS' + n, 'DC-'), 'DC', { name: 'KO' + n + '--XS' + n });
      net(pin('XS' + n, 'PE'), pin('PE1', 'XS' + n + '.PE'), 'PE', { name: 'XS' + n + '-PE' });
      dev({ id: 'KR' + n, sheet: SH.GUN, tag: 'KR' + n, name: '枪' + n + ' 泄放接触器', spec: '单极 · 联锁约束', sym: C.makeSwitch({ poles: 1, marker: 'km', coil: true, names: ['+'], k: 'DC' }), x: 1420, y: y });
      dev({ id: 'Rb' + n, sheet: SH.GUN, tag: 'Rb' + n, name: '枪' + n + ' 泄放电阻', spec: '温度/电流监测+热熔断', sym: C.makeRes({ k: 'DC' }), x: 1580, y: y });
      net(pin('KO' + n + 'P', '2'), pin('KR' + n, '1'), 'DC', { name: 'KO' + n + '+-KR' + n });
      net(pin('KR' + n, '2'), pin('Rb' + n, '1'), 'DC', { name: 'KR' + n + '-Rb' + n });
      net(pin('Rb' + n, '2'), pin('KO' + n + 'N', '2'), 'DC', { name: 'Rb' + n + '-KO' + n + '-' });
      dev({ id: 'VG' + n, sheet: SH.GUN, tag: 'VG' + n, name: '枪' + n + ' 端电压', spec: 'V 传感器', sym: S.voltsens(), x: 1420, y: y + 150 });
      net(pin('XS' + n, 'DC+'), pin('VG' + n, '+'), 'DC', { name: 'VG' + n + '+' });
      net(pin('XS' + n, 'DC-'), pin('VG' + n, '-'), 'DC', { name: 'VG' + n + '-' });
      dev({ id: 'IMD' + n, sheet: SH.GUN, tag: 'IMD' + n, name: '绝缘监测 ' + n, spec: '每电气连通域仅 1 套生效', sym: C.S.imd(), x: 1120, y: y + 360 });
      net(pin('VG' + n, '+'), pin('IMD' + n, 'DC+'), 'DC', { name: 'IMD' + n + '-DC+' });
      net(pin('VG' + n, '-'), pin('IMD' + n, 'DC-'), 'DC', { name: 'IMD' + n + '-DC-' });
      net(pin('IMD' + n, 'PE'), pin('PE1', 'IMD' + n + '.PE'), 'PE', { name: 'IMD' + n + '-PE' });
      dev({ id: 'DCU' + n, sheet: SH.GUN, tag: 'DCU' + n, name: '枪' + n + ' 电气连通域控制器', spec: '唯一电压主控 · 均流 · EV通信(CC/S±)', sym: S.ctrl('DCU' + n, '枪' + n + ' 连通域', [{ n: 'VN', name: 'VN采样', k: 'CTL', t: 'in' }, { n: 'VG', name: 'VG采样', k: 'CTL', t: 'in' }, { n: 'IMD', name: 'IMD', k: 'CTL', t: 'in' }, { n: 'EN', name: 'SC使能', k: 'SAF', t: 'in' }, { n: 'A', name: 'IMD-485A', k: 'COMM', t: 'bi' }, { n: 'B', name: 'IMD-485B', k: 'COMM', t: 'bi' }], [{ n: 'KO', name: 'KO驱动', k: 'CTL', t: 'out' }, { n: 'KR', name: 'KR驱动', k: 'CTL', t: 'out' }, { n: 'CC1', name: 'CC1', k: 'CTL', t: 'bi' }, { n: 'CC2', name: 'CC2', k: 'CTL', t: 'bi' }, { n: 'S+', name: 'S+', k: 'COMM', t: 'bi' }, { n: 'S-', name: 'S-', k: 'COMM', t: 'bi' }]), x: 1750, y: y });
      net(pin('IMD' + n, 'A'), pin('DCU' + n, 'A'), 'COMM', { name: 'IMD' + n + '-485A-DCU' + n });
      net(pin('IMD' + n, 'B'), pin('DCU' + n, 'B'), 'COMM', { name: 'IMD' + n + '-485B-DCU' + n });
      net(pin('VG' + n, '+'), pin('DCU' + n, 'VG'), 'CTL', { name: 'VG' + n + '-DCU' + n });
      net(pin('VNN' + n, '+'), pin('DCU' + n, 'VN'), 'CTL', { name: 'VN' + n + '-DCU' + n });
      net(pin('IMD' + n, 'ALM'), pin('DCU' + n, 'IMD'), 'CTL', { name: 'IMD' + n + '-DCU' + n });
      net(pin('DCU' + n, 'KO'), pin('KO' + n + 'P', 'A1'), 'CTL', { name: 'DCU' + n + '-KO' + n + '+' });
      net(pin('DCU' + n, 'KO'), pin('KO' + n + 'N', 'A1'), 'CTL', { name: 'DCU' + n + '-KO' + n + '-' });
      net(pin('DCU' + n, 'KR'), pin('KR' + n, 'A1'), 'CTL', { name: 'DCU' + n + '-KR' + n });
      /* 枪导引/通信：CC1/CC2 连接确认 + S± CAN 到车辆 */
      net(pin('XS' + n, 'CC1'), pin('DCU' + n, 'CC1'), 'CTL', { name: 'XS' + n + '-CC1-DCU' + n });
      net(pin('XS' + n, 'CC2'), pin('DCU' + n, 'CC2'), 'CTL', { name: 'XS' + n + '-CC2-DCU' + n });
      net(pin('XS' + n, 'S+'), pin('DCU' + n, 'S+'), 'COMM', { name: 'XS' + n + '-S+-DCU' + n });
      net(pin('XS' + n, 'S-'), pin('DCU' + n, 'S-'), 'COMM', { name: 'XS' + n + '-S--DCU' + n });
    }

    /* ---------- 页5：控制架构 + 硬线安全链 ---------- */
    const emsRight = [{ n: 'DCU1', name: 'DCU1', k: 'COMM', t: 'bi' }, { n: 'DCU2', name: 'DCU2', k: 'COMM', t: 'bi' }, { n: 'CANM', name: 'AC/DC模块CAN', k: 'COMM', t: 'bi' }];
    for (let i = 1; i <= G; i++) emsRight.push({ n: 'GA' + i, name: '组控' + i, k: 'COMM', t: 'bi' });
    emsRight.push({ n: 'GD1', name: 'DC/DC组控1', k: 'COMM', t: 'bi' }, { n: 'GD2', name: 'DC/DC组控2', k: 'COMM', t: 'bi' });
    dev({ id: 'EMS', sheet: SH.CTL, tag: 'EMS', name: '站控 / 能量管理', spec: 'SOC·BMS许可·优先级(EV>储能)·工况调度·故障降级', sym: S.ctrl('EMS', '站控/能量管理', [{ n: 'SOC1', name: 'SOC1', k: 'CTL', t: 'in' }, { n: 'SOC2', name: 'SOC2', k: 'CTL', t: 'in' }], emsRight), x: 300, y: 200 });
    dev({ id: 'BMS1', sheet: SH.CTL, tag: 'BMS1', name: '电池管理 1', spec: '许可功率/电压/电流/故障', sym: S.ctrl('BMS1', '储能柜1', [{ n: 'VB', name: 'VB1', k: 'CTL', t: 'in' }, { n: 'BI', name: 'BI1', k: 'CTL', t: 'in' }], [{ n: 'KM', name: 'KM1驱动', k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }, { n: 'CANH', name: 'CANH', k: 'COMM', t: 'bi' }, { n: 'CANL', name: 'CANL', k: 'COMM', t: 'bi' }]), x: 300, y: 500 });
    dev({ id: 'BMS2', sheet: SH.CTL, tag: 'BMS2', name: '电池管理 2', spec: '许可功率/电压/电流/故障', sym: S.ctrl('BMS2', '储能柜2', [{ n: 'VB', name: 'VB2', k: 'CTL', t: 'in' }, { n: 'BI', name: 'BI2', k: 'CTL', t: 'in' }], [{ n: 'KM', name: 'KM2驱动', k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }, { n: 'CANH', name: 'CANH', k: 'COMM', t: 'bi' }, { n: 'CANL', name: 'CANL', k: 'COMM', t: 'bi' }]), x: 300, y: 760 });
    net(pin('BMS1', 'CAN'), pin('EMS', 'SOC1'), 'COMM', { name: 'BMS1-EMS' });
    net(pin('BMS2', 'CAN'), pin('EMS', 'SOC2'), 'COMM', { name: 'BMS2-EMS' });
    net(pin('VB1', '+'), pin('BMS1', 'VB'), 'CTL', { name: 'VB1-BMS1' });
    net(pin('VB2', '+'), pin('BMS2', 'VB'), 'CTL', { name: 'VB2-BMS2' });
    for (let i = 1; i <= G; i++) {
      dev({ id: 'GAC' + i, sheet: SH.CTL, tag: 'GAC' + i, name: 'AC/DC 组控 ' + i, spec: '限压≤1250V(KC闭合)·软启/调压', sym: S.ctrl('组控' + i, 'AC/DC 组' + i, [{ n: 'V', name: '母线V', k: 'CTL', t: 'in' }, { n: 'EN', name: 'SC使能', k: 'SAF', t: 'in' }], [{ n: 'KA', name: 'KA' + i, k: 'CTL', t: 'out' }, { n: 'KB', name: 'KB' + i, k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }]), x: 700, y: 160 + (i - 1) * 220 });
      net(pin('GAC' + i, 'KA'), pin('KA' + i, 'A1'), 'CTL', { name: 'GAC' + i + '-KA' + i });
      net(pin('GAC' + i, 'KB'), pin('KB' + i, 'A1'), 'CTL', { name: 'GAC' + i + '-KB' + i });
      net(pin('GAC' + i, 'CAN'), pin('EMS', 'GA' + i), 'COMM', { name: 'GAC' + i + '-EMS' });
    }
    /* DC/DC 组控 ×2（输出预置/限流/反灌阻断） */
    for (let g = 1; g <= 2; g++) {
      dev({ id: 'GDC' + g, sheet: SH.CTL, tag: 'GDC' + g, name: 'DC/DC 组控 ' + g, spec: '输出预置/限流·反灌阻断', sym: S.ctrl('组控G' + g, 'DC/DC G' + g, [{ n: 'V', name: '组V', k: 'CTL', t: 'in' }, { n: 'EN', name: 'SC使能', k: 'SAF', t: 'in' }], [{ n: 'KG', name: 'KG' + g, k: 'CTL', t: 'out' }, { n: 'CAN', name: 'CAN', k: 'COMM', t: 'bi' }]), x: 1100, y: 160 + (g - 1) * 260 });
      net(pin('GDC' + g, 'CAN'), pin('EMS', 'GD' + g), 'COMM', { name: 'GDC' + g + '-EMS' });
    }
    dev({ id: 'SB1', sheet: SH.CTL, tag: 'SB1', name: '急停按钮', spec: '蘑菇头 自锁 常闭', sym: C.S.estop(), x: 1550, y: 200 });
    dev({ id: 'SR1', sheet: SH.CTL, tag: 'SR1', name: '硬线安全继电器', spec: '急停·IMD/过压/过流·BMS故障 → 封脉冲+断使能', sym: C.makeSwitch({ poles: 2, marker: 'km', coil: true, names: ['SC1', 'SC2'], k: 'SAF', coilK: 'SAF' }), x: 1750, y: 200 });
    net(pin('SB1', '12'), pin('SR1', 'A1'), 'SAF', { name: 'SB1-SR1' });
    dev({ id: 'T1', sheet: SH.CTL, tag: 'T1', name: '控制辅源 24V', spec: 'AC→DC24V', sym: C.makeBox({ w: 120, minH: 80, glyph: 'acdc', title: '辅源', sub: 'DC24V', left: [{ n: 'L', name: 'L', k: 'AC', t: 'in' }, { n: 'N', name: 'N', k: 'AC', t: 'in' }], right: [{ n: 'V+', name: '24V+', k: 'AUX', t: 'out' }, { n: 'V-', name: '24V-', k: 'AUX', t: 'out' }] }), x: 1550, y: 500 });

    /* AC/DC 组 CAN 总线 → EMS */
    const canTaps = [{ id: 'OUT', wires: ['CANH', 'CANL'], side: 'N', label: '→EMS', gap: 60 }];
    for (let i = 1; i <= G; i++) canTaps.push({ id: 'GA' + i, wires: ['CANH', 'CANL'], side: 'S', label: 'GA' + i, gap: 50 });
    dev({ id: 'WBCAN', sheet: SH.AC, tag: 'WBCAN', name: 'AC/DC 组 CAN 总线', spec: 'CANH/CANL 多点', sym: C.makeBus({ bars: [{ name: 'CANH', k: 'COMM' }, { name: 'CANL', k: 'COMM' }], taps: canTaps, dropPitch: 14, barPitch: 16 }), x: 1150, y: 300 });
    for (let i = 1; i <= G; i++) {
      net(pin('GA' + i, 'CANH'), pin('WBCAN', 'GA' + i + '.CANH'), 'COMM', { name: 'GA' + i + '-CANH' });
      net(pin('GA' + i, 'CANL'), pin('WBCAN', 'GA' + i + '.CANL'), 'COMM', { name: 'GA' + i + '-CANL' });
    }
    net(pin('WBCAN', 'OUT.CANH'), pin('EMS', 'CANM'), 'COMM', { name: 'WBCAN-EMS-H' });
    net(pin('WBCAN', 'OUT.CANL'), pin('EMS', 'CANM'), 'COMM', { name: 'WBCAN-EMS-L' });

    /* 线圈回线母排 WRTN（T1 24V-） */
    const coilIds = [];
    for (let i = 1; i <= G; i++) coilIds.push('KA' + i, 'KB' + i);
    coilIds.push('KC1', 'KC2', 'KS1', 'KS2');
    for (let c = 1; c <= 2; c++) coilIds.push('KM' + c + 'P', 'KM' + c + 'N', 'KMp' + c);
    groups.forEach(function (gr) { for (let k = 1; k <= gr.nSub; k++) { coilIds.push(sid(gr.g, k, gr.nSub, 'KG') + 'P', sid(gr.g, k, gr.nSub, 'KG') + 'N'); } });
    for (let n = 1; n <= 2; n++) coilIds.push('KO' + n + 'P', 'KO' + n + 'N', 'KR' + n);
    coilIds.push('SR1');
    const rtnTaps = [{ id: 'IN', wires: ['V-'], side: 'N', label: 'T1 24V-', gap: 60 }];
    coilIds.forEach(function (id) { rtnTaps.push({ id: id, wires: ['V-'], side: 'S', label: id, gap: 34 }); });
    /* 传感器/电池/IMD 辅助回线（GND / 24V-）并入 24V- 母排 */
    const auxRtn = [['BI1', 'GND'], ['BI2', 'GND'], ['GB1', '24V-'], ['GB2', '24V-'], ['IMD1', '24V-'], ['IMD2', '24V-']];
    auxRtn.forEach(function (a) { rtnTaps.push({ id: 'R' + a[0], wires: ['V-'], side: 'S', label: a[0], gap: 34 }); });
    for (let i = 1; i <= G; i++) rtnTaps.push({ id: 'STOP' + i, wires: ['V-'], side: 'S', label: 'GA' + i + 'STOP-', gap: 34 });
    dev({ id: 'WRTN', sheet: SH.CTL, tag: 'WRTN', name: '线圈/辅助回线母排 24V-', spec: '接触器线圈 A2 + 传感器/电池/IMD 回线', sym: C.makeBus({ bars: [{ name: 'V-', k: 'AUX' }], taps: rtnTaps, dropPitch: 12, barPitch: 14 }), x: 700, y: 1150 });
    net(pin('T1', 'V-'), pin('WRTN', 'IN.V-'), 'AUX', { name: 'T1-WRTN' });
    coilIds.forEach(function (id) { net(pin(id, 'A2'), pin('WRTN', id + '.V-'), 'AUX', { name: id + '-线圈回线' }); });
    auxRtn.forEach(function (a) { net(pin(a[0], a[1]), pin('WRTN', 'R' + a[0] + '.V-'), 'AUX', { name: a[0] + '-' + a[1] + '-回线' }); });

    /* 24V+ 辅助电源母排 WPOS（T1 V+）：传感器/电池/IMD 供电 + 加热 + 安全链电源 */
    const posIds = [['BI1', '24V+'], ['BI2', '24V+'], ['GB1', '24V+'], ['GB2', '24V+'], ['IMD1', '24V+'], ['IMD2', '24V+'], ['GB1', 'HEAT'], ['GB2', 'HEAT']];
    const posTaps = [{ id: 'IN', wires: ['V+'], side: 'N', label: 'T1 24V+', gap: 60 }, { id: 'SB', wires: ['V+'], side: 'S', label: '安全链', gap: 50 }, { id: 'SR', wires: ['V+'], side: 'S', label: 'SR1', gap: 50 }];
    posIds.forEach(function (a, i) { posTaps.push({ id: 'P' + i, wires: ['V+'], side: 'S', label: a[0] + '.' + a[1], gap: 40 }); });
    dev({ id: 'WPOS', sheet: SH.CTL, tag: 'WPOS', name: '辅助电源母排 24V+', spec: '传感器/电池/IMD 供电 · 加热 · 安全链', sym: C.makeBus({ bars: [{ name: 'V+', k: 'AUX' }], taps: posTaps, dropPitch: 12, barPitch: 14 }), x: 700, y: 1400 });
    net(pin('T1', 'V+'), pin('WPOS', 'IN.V+'), 'AUX', { name: 'T1-WPOS' });
    posIds.forEach(function (a, i) { net(pin(a[0], a[1]), pin('WPOS', 'P' + i + '.V+'), 'AUX', { name: a[0] + '-' + a[1] + '-供电' }); });

    /* 硬线安全链：24V+ → SB1(急停常闭) → SR1 线圈；SR1 SC1/SC2 触点 → WSC 使能母排 → 各控制器 EN */
    net(pin('WPOS', 'SB.V+'), pin('SB1', '11'), 'SAF', { name: 'WPOS-SB1-安全链电源' });
    net(pin('WPOS', 'SR.V+'), pin('SR1', '1'), 'SAF', { name: 'WPOS-SR1-SC1入' });
    net(pin('WPOS', 'SR.V+'), pin('SR1', '3'), 'SAF', { name: 'WPOS-SR1-SC2入' });
    const enTargets = [];
    for (let i = 1; i <= G; i++) enTargets.push('GAC' + i);
    enTargets.push('GDC1', 'GDC2', 'DCU1', 'DCU2');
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

    /* 电池 CAN → BMS；电池电流信号 BI.OUT → BMS */
    for (let c = 1; c <= 2; c++) {
      net(pin('GB' + c, 'CANH'), pin('BMS' + c, 'CANH'), 'COMM', { name: 'GB' + c + '-CANH-BMS' + c });
      net(pin('GB' + c, 'CANL'), pin('BMS' + c, 'CANL'), 'COMM', { name: 'GB' + c + '-CANL-BMS' + c });
      net(pin('BI' + c, 'OUT'), pin('BMS' + c, 'BI'), 'CTL', { name: 'BI' + c + '-OUT-BMS' + c });
    }
    /* 组控电压采样：AC/DC 组控取母线电压，DC/DC 组控取组汇流排电压 */
    for (let i = 1; i <= G; i++) net(pin('VA', '+'), pin('GAC' + i, 'V'), 'CTL', { name: 'VA-GAC' + i + '-母线V' });
    net(pin('VD1', '+'), pin('GDC1', 'V'), 'CTL', { name: 'VD1-GDC1-组V' });
    net(pin('VD2', '+'), pin('GDC2', 'V'), 'CTL', { name: 'VD2-GDC2-组V' });
    /* 剩余线圈 A1 驱动 */
    net(pin('EMS', 'DCU1'), pin('KC1', 'A1'), 'CTL', { name: 'EMS-KC1' });
    net(pin('EMS', 'DCU2'), pin('KC2', 'A1'), 'CTL', { name: 'EMS-KC2' });
    net(pin('EMS', 'DCU1'), pin('KS1', 'A1'), 'CTL', { name: 'EMS-KS1' });
    net(pin('EMS', 'DCU2'), pin('KS2', 'A1'), 'CTL', { name: 'EMS-KS2' });
    for (let c = 1; c <= 2; c++) {
      net(pin('BMS' + c, 'KM'), pin('KM' + c + 'P', 'A1'), 'CTL', { name: 'BMS' + c + '-KM' + c + '+' });
      net(pin('BMS' + c, 'KM'), pin('KM' + c + 'N', 'A1'), 'CTL', { name: 'BMS' + c + '-KM' + c + '-' });
      net(pin('BMS' + c, 'KM'), pin('KMp' + c, 'A1'), 'CTL', { name: 'BMS' + c + '-KMp' + c });
    }
    groups.forEach(function (gr) {
      for (let k = 1; k <= gr.nSub; k++) {
        const kgp = sid(gr.g, k, gr.nSub, 'KG') + 'P', kgn = sid(gr.g, k, gr.nSub, 'KG') + 'N';
        net(pin('GDC' + gr.g, 'KG'), pin(kgp, 'A1'), 'CTL', { name: 'GDC' + gr.g + '-' + kgp });
        net(pin('GDC' + gr.g, 'KG'), pin(kgn, 'A1'), 'CTL', { name: 'GDC' + gr.g + '-' + kgn });
      }
    });

    const sheets = [
      { no: SH.AC, id: 'AC', title: '交流进线 · AC/DC 组 · 母线A/B 投切' },
      { no: SH.ESS, id: 'ESS', title: '储能母线S1/S2 · 储能柜 · 预充' },
      { no: SH.DCDC, id: 'DCDC', title: 'DC/DC 分组 · 子组投切 · KG 分配' },
      { no: SH.GUN, id: 'GUN', title: '枪节点 · KO/KR · IMD · MCS 枪' },
      { no: SH.CTL, id: 'CTL', title: '控制架构 · 硬线安全链 · 互锁' }
    ];

    const design = {
      params: Object.assign({ family: 'grouping', name: p.name, std: 'GB' }, p),
      sheets: sheets, devices: D, nets: N, wires: [], status: 'CONCEPT_DRAFT—PROFESSIONAL_REVIEW_REQUIRED', _ni: null
    };
    reflow(design);
    splitCrossSheet(design);
    return design;
  }

  function reflow(design) {
    const spacing = { 1: { x: 2.4, y: 2.1 }, 2: { x: 1.5, y: 1.5 }, 3: { x: 1.7, y: 1.7 }, 4: { x: 1.8, y: 1.8 }, 5: { x: 1.5, y: 1.5 } };
    design.devices.forEach(function (d) {
      const s = spacing[d.sheet];
      if (!s || d.x == null || d.y == null) return;
      d.x = Math.round(d.x * s.x / 20) * 20;
      d.y = Math.round(d.y * s.y / 20) * 20;
    });
  }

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

  return { VERSION: VERSION, defaults: defaults, normalize: normalize, S: S, P: P, build: build, snapDivisor: snapDivisor };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_GROUPING;
