/* Read-only audit analysis: EVSE generate x2 (same-process determinism) + violation breakdown.
 * Does NOT modify any engine file. Output: out_audit/_tmp_geo_evse_analysis.json (+ canonical run dumps if hashes differ). */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js'].forEach(f => require(path.join(ROOT, f)));
const G = global.window.EVSE_GEO;
const PARAMS = { name: '示例站 240kW 智能充电桩', family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' };

function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function segsOf(pts) { return G.segsOf(pts); }
function netById(d, id) { if (!d._ni) { d._ni = {}; d.nets.forEach(n => { d._ni[n.id] = n; }); } return d._ni[id]; }
function sharesEndpointPin(d, na, nb) {
  const a = netById(d, na), b = netById(d, nb); if (!a || !b) return false;
  const ea = [a.a, a.b], eb = [b.a, b.b];
  for (const x of ea) for (const y of eb) if (x.d === y.d && String(x.p) === String(y.p)) return true;
  return false;
}
function wireTerminatesAtPin(d, w, x, y) {
  const n = netById(d, w.net); if (!n) return false;
  return [n.a, n.b].some(ep => { const p = G.pinAbs(d.map, ep); return p && Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1; });
}
function usedOwner(n, i, count) { return { a: n ? { d: n.a.d, p: String(n.a.p) } : null, b: n ? { d: n.b.d, p: String(n.b.p) } : null, first: i === 0, last: i === count - 1 }; }
function samePinRef(a, b) { return !!a && !!b && String(a.d) === String(b.d) && String(a.p) === String(b.p); }
function commonPinEscapeOnly(s, t, owner, oldOwner) {
  if (!owner || !oldOwner || s.v !== t.v) return false;
  const common = [];
  if (samePinRef(owner.a, oldOwner.a)) common.push({ a: 'a', b: 'a' });
  if (samePinRef(owner.a, oldOwner.b)) common.push({ a: 'a', b: 'b' });
  if (samePinRef(owner.b, oldOwner.a)) common.push({ a: 'b', b: 'a' });
  if (samePinRef(owner.b, oldOwner.b)) common.push({ a: 'b', b: 'b' });
  if (common.length !== 1) return false;
  const c = common[0];
  const candIsStub = c.a === 'a' ? owner.first : owner.last;
  const oldIsStub = c.b === 'a' ? oldOwner.first : oldOwner.last;
  if (!candIsStub || !oldIsStub) return false;
  const ol = s.v ? Math.min(Math.max(s.y1, s.y2), Math.max(t.y1, t.y2)) - Math.max(Math.min(s.y1, s.y2), Math.min(t.y1, t.y2))
    : Math.min(Math.max(s.x1, s.x2), Math.max(t.x1, t.x2)) - Math.max(Math.min(s.x1, s.x2), Math.min(t.x1, t.x2));
  return ol > 0 && ol <= 22;
}
/* replicate crossingPairs (tol 0.5, cell 16) */
function crossingPairs(d, tol) {
  tol = tol == null ? 0.5 : tol;
  const cell = 16, horizontal = {}, vertical = [], out = [], seen = {};
  const bin = v => Math.floor(v / cell);
  (d.wires || []).forEach(w => {
    segsOf(w.pts || []).forEach((s, i) => {
      const ref = { w, s, i };
      if (s.v) vertical.push(ref);
      else if (Math.abs(s.y1 - s.y2) <= tol) { const k = w.sheet + '|' + bin(s.y1); (horizontal[k] = horizontal[k] || []).push(ref); }
    });
  });
  vertical.forEach(v => {
    const y0 = bin(Math.min(v.s.y1, v.s.y2) - tol), y1 = bin(Math.max(v.s.y1, v.s.y2) + tol);
    for (let bi = y0; bi <= y1; bi++) {
      (horizontal[v.w.sheet + '|' + bi] || []).forEach(h => {
        const px = v.s.x1, py = h.s.y1;
        if (px < Math.min(h.s.x1, h.s.x2) - tol || px > Math.max(h.s.x1, h.s.x2) + tol) return;
        if (py < Math.min(v.s.y1, v.s.y2) - tol || py > Math.max(v.s.y1, v.s.y2) + tol) return;
        const ids = [String(v.w.id), String(h.w.id)].sort();
        const key = v.w.sheet + '|' + px.toFixed(2) + '|' + py.toFixed(2) + '|' + ids.join('|');
        if (seen[key]) return; seen[key] = true;
        const interiorV = py > Math.min(v.s.y1, v.s.y2) + tol && py < Math.max(v.s.y1, v.s.y2) - tol;
        const interiorH = px > Math.min(h.s.x1, h.s.x2) + tol && px < Math.max(h.s.x1, h.s.x2) - tol;
        out.push({ sheet: v.w.sheet, x: px, y: py, a: v, b: h, interiorV, interiorH, interior: interiorV && interiorH });
      });
    }
  });
  return out;
}
function analyzeC03(d) {
  const pairs = crossingPairs(d);
  const missing = [], stats = { pairs: pairs.length, distinctNet: 0, interiorMissing: 0, endpointMissing: 0, bySheet: {} };
  pairs.forEach(pair => {
    const sameNet = pair.a.w.net === pair.b.w.net;
    const sameNode = sameNet || sharesEndpointPin(d, pair.a.w.net, pair.b.w.net);
    if (sameNode) return;
    stats.distinctNet++;
    const hop = (d.hops || []).some(h => h.sheet === pair.sheet && Math.abs(h.x - pair.x) <= 1 && Math.abs(h.y - pair.y) <= 1 && (!h.w || h.w === pair.a.w.id || h.w === pair.b.w.id));
    if (hop) return;
    if (pair.interior) stats.interiorMissing++; else stats.endpointMissing++;
    stats.bySheet[pair.sheet] = (stats.bySheet[pair.sheet] || 0) + 1;
    /* which wire has an endpoint at the contact point? */
    const endInfo = [];
    [pair.a, pair.b].forEach(ref => {
      const w = ref.w, pts = w.pts;
      [[pts[0], 'start'], [pts[pts.length - 1], 'end']].forEach(([p, tag]) => {
        if (Math.abs(p[0] - pair.x) <= 0.6 && Math.abs(p[1] - pair.y) <= 0.6) {
          const n = netById(d, w.net);
          const ep = tag === 'start' ? n.a : n.b;
          const dv = d.map[ep.d];
          const pa = G.pinAbs(d.map, ep);
          endInfo.push({ w: w.id, net: w.net, tag, dev: ep.d, pin: ep.p, isXref: !!(dv && (dv.xref || dv.sym.isXref)), isPwr: !!(dv && dv.pwr), atRealPin: !!(pa && Math.abs(pa.x - p[0]) <= 1 && Math.abs(pa.y - p[1]) <= 1), via: w.via });
        }
      });
    });
    missing.push({ sheet: pair.sheet, x: pair.x, y: pair.y, interior: pair.interior, interiorV: pair.interiorV, interiorH: pair.interiorH, a: pair.a.w.id, b: pair.b.w.id, na: pair.a.w.net, nb: pair.b.w.net, endInfo });
  });
  return { stats, missing };
}
function analyzeC05(d) {
  const out = [];
  const bySheet = {};
  d.wires.forEach(w => { (bySheet[w.sheet] = bySheet[w.sheet] || []).push(w); });
  Object.keys(bySheet).forEach(sh => {
    const arr = [];
    bySheet[sh].forEach(w => { const sg = segsOf(w.pts); sg.forEach((s, i) => arr.push({ s, net: w.net, w, i, count: sg.length })); });
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      if (arr[i].net === arr[j].net) continue;
      const a = arr[i].s, b = arr[j].s;
      if (a.v !== b.v) continue;
      const gap = a.v ? Math.abs(a.x1 - b.x1) : Math.abs(a.y1 - b.y1);
      const ol = a.v ? Math.min(Math.max(a.y1, a.y2), Math.max(b.y1, b.y2)) - Math.max(Math.min(a.y1, a.y2), Math.min(b.y1, b.y2))
        : Math.min(Math.max(a.x1, a.x2), Math.max(b.x1, b.x2)) - Math.max(Math.min(a.x1, a.x2), Math.min(b.x1, b.x2));
      if (!(gap < 7.5 && ol > 3)) continue;
      const na = netById(d, arr[i].net), nb = netById(d, arr[j].net);
      if (na && nb && na.name && nb.name && na.name === nb.name) continue;
      const pa = na ? [na.a.d + ':' + na.a.p, na.b.d + ':' + na.b.p] : [], pb = nb ? [nb.a.d + ':' + nb.a.p, nb.b.d + ':' + nb.b.p] : [];
      let sharePin = false; for (const u of pa) for (const v of pb) if (u === v) sharePin = true;
      if (sharePin && commonPinEscapeOnly(a, b, usedOwner(na, arr[i].i, arr[i].count), usedOwner(nb, arr[j].i, arr[j].count))) continue;
      out.push({ sheet: +sh, a: arr[i].w.id, b: arr[j].w.id, na: arr[i].net, nb: arr[j].net, nameA: na && na.name, nameB: nb && nb.name, axis: a.v ? 'V' : 'H', coordA: a.v ? a.x1 : a.y1, coordB: b.v ? b.x1 : b.y1, gap, ol, stubA: arr[i].i === 0 || arr[i].i === arr[i].count - 1, stubB: arr[j].i === 0 || arr[j].j === arr[j].count - 1 || arr[j].i === arr[j].count - 1, segIA: arr[i].i, segIB: arr[j].i, cntA: arr[i].count, cntB: arr[j].count, viaA: arr[i].w.via, viaB: arr[j].w.via, sharePin });
    }
  });
  return out;
}
function analyzeC14(d) {
  const ctrack = {}, out = [], seen = {};
  d.wires.forEach(w => {
    segsOf(w.pts).forEach((s, i) => {
      const axis = s.v ? 'V' : 'H', coord = s.v ? s.x1 : s.y1;
      const key = w.sheet + '|' + axis + '|' + Math.round(coord * 2);
      (ctrack[key] = ctrack[key] || []).push({ w, s, axis, coord, i, count: segsOf(w.pts).length });
    });
  });
  Object.keys(ctrack).forEach(key => {
    const group = ctrack[key];
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const a = group[i], b = group[j];
      if (a.w === b.w || a.w.net === b.w.net || Math.abs(a.coord - b.coord) > 0.5) continue;
      const na = netById(d, a.w.net), nb = netById(d, b.w.net);
      const ol = a.s.v ? Math.min(Math.max(a.s.y1, a.s.y2), Math.max(b.s.y1, b.s.y2)) - Math.max(Math.min(a.s.y1, a.s.y2), Math.min(b.s.y1, b.s.y2))
        : Math.min(Math.max(a.s.x1, a.s.x2), Math.max(b.s.x1, b.s.x2)) - Math.max(Math.min(a.s.x1, a.s.x2), Math.min(b.s.x1, b.s.x2));
      if (ol <= 0.01) continue;
      const sharePin = sharesEndpointPin(d, a.w.net, b.w.net);
      if (na && nb && sharePin && commonPinEscapeOnly(a.s, b.s, usedOwner(na, a.i, a.count), usedOwner(nb, b.i, b.count))) continue;
      const ids = [a.w.id, b.w.id].sort(); const k2 = ids.join('|') + '|' + key;
      if (seen[k2]) continue; seen[k2] = 1;
      out.push({ sheet: a.w.sheet, a: a.w.id, b: b.w.id, na: a.w.net, nb: b.w.net, axis: a.axis, coord: a.coord, ol, stubA: a.i === 0 || a.i === a.count - 1, stubB: b.i === 0 || b.i === b.count - 1, segIA: a.i, segIB: b.i, cntA: a.count, cntB: b.count, viaA: a.w.via, viaB: b.w.via, sharePin, nameA: na && na.name, nameB: nb && nb.name });
    }
  });
  return out;
}
function errWireCheck(d) {
  const routed = {}; d.wires.forEach(w => { routed[w.net] = (routed[w.net] || 0) + 1; });
  const withErrAndWire = d.nets.filter(n => n.err && routed[n.id]).map(n => ({ id: n.id, err: n.err, wires: routed[n.id] }));
  const noErrNoWire = d.nets.filter(n => !n.err && !routed[n.id]).map(n => n.id);
  const errNoWire = d.nets.filter(n => n.err && !routed[n.id]).length;
  return { withErrAndWire, noErrNoWire, errNoWire };
}
function viaHist(d) { const h = {}; d.wires.forEach(w => { h[w.via || '?'] = (h[w.via || '?'] || 0) + 1; }); return h; }
function auditCounts(d) { const o = {}; d.audit.items.forEach(i => { if (i.ok === false) o[i.id] = i.detail; }); return o; }

