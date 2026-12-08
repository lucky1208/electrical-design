/* ============================================================
 * EVSE_DEVICELIB —— 阶段3：受控器件库 + 额定值/来源绑定 + 设计电流计算结果
 * ------------------------------------------------------------
 * 说明（诚实边界）：
 *   · 本模块把器件绑定到“设计假设级”额定参数（status:'assumption'），
 *     给出电压/电流/用途，消除 B07 的 unknown；不等于厂家已核验数据。
 *   · 设计电流按族参数估算（AC 三相/直流母线/电池倍率/枪电流），
 *     并把“额定 vs 设计电流”的裕度结果写入 design.calcSummary 供 F06 展示。
 *   · 真实工程须用厂家数据手册/型号替换 assumption，并由专业工程师签署。
 * ============================================================ */
window.EVSE_DEVICELIB = (function () {
  'use strict';

  const ACV = 380, PF = 0.97, ETA = 0.99;
  const SQ3 = 1.7320508;

  function familyOf(p) { return (p && p.family) || 'evse'; }

  /* 设计节点电流（A）——各族按参数估算 */
  function nodeCurrents(p) {
    const fam = familyOf(p), out = { note: '按族参数估算，须以厂家数据与实测复核' };
    if (fam === 'mwess') {
      const grpKw = (p.acdcKw || 80) * 2;
      out.acPerGroup = grpKw * 1000 / (SQ3 * ACV * PF * ETA);
      out.dcGroup = grpKw * 1000 / (p.busV || 1500);
      out.battery = (p.essKwh || 151.5) * 1000 / (p.busV || 1500) * 0.5; /* 近似：容量/电压的一半 */
      out.gun = p.gunRated || p.gunA || 800;
      out.cluster = ((p.dcdcKw || 80) * 2) * 1000 / (p.busV || 1500);
    } else if (fam === 'starring' || fam === 'grouping') {
      const grpKw = (p.acdcKw || 80) * (p.acdcPerGroup || 2);
      out.acPerGroup = grpKw * 1000 / (SQ3 * ACV * PF * ETA);
      out.dcGroup = grpKw * 1000 / (p.busV || 1500);
      const cr = fam === 'starring' ? 5.5 : 7.7;
      out.battery = (p.essAh || 113) * cr;
      out.gun = p.gunA || 1000;
      out.cluster = ((p.dcdcKw || 60) * (fam === 'starring' ? 3 : 8)) * 1000 / (p.gunV || 1250);
    } else {
      out.acPerGroup = (p.kw || 240) * 1000 / (SQ3 * ACV * PF * ETA);
      out.dcGroup = (p.kw || 240) * 1000 / (p.gunA || 250) / (p.guns || 2) * (p.guns || 2);
      out.gun = p.gunA || 250;
      out.battery = (p.essKwh || 0) * 1000 / (p.busV || 750) * 0.5;
    }
    return out;
  }

  /* 器件类别（按位号前缀/名称） */
  function clsOf(d) {
    const id = String(d.id || ''), nm = String(d.name || '');
    if (/^GA|AC\/DC|ACDC/i.test(id + nm)) return 'acdcGroup';
    if (/^GB|电池|储能柜|battery/i.test(id + nm)) return 'battery';
    if (/^FA|^FU|^FO|^FG|^FB|熔断/i.test(id + nm)) return 'fuse';
    if (/^QF|^QS|断路器|隔离开关|breaker/i.test(id + nm)) return 'breaker';
    if (/^KA|^KB|^KC|^KS|^KM|^KG|^KO|^KR|^KMp|接触器|contactor/i.test(id + nm)) return 'contactor';
    if (/^XS|充电枪|MCS|gun/i.test(id + nm)) return 'gun';
    if (/^BI|^VB|^VA|^VS|^VN|^VG|^VD|电压|电流|传感器/i.test(id + nm)) return 'sensor';
    if (/^EMS|^DCU|^BMS|^GAC|^GDC|^CLC|^CCU|^PMU|控制器/i.test(id + nm)) return 'controller';
    if (/^WB|^WA|^WC|^WI|^WN|母排|bus/i.test(id + nm)) return 'bus';
    if (/^PE|接地/i.test(id + nm)) return 'pe';
    if (/DC\/DC|双向|模块/i.test(nm)) return 'dcdc';
    return 'other';
  }

  function numFromSpec(spec, unit) {
    const re = unit === 'A' ? /(\d+(?:\.\d+)?)\s*A(?!h|H)/ : new RegExp('(\\d+(?:\\.\\d+)?)\\s*' + unit, 'i');
    const m = String(spec || '').match(re);
    return m ? Number(m[1]) : null;
  }

  /* 器件 → 设计节点电流；返回 null 表示该器件不由载流量校核（如电池、预充） */
  function designCurrentOf(cls, id, nc) {
    switch (cls) {
      case 'acdcGroup': return nc.acPerGroup;
      case 'battery': return null;        /* 电池电流由 BMS 许可决定，不在器件载流校核内 */
      case 'gun': return nc.gun;
      case 'fuse': return /^FO|枪/.test(id) ? nc.gun : nc.dcGroup;
      case 'breaker': return nc.acPerGroup;
      case 'contactor':
        if (/^KMp/.test(id)) return null;   /* 预充支路电流由预充电阻决定，需 R/C 计算 */
        if (/^KO/.test(id)) return nc.gun;
        if (/^KM/.test(id)) return nc.battery; /* 储能主接触器：按电池放电电流（族倍率估算） */
        if (/^KG/.test(id)) return nc.cluster;
        return nc.dcGroup;
      default: return null;
    }
  }

  /* 绑定 assumption 级额定值 */
  function bind(design) {
    const p = (design && design.params) || {};
    const nc = nodeCurrents(p);
    (design.devices || []).forEach(function (d) {
      if (d.xref || d.pwr || !d.sym) return;
      if (d.electrical && d.electrical.status && d.electrical.status !== 'unknown') return; /* 已有绑定不覆盖 */
      const cls = clsOf(d);
      const ratings = {};
      const v = numFromSpec(d.spec, 'V'); if (v) ratings.voltage = { value: v, unit: 'V' };
      const a = numFromSpec(d.spec, 'A'); if (a) ratings.current = { value: a, unit: 'A' };
      if (!Object.keys(ratings).length) {
        /* 无 spec 数值时按类别给保守假设，避免 unknown 堆积（标记为假设） */
        if (cls === 'sensor') ratings.voltage = { value: 1000, unit: 'V' };
        else if (cls === 'controller') ratings.voltage = { value: 24, unit: 'V' };
        else if (cls === 'bus') ratings.voltage = { value: 1500, unit: 'V' };
      }
      if (!Object.keys(ratings).length) return; /* 仍无额定值则保持 unknown，如实 */
      const I = designCurrentOf(cls, d.id, nc);
      d.electrical = {
        schema: 'evse-device-electrical/v1', status: 'assumption',
        manufacturer: '', model: '', ratings: ratings,
        sourceId: null, sourceRevision: '',
        note: '设计假设级额定（来自图纸 spec / 族参数）；须以厂家数据手册核验',
        calc: I == null ? null : { designCurrent: Math.round(I * 10) / 10, basis: '族参数估算' }
      };
      d.calc = d.electrical.calc;
    });
    design.nodeCurrents = nc;
    return design;
  }

  /* 保护/载流裕度检查（fuse ≥1.25×I，contactor/breaker ≥1.0×I） */
  function calc(design) {
    const nc = design.nodeCurrents || nodeCurrents(design.params || {});
    const rows = [];
    (design.devices || []).forEach(function (d) {
      if (d.xref || d.pwr || !d.sym) return;
      const e = d.electrical;
      if (!e || !e.ratings || !e.ratings.current) return;
      const cls = clsOf(d);
      if (!e.calc || e.calc.designCurrent == null) return;
      const I = e.calc.designCurrent, rated = Number(e.ratings.current.value);
      const k = cls === 'fuse' ? 1.25 : 1.0; /* 熔断器需 1.25 倍裕度；接触器/断路器 ≥ 设计电流 */
      const margin = rated / (I || 1);
      const ok = margin >= k;
      rows.push({ id: d.id, tag: d.tag || d.id, cls: cls, designCurrent: I, rated: rated, required: Math.round(I * k * 10) / 10, margin: Math.round(margin * 100) / 100, ok: ok });
    });
    const failed = rows.filter(function (r) { return !r.ok; });
    design.calcSummary = {
      basis: nc, checked: rows.length, passed: rows.length - failed.length, failed: failed.length,
      rows: rows, failedRows: failed, note: '设计电流为族参数估算；熔断器按 1.25 倍、接触器/断路器按 1.0 倍校核，须以厂家数据与实测复核'
    };
    return design.calcSummary;
  }

  function apply(design) { bind(design); calc(design); return design; }

  return { VERSION: '1.0.0', apply: apply, bind: bind, calc: calc, nodeCurrents: nodeCurrents, clsOf: clsOf };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_DEVICELIB;