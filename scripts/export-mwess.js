/*
 * Reproducible MWESS artifact export.
 * The SVGs and audit JSON in out_mwess must always come from the current
 * generator, rather than from a hand-copied historical snapshot.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'out_mwess');
global.window = global;

[
  'evse-core.js',
  'evse-mwess-core.js',
  'evse-starring-core.js',
  'evse-grouping-core.js',
  'evse-vendor-kb.js',
  'evse-source.js',
  'evse-geo.js',
  'evse-devicelib.js',
  'evse-symbollib.js',
  'evse-traceability.js',
  'evse-geocheck.js',
  'evse-netcheck.js',
  'evse-labelfix.js',
  'evse-render.js',
  'evse-bom.js'
].forEach(function (file) {
  require(path.join(ROOT, file));
});

const direction = process.env.DCDC_DIRECTION === 'bidirectional' ? 'bidirectional' : 'unidirectional';
const dcdcKw = Number(process.env.DCDC_KW) > 0 ? Number(process.env.DCDC_KW) : undefined;
const design = global.EVSE_GEO.generate({ family: 'mwess', dcdcDirection: direction, dcdcKw: dcdcKw });
fs.mkdirSync(OUT, { recursive: true });

for (const sheet of design.sheets || []) {
  const svg = global.EVSE_RENDER.fullSVG(design, sheet.no, {
    pinNo: true,
    pinName: true,
    devName: true
  });
  fs.writeFileSync(path.join(OUT, `mwess_sheet${sheet.no}_${sheet.id}.svg`), svg, 'utf8');
}

const wired = new Set();
for (const net of design.nets || []) {
  if (net.a) wired.add(`${net.a.d}:${net.a.p}`);
  if (net.b) wired.add(`${net.b.d}:${net.b.p}`);
}
const physicalPins = [];
for (const device of design.devices || []) {
  for (const pin of (device.sym && device.sym.pins) || []) {
    if (device.xref || device.pwr || (device.sym && device.sym.isXref)) continue;
    physicalPins.push(`${device.id}:${pin.n}`);
  }
}

const report = {
  schema: 'mwess-generation-audit/v1',
  generatedAt: new Date().toISOString(),
  source: 'scripts/export-mwess.js',
  status: design.status,
  params: design.params,
  counts: {
    sheets: (design.sheets || []).length,
    devices: (design.devices || []).length,
    nets: (design.nets || []).length,
    wires: (design.wires || []).length,
    pins: physicalPins.length
  },
  unrouted: (design.nets || []).filter(function (net) {
    return net.err;
  }).map(function (net) {
    return { id: net.id, name: net.name, cls: net.cls, a: net.a, b: net.b, error: net.err };
  }),
  badPins: physicalPins.filter(function (key) {
    return !wired.has(key);
  }),
  audit: design.audit
};

fs.writeFileSync(path.join(OUT, 'mwess-audit.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({
  out: OUT,
  counts: report.counts,
  status: report.status,
  grade: design.audit && design.audit.grade,
  blocking: (design.audit && design.audit.blocking || []).map(function (item) { return item.id; }),
  unrouted: report.unrouted.length,
  badPins: report.badPins.length
}, null, 2));
