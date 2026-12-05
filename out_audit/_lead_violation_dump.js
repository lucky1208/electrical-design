/* lead 审计分析：生成两场景，导出违规线级几何明细（只读分析，不改引擎） */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js'].forEach(f => require(path.join(ROOT, f)));
const G = global.EVSE_GEO;

function segsOf(pts) { return G.segsOf(pts); }
function netOf(d, id) { return d.nets.find(n => n.id === id); }
function epStr(d, ep) { const dv = d.map[ep.d]; return ep.d + ':' + ep.p + (dv ? '(' + (dv.tag || '') + ')' : ''); }
function wireBrief(d, w) {
  const n = netOf(d, w.net);
  return { id: w.id, net: w.net, name: n && n.name, cls: w.cls, sheet: w.sheet, via: w.via || null, manual: !!w.manual, pts: w.pts, a: n ? epStr(d, n.a) : null, b: n ? epStr(d, n.b) : null };
}

/* 复刻 crossingPairs + auditCrossings 的判定，输出完整 missingHops 明细 */
function crossingDetails(d) {
  const tol = 0.5, cell = 16;
  const bin = v => Math.floor(v / cell);
  const horizontal = {}, vertical = [], seen = {};
  d.wires.forEach(w => segsOf(w.pts).forEach((s, i) => {
    const ref = { w, s, i };
    if (s.v) vertical.push(ref);
    else if (Math.abs(s.y1 - s.y2) <= tol) (horizontal[w.sheet + '|' + bin(s.y1)] = horizontal[w.sheet + '|' + bin(s.y1)] || []).push(ref);
  }));
  const pairs = [];
  vertical.forEach(v => {
    const y0 = bin(Math.min(v.s.y1, v.s.y2) - tol), y1 = bin(Math.max(v.s.y1, v.s.y2) + tol);
    for (let bi = y0; bi <= y1; bi++) {
      (horizontal[v.w.sheet + '|' + bi] || []).forEach(h => {
        const px = v.s.x1, py = h.s.y1;
        if (px < Math.min(h.s.x1, h.s.x2) - tol || px > Math.max(h.s.x1, h.s.x2) + tol) return;
        if (py < Math.min(v.s.y1, v.s.y2) - tol || py > Math.max(v.s.y1, v.s.y2) + tol) return;
        const ids = [String(v.w.id), String(h.w.id)].sort();
        const key = v.w.sheet + '|' + px.toFixed(2) + '|' + py.toFixed(2) + '|' + ids.join('|');
        if (seen[key]) return; seen[key] = 1;
        const interiorV = py > Math.min(v.s.y1, v.s.y2) + tol && py < Math.max(v.s.y1, v.s.y2) - tol;
        const interiorH = px > Math.min(h.s.x1, h.s.x2) + tol && px < Math.max(h.s.x1, h.s.x2) - tol;
        pairs.push({ sheet: v.w.sheet, x: px, y: py, a: v, b: h, interior: interiorV && interiorH });
      });
    }
  });
  const sameNode = (na, nb) => {
    if (na === nb) return true;
    const A = netOf(d, na), B = netOf(d, nb);
    if (!A || !B) return false;
    return [A.a, A.b].some(x => [B.a, B.b].some(y => x.d === y.d && String(x.p) === String(y.p)));
  };
  const out = [];
  pairs.forEach(p => {
    if (sameNode(p.a.w.net, p.b.w.net)) return;
    const hop = (d.hops || []).some(h => h.sheet === p.sheet && Math.abs(h.x - p.x) <= 1 && Math.abs(h.y - p.y) <= 1 && (!h.w || h.w === p.a.w.id || h.w === p.b.w.id));
    if (hop) return;
    out.push({ sheet: p.sheet, x: p.x, y: p.y, interior: p.interior, a: wireBrief(d, p.a.w), b: wireBrief(d, p.b.w), aSeg: p.a.s, bSeg: p.b.s, aSegIdx: p.a.i, bSegIdx: p.b.i, aSegCount: segsOf(p.a.w.pts).length, bSegCount: segsOf(p.b.w.pts).length });
  });
  return out;
}

