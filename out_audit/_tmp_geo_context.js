/* Read-only follow-up: inspect canonical EVSE dump + MWESS analysis for root-cause context. No generate(). */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const D = JSON.parse(fs.readFileSync(path.join(__dirname, '_tmp_geo_evse_run1.canonical.json'), 'utf8'));
const M = {}; D.devices.forEach(d => { M[d.id] = d; });
const net = id => D.nets.find(n => n.id === id);
const wire = id => D.wires.find(w => w.id === id);
const out = {};
/* W-N169 trunk along A1 pin column */
const n169 = net('N169');
out.N169 = { net: n169 && { id: n169.id, name: n169.name, cls: n169.cls, a: n169.a, b: n169.b }, wire: wire('W-N169') && wire('W-N169').pts, via: wire('W-N169') && wire('W-N169').via };
const a1 = M['A1'];
out.A1 = { x: a1.x, y: a1.y, w: a1.sym.w, h: a1.sym.h, westPins: a1.sym.pins.filter(p => p.d === 'W').map(p => ({ n: p.n, x: a1.x + p.x, y: a1.y + p.y })).slice(0, 20) };
/* which wires terminate at (612,1122..1350) and what are their nets */
out.columnWires = D.wires.filter(w => w.sheet === 2 && w.pts.some((p, i) => (i === 0 || i === w.pts.length - 1) && p[0] === 612 && p[1] >= 1100 && p[1] <= 1360)).map(w => ({ id: w.id, net: w.net, name: (net(w.net) || {}).name, end0: w.pts[0], endN: w.pts[w.pts.length - 1], via: w.via }));
/* C07: PJ2 vs XR001A */
const pj2 = M['PJ2'], xr = M['XR001A'];
out.C07 = {
  PJ2: pj2 && { x: pj2.x, y: pj2.y, w: pj2.sym.w, h: pj2.sym.h, sheet: pj2.sheet },
  XR001A: xr && { x: xr.x, y: xr.y, w: xr.sym.w, h: xr.sym.h, sheet: xr.sheet, attach: xr.attach, spec: xr.spec },
  boxes: (D.boxes || []).filter(b => (b.id === 'PJ2' || b.id === 'XR001A') && b.sheet === 1)
};
/* the FALLBACK-ORTH-MIN wire + shape-hard/nogap wires: do they carry violations? */
out.fallbackWires = D.wires.filter(w => /FALLBACK|shape-hard|shape-nogap|astar-hard/.test(w.via || '')).map(w => ({ id: w.id, net: w.net, via: w.via, pts: w.pts, name: (net(w.net) || {}).name }));
/* N170/N275 shared pin context */
out.N170 = net('N170') && { name: net('N170').name, a: net('N170').a, b: net('N170').b };
out.N275 = net('N275') && { name: net('N275').name, a: net('N275').a, b: net('N275').b };
out.W_N170 = wire('W-N170') && wire('W-N170').pts;
out.W_N275 = wire('W-N275') && wire('W-N275').pts;
/* RS485A triplet */
out.rs485 = ['N171', 'N172', 'N173'].map(id => { const n = net(id); const w = wire('W-' + id); return { id, name: n && n.name, a: n && n.a, b: n && n.b, pts: w && w.pts, via: w && w.via }; });
fs.writeFileSync(path.join(__dirname, '_tmp_geo_context.json'), JSON.stringify(out, null, 1));
/* MWESS corner-touch verification */
const MW = JSON.parse(fs.readFileSync(path.join(__dirname, '_tmp_geo_mwess_analysis.json'), 'utf8'));
const withEnd = MW.c03.missing.filter(m => m.endInfo.length > 0);
const atPin = MW.c03.missing.filter(m => m.endInfo.some(e => e.atRealPin));
console.log(JSON.stringify({
  mwessC03: { total: MW.c03.missing.length, withWireEndpointAtPoint: withEnd.length, atRealPin: atPin.length, cornerOnly: MW.c03.missing.length - withEnd.length },
  evseC07: out.C07,
  N169: out.N169,
  fallbackCount: out.fallbackWires.length
}, null, 1));
