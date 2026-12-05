const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
global.window = global;
['evse-core.js','evse-mwess-core.js','evse-starring-core.js','evse-vendor-kb.js','evse-source.js','evse-geo.js','evse-labelfix.js','evse-render.js','evse-bom.js'].forEach(f => require(path.join(ROOT, f)));
const d = window.EVSE_GEO.generate({ family: 'starring' });
const dir = path.join(__dirname, '_starring_svg');
fs.mkdirSync(dir, { recursive: true });
d.sheets.forEach(s => {
  const svg = window.EVSE_RENDER.fullSVG(d, s.no, { pinNo: true, pinName: true, devName: true });
  fs.writeFileSync(path.join(dir, 'starring_sheet' + s.no + '_' + s.id + '.svg'), svg);
  console.log('sheet' + s.no, s.id, s.title, svg.length + ' bytes');
});
console.log('grade=' + d.audit.grade, 'blocking=' + JSON.stringify((d.audit.blocking||[]).map(b=>b.id)), 'devices=' + d.devices.length, 'nets=' + d.nets.length, 'wires=' + d.wires.length);