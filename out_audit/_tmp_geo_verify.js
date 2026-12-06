/* Read-only verification against the CURRENT (live-edited) engine. Hash-guards each generate.
 * Classifies C03 missing contacts: pin-transit / real-bend / collinear-split / wire-endpoint. */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
const ENGINE = path.join(ROOT, 'evse-geo.js');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const engineHash = () => sha(fs.readFileSync(ENGINE));
global.window = global;
['evse-core.js', 'evse-mwess-core.js', 'evse-vendor-kb.js', 'evse-source.js', 'evse-geo.js', 'evse-labelfix.js'].forEach(f => require(path.join(ROOT, f)));
const G = global.window.EVSE_GEO;
const EVSE_PARAMS = { name: '示例站 240kW 智能充电桩', family: 'evse', std: 'gb', kw: 240, guns: 2, gunA: 250, moduleKw: 40, ess: true, essKwh: 200, essClusters: 2, coupling: 'dc' };
function netById(d, id) { if (!d._ni) { d._ni = {}; d.nets.forEach(n => { d._ni[n.id] = n; }); } return d._ni[id]; }
function sharesEndpointPin(d, na, nb) { const a = netById(d, na), b = netById(d, nb); if (!a || !b) return false; for (const x of [a.a, a.b]) for (const y of [b.a, b.b]) if (x.d === y.d && String(x.p) === String(y.p)) return true; return false; }
function crossingPairs(d, tol) {
  tol = tol == null ? 0.5 : tol;
  const cell = 16, horizontal = {}, vertical = [], out = [], seen = {};
  const bin = v => Math.floor(v / cell);
  (d.wires || []).forEach(w => { G.segsOf(w.pts || []).forEach((s, i) => { const ref = { w, s, i }; if (s.v) vertical.push(ref); else if (Math.abs(s.y1 - s.y2) <= tol) { const k = w.sheet + '|' + bin(s.y1); (horizontal[k] = horizontal[k] || []).push(ref); } }); });
  vertical.forEach(v => {
    const y0 = bin(Math.min(v.s.y1, v.s.y2) - tol), y1 = bin(Math.max(v.s.y1, v.s.y2) + tol);
    for (let bi = y0; bi <= y1; bi++) (horizontal[v.w.sheet + '|' + bi] || []).forEach(h => {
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
  });
  return out;
}
function classifyC03(d) {
  const pairs = crossingPairs(d);
  const stats = { distinctNet: 0, missing: 0, interiorMissing: 0, endpointMissing: 0, pinTransit: 0, realBend: 0, collinearSplit: 0, wireEndpoint: 0, bySheet: {} };
  const missing = [];
  /* pin index */
  const pins = [];
  d.devices.forEach(v => { if (v.x == null) return; (v.sym.pins || []).forEach(p => { const a = G.pinAbs(d.map, { d: v.id, p: p.n }); if (a) pins.push({ x: a.x, y: a.y, dev: v.id, pin: p.n, sheet: v.sheet }); }); });
  pairs.forEach(pair => {
    const sameNode = pair.a.w.net === pair.b.w.net || sharesEndpointPin(d, pair.a.w.net, pair.b.w.net);
    if (sameNode) return;
    stats.distinctNet++;
    const hop = (d.hops || []).some(h => h.sheet === pair.sheet && Math.abs(h.x - pair.x) <= 1 && Math.abs(h.y - pair.y) <= 1 && (!h.w || h.w === pair.a.w.id || h.w === pair.b.w.id));
    if (hop) return;
    stats.missing++;
    if (pair.interior) stats.interiorMissing++; else stats.endpointMissing++;
    stats.bySheet[pair.sheet] = (stats.bySheet[pair.sheet] || 0) + 1;
    let kind = 'unknown';
    const h = pair.b, v = pair.a;
    const hp = h.w.pts, hi = h.i;
    const isWireEnd = (hi === 0 && Math.abs(hp[0][0] - pair.x) <= 0.6 && Math.abs(hp[0][1] - pair.y) <= 0.6) || (hi === hp.length - 2 && Math.abs(hp[hp.length - 1][0] - pair.x) <= 0.6 && Math.abs(hp[hp.length - 1][1] - pair.y) <= 0.6);
    const pinHere = pins.find(q => q.sheet === pair.sheet && Math.abs(q.x - pair.x) <= 1 && Math.abs(q.y - pair.y) <= 1);
    if (isWireEnd) { kind = 'wireEndpoint'; stats.wireEndpoint++; }
    else if (pinHere) { kind = 'pinTransit'; stats.pinTransit++; }
    else if (hi > 0 && hi < hp.length - 2) {
      const prev = hp[hi - 1], cur = hp[hi], next = hp[hi + 1], next2 = hp[hi + 2];
      const prevH = Math.abs(prev[1] - cur[1]) < 0.6, nextH = Math.abs(next[1] - next2[1]) < 0.6;
      if (prevH && nextH) { kind = 'collinearSplit'; stats.collinearSplit++; }
      else { kind = 'realBend'; stats.realBend++; }
    } else { kind = 'realBend'; stats.realBend++; }
    missing.push({ sheet: pair.sheet, x: pair.x, y: pair.y, a: v.w.id, b: h.w.id, kind, interior: pair.interior });
  });
  return { stats, missing };
}
function counts(d) { const o = {}; d.audit.items.forEach(i => { if (i.ok === false) o[i.id] = i.detail.slice(0, 120); }); return o; }
function viaHist(d) { const h = {}; d.wires.forEach(w => { h[w.via || '?'] = (h[w.via || '?'] || 0) + 1; }); return h; }
const results = {};
for (const fam of ['evse', 'mwess']) {
  const h0 = engineHash();
  const t0 = Date.now();
  const d = G.generate(fam === 'evse' ? Object.assign({}, EVSE_PARAMS) : { family: 'mwess' });
  const ms = Date.now() - t0;
  const h1 = engineHash();
  const c03 = classifyC03(d);
  results[fam] = { engineHashBefore: h0, engineHashAfter: h1, stableDuringRun: h0 === h1, ms, devices: d.devices.length, nets: d.nets.length, wires: d.wires.length, unrouted: d.nets.filter(n => n.err).length, grade: d.audit.grade, status: d.audit.status, blocking: d.audit.blocking.map(b => b.id), failing: counts(d), viaHist: viaHist(d), c03: c03.stats, c03missing: c03.missing };
  console.log(fam.toUpperCase(), JSON.stringify({ stable: h0 === h1, ms, unrouted: results[fam].unrouted, grade: d.audit.grade, blocking: results[fam].blocking, failing: Object.keys(results[fam].failing), c03: c03.stats, viaHist: results[fam].viaHist }, null, 1));
}
fs.writeFileSync(path.join(__dirname, '_tmp_geo_verify_current.json'), JSON.stringify(results, null, 1));
console.log('VERIFY DONE');