function c14Details(d) {
  const ctrack = {};
  d.wires.forEach(w => segsOf(w.pts).forEach((s, i) => {
    const axis = s.v ? 'V' : 'H', coord = s.v ? s.x1 : s.y1;
    const key = w.sheet + '|' + axis + '|' + Math.round(coord * 2);
    (ctrack[key] = ctrack[key] || []).push({ w, s, i, count: segsOf(w.pts).length });
  }));
  const out = [], seen = {};
  Object.keys(ctrack).forEach(key => {
    const g = ctrack[key];
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      if (a.w === b.w || a.w.net === b.w.net) continue;
      const ol = a.s.v
        ? Math.min(Math.max(a.s.y1, a.s.y2), Math.max(b.s.y1, b.s.y2)) - Math.max(Math.min(a.s.y1, a.s.y2), Math.min(b.s.y1, b.s.y2))
        : Math.min(Math.max(a.s.x1, a.s.x2), Math.max(b.s.x1, b.s.x2)) - Math.max(Math.min(a.s.x1, a.s.x2), Math.min(b.s.x1, b.s.x2));
      if (ol <= 0.01) continue;
      const k2 = [a.w.id, b.w.id].sort().join('|') + '|' + key;
      if (seen[k2]) continue; seen[k2] = 1;
      out.push({ sheet: a.w.sheet, axis: a.s.v ? 'V' : 'H', coord: a.s.v ? a.s.x1 : a.s.y1, overlapLen: ol, a: wireBrief(d, a.w), b: wireBrief(d, b.w), aSegIdx: a.i, bSegIdx: b.i, aSegCount: a.count, bSegCount: b.count });
    }
  });
  return out;
}

function analyze(key, params) {
  console.log('generating ' + key + ' ...');
  const t0 = Date.now();
  const d = G.generate(Object.assign({}, params));
  console.log(key + ' done in ' + (Date.now() - t0) + 'ms');
  const viaCount = {};
  d.wires.forEach(w => { const v = w.via || 'normal'; viaCount[v] = (viaCount[v] || 0) + 1; });
  const c05 = (d._c05pairs || []).map(p => ({ sheet: p.a.w.sheet, a: wireBrief(d, p.a.w), b: wireBrief(d, p.b.w), aSeg: p.a.s, bSeg: p.b.s, aSegIdx: p.a.i, bSegIdx: p.b.i, aSegCount: p.a.count, bSegCount: p.b.count }));
  const bx = (d.boxes || []).filter(b => b.kind !== 'corridor');
  const c07 = [];
  for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) {
    if (bx[i].sheet !== bx[j].sheet) continue;
    if (bx[i].kind === bx[j].kind && bx[i].id === bx[j].id) continue;
    if (G.overlap(bx[i], bx[j])) c07.push({ a: bx[i], b: bx[j] });
  }
  const unrouted = d.nets.filter(n => n.err).map(n => ({ id: n.id, name: n.name, cls: n.cls, err: n.err, a: epStr(d, n.a), b: epStr(d, n.b), sheetA: d.map[n.a.d] && d.map[n.a.d].sheet, sheetB: d.map[n.b.d] && d.map[n.b.d].sheet }));
  const report = {
    key, ms: Date.now() - t0, grade: d.audit.grade, status: d.audit.status,
    blocking: d.audit.blocking.map(b => b.id),
    viaCount,
    c03: crossingDetails(d),
    c05,
    c14: c14Details(d),
    c07,
    unrouted,
    emergencyWires: d.wires.filter(w => String(w.via || '').indexOf('EMERGENCY') === 0).map(w => wireBrief(d, w))
  };
  fs.writeFileSync(path.join(__dirname, '_lead_' + key + '_violations.json'), JSON.stringify(report, null, 1));
  console.log(key + ': C03=' + report.c03.length + ' C05=' + report.c05.length + ' C14=' + report.c14.length + ' C07=' + report.c07.length + ' unrouted=' + unrouted.length + ' via=' + JSON.stringify(viaCount));
  return report;
}

const evse = analyze('evse', { name: '示例站 240kW 智能充电桩', family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' });
const mwess = analyze('mwess', { family: 'mwess' });
console.log('ALL DONE');
