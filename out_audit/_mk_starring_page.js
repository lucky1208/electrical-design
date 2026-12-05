const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const TEST = `
<script>
window.__SR_RESULTS = [];
function T(c, l, x) { window.__SR_RESULTS.push((c ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : '')); }
window.addEventListener('load', function () {
  setTimeout(function () {
    try {
      T(!!window.EVSE_STARRING, 'EVSE_STARRING loaded');
      T(typeof window.EVSE_STARRING.build === 'function', 'build is function');
      // family selector includes starring
      var famSel = document.querySelector('[data-k="family"]');
      T(!!famSel, 'family selector exists');
      var hasStar = famSel && Array.prototype.some.call(famSel.options, function (o) { return o.value === 'starring'; });
      T(hasStar, 'family selector has starring option');
      // build integrity
      var d = window.EVSE_STARRING.build({ family: 'starring' });
      T(d.devices.length > 100, 'build devices', d.devices.length);
      T(d.nets.length > 200, 'build nets', d.nets.length);
      T(d.sheets.length === 6, 'six sheets', d.sheets.length);
      var byId = {}; d.devices.forEach(function (x) { byId[x.id] = x; });
      var bad = 0;
      d.nets.forEach(function (n) { [n.a, n.b].forEach(function (ep) { var dv = byId[ep.d]; if (!dv || !(dv.sym.pins || []).some(function (p) { return String(p.n) === String(ep.p); })) bad++; }); });
      T(bad === 0, 'netlist endpoint integrity', 'bad=' + bad);
      var noPos = d.devices.filter(function (x) { return !x.xref && x.x == null; }).length;
      T(noPos === 0, 'all devices placed', 'noPos=' + noPos);
      // defaultsFor / normalizeParams through UI helpers
      var def = window.defaultsFor ? null : null;
      // switch family via UI
      if (famSel) {
        famSel.value = 'starring';
        famSel.dispatchEvent(new Event('change', { bubbles: true }));
        T(famSel.value === 'starring', 'UI switch to starring', famSel.value);
        var flds = document.querySelectorAll('#fields [data-k]');
        var keys = Array.prototype.map.call(flds, function (e) { return e.getAttribute('data-k'); });
        T(keys.indexOf('acdcGroups') >= 0 && keys.indexOf('clusterCount') >= 0, 'starring fields rendered', keys.join(','));
      }
      // render individual device symbols (build-level) to ensure they draw
      var real = d.devices.filter(function (x) { return !x.xref && x.sym; });
      var okDraw = 0;
      real.slice(0, 40).forEach(function (x) { var s = window.EVSE_RENDER.devSVG(x, {}); if (s.indexOf('data-k="dev"') >= 0) okDraw++; });
      T(okDraw >= 30, 'device symbols render', okDraw + '/40');
      // full sheet render with frames/audit stubs (as generate() would provide)
      d.map = {}; d.devices.forEach(function (x) { d.map[x.id] = x; });
      d.wires = []; d.hops = []; d.junctions = []; d.boxes = [];
      d.params = d.params || { name: 'test', std: 'GB' };
      d.status = d.status || 'CONCEPT_DRAFT';
      d.audit = { blocking: [], stats: { pins: 0, segs: 0, hops: 0, junc: 0 } };
      d.sheets.forEach(function (s) { s.frame = { x: 0, y: 0, w: 3000, h: 3000 }; });
      var svg = window.EVSE_RENDER.fullSVG(d, 1, {});
      T(svg.indexOf('<svg') === 0 && svg.indexOf('data-k="dev"') > 0, 'sheet1 renders SVG', svg.length + ' bytes');
    } catch (e) { T(false, 'EXCEPTION', e && e.message); }
    var out = window.__SR_RESULTS;
    document.getElementById('srout').textContent = out.join('\\n');
    document.title = 'SRRESULT ' + out.filter(function (s) { return s.indexOf('FAIL') === 0; }).length + '/' + out.length;
  }, 400);
});
</script>
<div id="srout" style="white-space:pre;font-family:monospace;font-size:12px"></div>
`;
const out = html.replace('</body>', TEST + '\n</body>');
if (out === html) throw new Error('inject failed');
fs.writeFileSync(path.join(ROOT, '_starring_test.html'), out);
console.log('written _starring_test.html (' + out.length + ' bytes)');