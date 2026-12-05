/* Read-only audit analysis: MWESS generate x1 + EVSE x1 (cross-process determinism) + violation breakdown.
 * Does NOT modify any engine file. Output: out_audit/_tmp_geo_mwess_analysis.json */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js'].forEach(f => require(path.join(ROOT, f)));
const G = global.window.EVSE_GEO;
const EVSE_PARAMS = { name: '示例站 240kW 智能充电桩', family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' };
function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function segsOf(pts) { return G.segsOf(pts); }
function netById(d, id) { if (!d._ni) { d._ni = {}; d.nets.forEach(n => { d._ni[n.id] = n; }); } return d._ni[id]; }
function sharesEndpointPin(d, na, nb) {
  const a = netById(d, na), b = netById(d, nb); if (!a || !b) return false;
  for (const x of [a.a, a.b]) for (const y of [b.a, b.b]) if (x.d === y.d && String(x.p) === String(y.p)) return true;
  return false;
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
  if (!(c.a === 'a' ? owner.first : owner.last) || !(c.b === 'a' ? oldOwner.first : oldOwner.last)) return false;
  const ol = s.v ? Math.min(Math.max(s.y1, s.y2), Math.max(t.y1, t.y2)) - Math.max(Math.min(s.y1, s.y2), Math.min(t.y1, t.y2))
    : Math.min(Math.max(s.x1, s.x2), Math.max(t.x1, t.x2)) - Math.max(Math.min(s.x1, s.x2), Math.min(t.x1, t.x2));
  return ol > 0 && ol <= 22;
}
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
    const sameNode = pair.a.w.net === pair.b.w.net || sharesEndpointPin(d, pair.a.w.net, pair.b.w.net);
    if (sameNode) return;
    stats.distinctNet++;
    const hop = (d.hops || []).some(h => h.sheet === pair.sheet && Math.abs(h.x - pair.x) <= 1 && Math.abs(h.y - pair.y) <= 1 && (!h.w || h.w === pair.a.w.id || h.w === pair.b.w.id));
    if (hop) return;
    if (pair.interior) stats.interiorMissing++; else stats.endpointMissing++;
    stats.bySheet[pair.sheet] = (stats.bySheet[pair.sheet] || 0) + 1;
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
      out.push({ sheet: +sh, a: arr[i].w.id, b: arr[j].w.id, axis: a.v ? 'V' : 'H', gap, ol, viaA: arr[i].w.via, viaB: arr[j].w.via, sharePin });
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
      out.push({ sheet: a.w.sheet, a: a.w.id, b: b.w.id, axis: a.axis, coord: a.coord, ol, viaA: a.w.via, viaB: b.w.via, sharePin });
    }
  });
  return out;
}
function errWireCheck(d) {
  const routed = {}; d.wires.forEach(w => { routed[w.net] = (routed[w.net] || 0) + 1; });
  return {
    withErrAndWire: d.nets.filter(n => n.err && routed[n.id]).map(n => ({ id: n.id, err: n.err, wires: routed[n.id] })),
    noErrNoWire: d.nets.filter(n => !n.err && !routed[n.id]).map(n => n.id),
    errNoWire: d.nets.filter(n => n.err && !routed[n.id]).length
  };
}
function viaHist(d) { const h = {}; d.wires.forEach(w => { h[w.via || '?'] = (h[w.via || '?'] || 0) + 1; }); return h; }

/* ---- MWESS ---- */
const t0 = Date.now();
const dm = G.generate({ family: 'mwess' });
const t1 = Date.now();
const failed = dm.nets.filter(n => n.err);
const bySheet = {}, byCls = {}, byDev = {}, byPair = {}, names = [];
failed.forEach(n => {
  const da = dm.map[n.a.d], db = dm.map[n.b.d];
  const sh = da ? da.sheet : '?';
  bySheet[sh] = (bySheet[sh] || 0) + 1;
  byCls[n.cls || '?'] = (byCls[n.cls || '?'] || 0) + 1;
  [n.a.d, n.b.d].forEach(id => { byDev[id] = (byDev[id] || 0) + 1; });
  const pk = [n.a.d, n.b.d].sort().join('↔');
  byPair[pk] = (byPair[pk] || 0) + 1;
  names.push({ id: n.id, name: n.name, cls: n.cls, sheet: sh, a: n.a.d + ':' + n.a.p, b: n.b.d + ':' + n.b.p, err: n.err, aXY: da ? [da.x, da.y] : null, bXY: db ? [db.x, db.y] : null });
});
const result = {
  family: 'mwess', ms: t1 - t0,
  counts: { devices: dm.devices.length, nets: dm.nets.length, wires: dm.wires.length, unrouted: failed.length },
  grade: dm.audit.grade, status: dm.audit.status,
  blocking: dm.audit.blocking.map(b => b.id),
  failingItems: dm.audit.items.filter(i => i.ok === false).map(i => ({ id: i.id, detail: i.detail })),
  viaHist: viaHist(dm),
  errWire: errWireCheck(dm),
  b02: { bySheet, byCls, byDev, byPair, names },
  c03: analyzeC03(dm),
  c05: analyzeC05(dm),
  c14: analyzeC14(dm)
};
fs.writeFileSync(path.join(__dirname, '_tmp_geo_mwess_analysis.json'), JSON.stringify(result, null, 1));
console.log('MWESS done', JSON.stringify({ ms: result.ms, counts: result.counts, b02bySheet: bySheet, b02byCls: byCls, c03stats: result.c03.stats, c05n: result.c05.length, c14n: result.c14.length, viaHist: result.viaHist, errWire: { withErrAndWire: result.errWire.withErrAndWire.length, noErrNoWire: result.errWire.noErrNoWire.length, errNoWire: result.errWire.errNoWire } }, null, 1));

/* ---- EVSE cross-process determinism ---- */
const t2 = Date.now();
const de = G.generate(Object.assign({}, EVSE_PARAMS));
const ce = JSON.stringify(de);
fs.writeFileSync(path.join(__dirname, '_tmp_geo_evse_run3.canonical.json'), ce);
console.log('EVSE run3 (fresh process) hash', sha(ce), 'ms', Date.now() - t2);
