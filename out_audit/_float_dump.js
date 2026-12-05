const path = require('node:path');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js','evse-mwess-core.js','evse-starring-core.js','evse-grouping-core.js','evse-vendor-kb.js','evse-source.js','evse-geo.js','evse-labelfix.js'].forEach(f => require(path.join(ROOT, f)));
const fam = process.argv[2] || 'grouping';
const d = window.EVSE_GEO.generate({ family: fam });
const wired = {};
d.nets.forEach(n => { [n.a, n.b].forEach(ep => { wired[ep.d + ':' + ep.p] = 1; }); });
const fl = [];
d.devices.forEach(dv => {
  if (dv.xref || dv.pwr || (dv.sym && dv.sym.isXref) || dv.sym.isBus) return;
  (dv.sym.pins||[]).forEach(p => { if (!wired[dv.id + ':' + p.n]) fl.push(dv.id + ':' + p.n + '(' + (p.name||'') + ',' + p.k + ')'); });
});
console.log('FLOAT ' + fl.length);
console.log(fl.join('\n'));