const t0 = Date.now();
const d1 = G.generate(Object.assign({}, PARAMS));
const t1 = Date.now();
const c1 = JSON.stringify(d1);
const d2 = G.generate(Object.assign({}, PARAMS));
const t2 = Date.now();
const c2 = JSON.stringify(d2);
const h1 = sha(c1), h2 = sha(c2);
const result = {
  family: 'evse', msRun1: t1 - t0, msRun2: t2 - t1,
  determinism: { sameProcessHash1: h1, sameProcessHash2: h2, identical: h1 === h2, bytes1: c1.length, bytes2: c2.length },
  counts: { devices: d2.devices.length, nets: d2.nets.length, wires: d2.wires.length, unrouted: d2.nets.filter(n => n.err).length },
  grade: d2.audit.grade, status: d2.audit.status,
  blocking: d2.audit.blocking.map(b => b.id),
  failingItems: auditCounts(d2),
  viaHist: viaHist(d2),
  errWire: errWireCheck(d2),
  c03: analyzeC03(d2),
  c05: analyzeC05(d2),
  c14: analyzeC14(d2)
};
fs.writeFileSync(path.join(__dirname, '_tmp_geo_evse_analysis.json'), JSON.stringify(result, null, 1));
fs.writeFileSync(path.join(__dirname, '_tmp_geo_evse_run1.canonical.json'), c1);
if (h1 !== h2) fs.writeFileSync(path.join(__dirname, '_tmp_geo_evse_run2.canonical.json'), c2);
console.log('EVSE done', JSON.stringify({ msRun1: result.msRun1, msRun2: result.msRun2, identical: h1 === h2, h1, h2, c03stats: result.c03.stats, c05n: result.c05.length, c14n: result.c14.length, viaHist: result.viaHist, errWire: result.errWire }, null, 1));
