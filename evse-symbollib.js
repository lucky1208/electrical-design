/* ============================================================
 * EVSE_SYMBOLLIB —— 阶段5：符号标准编号元数据 + 追溯辅助
 * ------------------------------------------------------------
 * 为生成/库内器件按“符号特征 + 器件类别”绑定 IEC 60617 / GB/T 4728 类别编号
 * （★ 类别级编号，具体子符号需专业逐符核对，状态见 note）。
 * 供审计 E06 统计覆盖率；不声称逐符号已合规。
 * ============================================================ */
window.EVSE_SYMBOLLIB = (function () {
  'use strict';

  const CAT = {
    switch: { iec: 'IEC 60617-7 (开关/接触器)', gb: 'GB/T 4728.7', desc: '开关、接触器主触点' },
    coil: { iec: 'IEC 60617-7 (继电器线圈)', gb: 'GB/T 4728.7', desc: '接触器/继电器线圈' },
    fuse: { iec: 'IEC 60617-7 (熔断器)', gb: 'GB/T 4728.7', desc: '熔断器' },
    breaker: { iec: 'IEC 60617-7 (断路器)', gb: 'GB/T 4728.7', desc: '断路器/隔离开关' },
    resistor: { iec: 'IEC 60617-4 (电阻)', gb: 'GB/T 4728.4', desc: '电阻/预充/泄放' },
    cap: { iec: 'IEC 60617-4 (电容)', gb: 'GB/T 4728.4', desc: '电容' },
    diode: { iec: 'IEC 60617-5 (半导体)', gb: 'GB/T 4728.5', desc: '二极管' },
    battery: { iec: 'IEC 60617-2 (电池)', gb: 'GB/T 4728.2', desc: '蓄电池/电池簇' },
    converter: { iec: 'IEC 60617-5 (变流器)', gb: 'GB/T 4728.5', desc: 'AC/DC、DC/DC 变流器' },
    measuring: { iec: 'IEC 60617-2 (测量仪表)', gb: 'GB/T 4728.2', desc: '电压/电流/绝缘监测' },
    bus: { iec: 'IEC 60617-3 (导线/母排)', gb: 'GB/T 4728.3', desc: '母排/总线' },
    ground: { iec: 'IEC 60617-2 (接地)', gb: 'GB/T 4728.2', desc: '保护接地' },
    xref: { iec: 'IEC 61082 (跨页参照)', gb: 'GB/T 6988', desc: '跨页连接符' },
    terminal: { iec: 'IEC 60617-3 (端子)', gb: 'GB/T 4728.3', desc: '端子排/连接器' }
  };

  function clsOf(d) {
    const id = String(d.id || ''), nm = String(d.name || ''), s = d.sym || {};
    if (s.isXref || d.xref) return 'xref';
    if (s.isBus) return 'bus';
    if (s.hasCoil) return 'coil';
    if (s.isSwitch) return /QF|QS|断路|隔离/.test(id + nm) ? 'breaker' : 'switch';
    if (/^FU|^FA|^FO|^FG|^FB|熔断/.test(id + nm)) return 'fuse';
    if (/^QF|^QS|断路|隔离/.test(id + nm)) return 'breaker';
    if (/^R\b|^R\d|电阻|预充电阻|泄放/.test(id + nm) || s.isRes) return 'resistor';
    if (/^C\d|电容/.test(id + nm) || s.isCap) return 'cap';
    if (/二极管|diode/i.test(nm) || s.isDiode) return 'diode';
    if (/^GB|^B\d|电池|battery/i.test(id + nm) || s.isBattery) return 'battery';
    if (/AC\/DC|DC\/DC|变流|模块|converter/i.test(nm) || s.glyph === 'acdc' || s.glyph === 'dcdc') return 'converter';
    if (/^V|^BI|^A\d|电压|电流|绝缘|IMD|传感器|measur/i.test(id + nm) || s.isMeter) return 'measuring';
    if (/^PE|接地|earth/i.test(id + nm) || s.isEarth) return 'ground';
    if (/^X|端子|连接器|枪/i.test(id + nm) || s.isTerm) return 'terminal';
    return 'other';
  }

  function stdOf(d) { return CAT[clsOf(d)] || null; }

  function apply(design) {
    let covered = 0, total = 0;
    (design.devices || []).forEach(function (d) {
      if (d.pwr) return;
      if (!d.sym) return;
      total++;
      const c = clsOf(d);
      const meta = CAT[c];
      if (meta) { d.sym.std = { cls: c, iec: meta.iec, gb: meta.gb, desc: meta.desc }; covered++; }
      else { d.sym.std = null; }
    });
    design.symbolStd = { covered: covered, total: total, ratio: total ? Math.round(covered / total * 1000) / 10 : 0, note: '类别级编号；具体子符号需专业逐符核对（IEC 60617 / GB-T 4728 现行版）' };
    return design.symbolStd;
  }

  return { VERSION: '1.0.0', CAT: CAT, clsOf: clsOf, stdOf: stdOf, apply: apply };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_SYMBOLLIB;