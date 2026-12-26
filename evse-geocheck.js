/* ============================================================
 * EVSE_GEOMCHECK —— 独立几何验证器（阶段 0 / R3）
 * ------------------------------------------------------------
 * 设计原则：只依赖 { devices, nets, wires, map } 与引脚绝对坐标，
 * 不调用布线器的任何内部函数/判断，用来交叉复核内置 audit 的结论。
 *
 * 检查项：
 *   1) 端子压线：他网走线段内部穿过某引脚电点（非本电气组）——工程图禁止。
 *   2) 端点落点：每条走线首末点须精确落在本网络引脚上。
 *   3) 正交性：所有线段水平或竖直。
 *   4) 穿器件本体：走线穿过非端点器件的外框（宽度/高度>0 的实体符号）。
 *   5) 未布线网络：net 无对应 wire。
 *   6) 图幅：frame 尺寸换算毫米后与 ISO A 系列对照。
 *
 * 电气组 = 并查集：共用引脚的多个网络、同一跨页网络的两半合并为同一组。
 * 同组走线穿过本组引脚是 T 接/连接，允许；异组压线才是错误。
 * ============================================================ */
window.EVSE_GEOMCHECK = (function () {
  'use strict';

  const GEO = () => window.EVSE_GEO;
  const TOL = 0.75;          /* 端点落在引脚上的容差（画布单位） */
  const MM_PER_UNIT = 0.25;  /* 与 DXF 导出一致 */

  function buildGroups(design) {
    const par = {};
    const find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const add = function (x) { if (!(x in par)) par[x] = x; };
    const union = function (a, b) { add(a); add(b); const ra = find(a), rb = find(b); if (ra !== rb) par[ra] = rb; };
    const byPin = {};
    design.nets.forEach(function (n) {
      add(n.id);
      [n.a, n.b].forEach(function (ep) {
        const k = ep.d + '/' + ep.p;
        (byPin[k] = byPin[k] || []).push(n.id);
      });
    });
    /* 共用引脚的网络并组 */
    Object.keys(byPin).forEach(function (k) {
      const ids = byPin[k];
      for (let i = 1; i < ids.length; i++) union(ids[0], ids[i]);
    });
    /* 跨页网络两半并组（同一 xpair 名称） */
    const byX = {};
    design.nets.forEach(function (n) { if (n.xpair) (byX[n.xpair] = byX[n.xpair] || []).push(n.id); });
    Object.keys(byX).forEach(function (k) {
      const ids = byX[k];
      for (let i = 1; i < ids.length; i++) union(ids[0], ids[i]);
    });
    return { find: find, add: add, byPin: byPin };
  }

  function pinList(design) {
    const map = design.map || {};
    const list = [];
    design.devices.forEach(function (dv) {
      if (dv.x == null) return;
      (dv.sym.pins || []).forEach(function (p) {
        const a = GEO().pinAbs(map, { d: dv.id, p: p.n });
        if (a) list.push({ x: a.x, y: a.y, dev: dv.id, pin: String(p.n), sheet: dv.sheet });
      });
    });
    return list;
  }

  function bodies(design) {
    const list = [];
    design.devices.forEach(function (dv) {
      if (dv.x == null || dv.xref) return;
      if (dv.sym && dv.sym.isBus) return; /* 母排是线状图形，可带跨越通过，不作为实体框 */
      const w = Number(dv.sym.w) || 0, h = Number(dv.sym.h) || 0;
      if (w <= 0 || h <= 0) return; /* 细长符号（熔断器/电阻）未覆盖，与报告口径一致 */
      /* 电源旗标是 10px 高的小字形：外框净空取 3px（压字即错）；其它器件仍取 8px（V7-PIN4 口径） */
      const pad = dv.pwr ? 3 : 8;
      list.push({ id: dv.id, sheet: dv.sheet, x: dv.x - pad, y: dv.y - pad, w: w + pad * 2, h: h + pad * 2 });
    });
    return list;
  }

  function iso(wmm, hmm) {
    /* FIX-2026-12: 返回能 1:1 容纳 wmm×hmm（单位：毫米）的最小 ISO A 图幅名。
       旧版把毫米值再除以 MM_PER_UNIT 比较（单位混淆），2378×1682 mm（2A0）被误判成 "A1"，pagesOverA0 恒为 0。 */
    const A = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]];
    const lo = Math.min(wmm, hmm), hi = Math.max(wmm, hmm);
    for (let i = 0; i < A.length; i++) {
      if (hi <= A[i][1] && lo <= A[i][2]) return A[i][0];
    }
    return '>A0';
  }

  function check(design) {
    const G = buildGroups(design);
    const P = pinList(design);
    const B = bodies(design);
    const map = design.map || {};
    const pinsByKey = {};
    P.forEach(function (p) { pinsByKey[p.dev + '/' + p.pin] = p; });
    /* 每个引脚归属的网络 id（用于取电气组） */
    const netsAtPin = {};
    design.nets.forEach(function (n) { [n.a, n.b].forEach(function (ep) { (netsAtPin[ep.d + '/' + ep.p] = netsAtPin[ep.d + '/' + ep.p] || []).push(n.id); }); });
    const grpOfNet = function (id) { return G.find(id); };
    const grpOfPin = function (dev, pin) {
      const ids = netsAtPin[dev + '/' + pin];
      return ids && ids.length ? G.find(ids[0]) : null;
    };

    const out = { pinCrossings: [], endpointOff: [], nonOrtho: 0, bodyCrossings: [], unrouted: [], pages: [], wireCount: 0, netCount: design.nets.length };
    const netById = {};
    design.nets.forEach(function (n) { netById[n.id] = n; });

    (design.wires || []).forEach(function (w) {
      out.wireCount++;
      const n = netById[w.net];
      const segs = GEO().segsOf(w.pts);
      const wGrp = n ? grpOfNet(n.id) : null;
      /* 端点落点校验（首末点须落在本网络引脚上） */
      if (n && w.pts.length) {
        const ends = [w.pts[0], w.pts[w.pts.length - 1]]; /* pts 为 [x,y] 数组 */
        const wants = [n.a, n.b].map(function (ep) { return pinsByKey[ep.d + '/' + String(ep.p)]; }).filter(Boolean);
        ends.forEach(function (e) {
          const ex = e[0], ey = e[1];
          const ok = wants.some(function (q) { return Math.abs(q.x - ex) <= TOL && Math.abs(q.y - ey) <= TOL; })
            || wants.length === 0;
          if (!ok) out.endpointOff.push({ wire: w.id, net: w.net, x: ex, y: ey });
        });
      }
      segs.forEach(function (s) {
        const dx = Math.abs(s.x2 - s.x1), dy = Math.abs(s.y2 - s.y1);
        if (dx > 0.01 && dy > 0.01) { out.nonOrtho++; return; }
        const lo = Math.min, hi = Math.max;
        const v = dx <= 0.01; /* 竖直段 */
        /* 1) 端子压线：段内部穿过异组引脚 */
        P.forEach(function (q) {
          if (q.sheet !== w.sheet) return;
          const inside = v
            ? (Math.abs(s.x1 - q.x) <= 0.6 && q.y > lo(s.y1, s.y2) + 0.01 && q.y < hi(s.y1, s.y2) - 0.01)
            : (Math.abs(s.y1 - q.y) <= 0.6 && q.x > lo(s.x1, s.x2) + 0.01 && q.x < hi(s.x1, s.x2) - 0.01);
          if (!inside) return;
          const qGrp = grpOfPin(q.dev, q.pin);
          if (wGrp != null && qGrp != null && wGrp === qGrp) return; /* 同电气组＝连接，允许 */
          out.pinCrossings.push({ wire: w.id, net: w.net, sheet: w.sheet, x: Math.round(q.x), y: Math.round(q.y), pin: q.dev + ':' + q.pin });
        });
        /* 2) 穿器件本体 */
        B.forEach(function (b) {
          if (b.sheet !== w.sheet) return;
          if (n && (b.id === n.a.d || b.id === n.b.d)) return; /* 端点器件豁免 */
          const overl = v
            ? (s.x1 > b.x + 0.01 && s.x1 < b.x + b.w - 0.01 && hi(s.y1, s.y2) > b.y + 0.01 && lo(s.y1, s.y2) < b.y + b.h - 0.01)
            : (s.y1 > b.y + 0.01 && s.y1 < b.y + b.h - 0.01 && hi(s.x1, s.x2) > b.x + 0.01 && lo(s.x1, s.x2) < b.x + b.w - 0.01);
          if (overl) out.bodyCrossings.push({ wire: w.id, dev: b.id, sheet: w.sheet });
        });
      });
    });

    /* 3) 未布线网络 */
    const routed = {};
    (design.wires || []).forEach(function (w) { routed[w.net] = 1; });
    design.nets.forEach(function (n) { if (!routed[n.id] && !n.byLabel) out.unrouted.push({ id: n.id, name: n.name }); });

    /* 4) 图幅 */
    (design.sheets || []).forEach(function (s) {
      const FR = s.frame || {};
      const wmm = Math.round((Number(FR.w) || 0) * MM_PER_UNIT), hmm = Math.round((Number(FR.h) || 0) * MM_PER_UNIT);
      const maxSide = Math.max(wmm, hmm);
      out.pages.push({ no: s.no, id: s.id, wmm: wmm, hmm: hmm, minISO: iso(wmm, hmm), a3scale: maxSide > 420 ? Math.round(420 / maxSide * 1000) / 1000 : 1, tagMM_at_A3: Math.round(11 * MM_PER_UNIT * (maxSide > 420 ? 420 / maxSide : 1) * 100) / 100 });
    });

    out.summary = {
      pinCrossings: out.pinCrossings.length,
      distinctPinCrossings: (function () { const s = {}; out.pinCrossings.forEach(function (p) { s[p.sheet + '@' + p.x + ',' + p.y] = 1; }); return Object.keys(s).length; })(),
      endpointOff: out.endpointOff.length,
      nonOrtho: out.nonOrtho,
      bodyCrossings: out.bodyCrossings.length,
      unrouted: out.unrouted.length,
      pagesOverA0: out.pages.filter(function (p) { return p.minISO === '>A0'; }).length,
      pass: out.pinCrossings.length === 0 && out.endpointOff.length === 0 && out.nonOrtho === 0 && out.bodyCrossings.length === 0 && out.unrouted.length === 0
    };
    return out;
  }

  return { VERSION: '1.0.0', check: check, TOL: TOL, MM_PER_UNIT: MM_PER_UNIT };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_GEOMCHECK;