/* ============================================================
 * EVSE_DELIVERABLES —— 阶段4：配套交付物生成（纯函数，无 DOM）
 * ------------------------------------------------------------
 * 从同一份 generate() 模型派生：
 *   接线表（线号→起止端子→网络/线型/长度）
 *   电缆清册（电缆编号→起止→芯数/截面/长度）
 *   端子排图（逐器件引脚→网络→对端）
 *   I/O 清单（控制/通信/安全信号）
 *   BOM（复用 EVSE_BOM）
 *   签署/状态模型（草稿/校核/批准 + 三态判定）
 * 三者同源，便于“原理图 ↔ 端子排 ↔ 接线表”逐线一致性校验。
 * ============================================================ */
window.EVSE_DELIVERABLES = (function () {
  'use strict';

  const MM_PER_UNIT = 0.25;

  function byId(design) { const m = {}; (design.devices || []).forEach(function (d) { m[d.id] = d; }); return m; }
  function pinOf(dv, n) { return ((dv && dv.sym && dv.sym.pins) || []).filter(function (p) { return String(p.n) === String(n); })[0] || null; }
  function fmtPin(dv, pn) {
    const p = pinOf(dv, pn);
    return (dv ? (dv.tag || dv.id) : '?') + ':' + (p ? (p.name || p.n) : pn) + (p && String(p.n) !== String(p.name) ? '(' + p.n + ')' : '');
  }
  function wireLenMM(w) {
    let L = 0;
    const pts = (w && w.pts) || [];
    for (let i = 0; i < pts.length - 1; i++) L += Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]);
    return Math.round(L * MM_PER_UNIT);
  }
  function wireOfNet(design) {
    const m = {};
    (design.wires || []).forEach(function (w) { m[w.net] = w; });
    return m;
  }
  /* 线型/截面建议（按网络类别；截面最终需由载流量计算确认） */
  const CLS_INFO = {
    AC: { color: '相线：黄/绿/红，N：淡蓝', sec: '按载流量', type: 'BVR' },
    DC: { color: '正：红，负：蓝', sec: '按载流量', type: 'BVR/铜排' },
    ESS: { color: '正：红，负：蓝（储能）', sec: '按载流量', type: '铜排/软连接' },
    AUX: { color: '24V+：棕，0V：蓝', sec: '1.5', type: 'BVR' },
    CTL: { color: '控制：黑', sec: '1.0', type: 'BVR' },
    COMM: { color: 'CAN/485：双绞屏蔽', sec: '0.5', type: '屏蔽双绞' },
    SAF: { color: '安全链：黄', sec: '1.0', type: 'BVR' },
    PE: { color: '黄绿双色', sec: '按相线', type: 'BVR' }
  };

  /* 接线表：每条网络一行 */
  function connectionTable(design) {
    const M = byId(design), W = wireOfNet(design);
    return (design.nets || []).map(function (n) {
      const A = M[n.a.d], B = M[n.b.d];
      const w = W[n.id];
      const info = CLS_INFO[n.cls] || CLS_INFO.CTL;
      return {
        wire: String(n.id).replace(/^N0*/, ''),
        net: n.name || n.id,
        cls: n.cls || '',
        from: fmtPin(A, n.a.p),
        to: fmtPin(B, n.b.p),
        lengthMM: w ? wireLenMM(w) : 0,
        routed: !!w,
        representation: n.byLabel ? '网络标号' : '导线',
        color: info.color,
        crossSection: info.sec,
        cableType: info.type
      };
    });
  }

  /* 电缆清册：按网络生成电缆条目（多芯按网络聚合的简化模型） */
  function cableSchedule(design) {
    const M = byId(design), W = wireOfNet(design);
    return (design.nets || []).map(function (n) {
      const A = M[n.a.d], B = M[n.b.d];
      const w = W[n.id];
      const info = CLS_INFO[n.cls] || CLS_INFO.CTL;
      const len = w ? wireLenMM(w) : 0;
      return {
        cable: 'W' + String(n.id).replace(/^N0*/, ''),
        from: (A ? (A.tag || A.id) : '?'),
        to: (B ? (B.tag || B.id) : '?'),
        cores: 1,
        crossSection: info.sec,
        lengthMM: len,
        type: info.cableType,
        cls: n.cls || ''
      };
    });
  }

  /* 端子排图：逐器件逐引脚 */
  function terminalDiagram(design) {
    const M = byId(design);
    const netsAt = {};
    (design.nets || []).forEach(function (n) {
      [n.a, n.b].forEach(function (ep) { (netsAt[ep.d + '/' + String(ep.p)] = netsAt[ep.d + '/' + String(ep.p)] || []).push(n); });
    });
    const rows = [];
    (design.devices || []).forEach(function (d) {
      if (d.xref || d.pwr || !d.sym) return;
      (d.sym.pins || []).forEach(function (p) {
        const list = netsAt[d.id + '/' + String(p.n)] || [];
        const peers = list.map(function (n) {
          const other = (n.a.d === d.id && String(n.a.p) === String(p.n)) ? n.b : n.a;
          const od = M[other.d];
          return (od ? (od.tag || od.id) : other.d) + ':' + other.p;
        });
        rows.push({ device: d.tag || d.id, pinNo: p.n, pinName: p.name, kind: p.k, net: list.map(function (n) { return n.id; }).join(','), peer: peers.join(','), count: list.length });
      });
    });
    return rows;
  }

  /* I/O 清单：控制/通信/安全信号（CTL/COMM/SAF/AUX） */
  function ioList(design) {
    const M = byId(design);
    return (design.nets || []).filter(function (n) { return /^(CTL|COMM|SAF|AUX)$/.test(n.cls || ''); }).map(function (n) {
      const A = M[n.a.d], B = M[n.b.d];
      const ak = pinOf(A, n.a.p), bk = pinOf(B, n.b.p);
      return {
        tag: 'IO' + String(n.id).replace(/^N0*/, ''),
        cls: n.cls, signal: n.name || n.id,
        from: fmtPin(A, n.a.p), to: fmtPin(B, n.b.p),
        fromType: ak ? (ak.ercType || ak.t) : '', toType: bk ? (bk.ercType || bk.t) : ''
      };
    });
  }

  function toCSV(rows) {
    if (!rows || !rows.length) return '';
    const cols = Object.keys(rows[0]);
    const esc = function (v) { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return cols.join(',') + '\n' + rows.map(function (r) { return cols.map(function (c) { return esc(r[c]); }).join(','); }).join('\n');
  }

  /* 签署/状态模型：三态判定 + 人工签署位（不代替真实签署） */
  function signOff(design) {
    const tb = (design.params && design.params.tb) || {};
    const v = (design.audit && design.audit.verdict) || {};
    return {
      dwgNo: tb.dwgNo || '', ver: tb.ver || 'P01',
      status: tb.status || design.status || 'CONCEPT_DRAFT',
      author: tb.author || 'AUTO_GENERATED',
      checker: tb.checker || 'UNASSIGNED', approver: tb.approver || 'UNASSIGNED',
      geometry: v.geometry || '?', netlist: v.netlist || '?', deliverable: v.deliverable || '?',
      reasons: v.reasons || [],
      symbolStd: design.symbolStd ? design.symbolStd.ratio : null,
      traceability: design.traceability ? { covered: design.traceability.covered, total: design.traceability.total, missing: design.traceability.missing } : null,
      calc: design.calcSummary ? { checked: design.calcSummary.checked, passed: design.calcSummary.passed, failed: design.calcSummary.failed } : null,
      signatureRequired: true,
      note: '自动生成图不能替代注册电气工程师校核、保护配合验证、故障注入与 FAT。'
    };
  }

  /* 一致性校验：原理图网络 ↔ 接线表 ↔ 端子排 逐线核对 */
  function consistency(design) {
    const nets = design.nets || [];
    const ct = connectionTable(design);
    const td = terminalDiagram(design);
    const tdNets = {};
    td.forEach(function (r) { String(r.net || '').split(',').filter(Boolean).forEach(function (id) { tdNets[id] = (tdNets[id] || 0) + 1; }); });
    const missingInTable = nets.filter(function (n) { return !ct.some(function (r) { return r.net === (n.name || n.id); }); });
    const missingInTerminals = nets.filter(function (n) { return !tdNets[n.id]; });
    return {
      netCount: nets.length, tableCount: ct.length, terminalRows: td.length,
      missingInTable: missingInTable.map(function (n) { return n.id; }),
      missingInTerminals: missingInTerminals.map(function (n) { return n.id; }),
      ok: missingInTable.length === 0 && missingInTerminals.length === 0
    };
  }

  return { VERSION: '1.0.0', connectionTable: connectionTable, cableSchedule: cableSchedule, terminalDiagram: terminalDiagram, ioList: ioList, toCSV: toCSV, signOff: signOff, consistency: consistency, wireLenMM: wireLenMM, CLS_INFO: CLS_INFO };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_DELIVERABLES;