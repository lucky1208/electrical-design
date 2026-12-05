const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const TEST = `
<script>
window.__GP_RESULTS = [];
function T(c, l, x) { window.__GP_RESULTS.push((c ? 'PASS ' : 'FAIL ') + l + (x ? ' :: ' + x : '')); }
window.addEventListener('load', function () {
  setTimeout(function () {
    try {
      T(!!window.EVSE_GROUPING, 'EVSE_GROUPING loaded');
      var famSel = document.querySelector('[data-k="family"]');
      T(famSel && Array.prototype.some.call(famSel.options, function (o) { return o.value === 'grouping'; }), 'family selector has grouping option');
      var d = window.EVSE_GROUPING.build({ family: 'grouping' });
      T(d.devices.length > 100, 'build devices', d.devices.length);
      T(d.sheets.length === 5, 'five sheets (no ring)', d.sheets.length);
      var byId = {}; d.devices.forEach(function (x) { byId[x.id] = x; });
      var bad = 0;
      d.nets.forEach(function (n) { [n.a, n.b].forEach(function (ep) { var dv = byId[ep.d]; if (!dv || !(dv.sym.pins || []).some(function (p) { return String(p.n) === String(ep.p); })) bad++; }); });
      T(bad === 0, 'netlist endpoint integrity', 'bad=' + bad);
      // default KG = 16 (G1:2 + G2:14)
      var kg = d.devices.filter(function (x) { return /^KG/.test(x.id); });
      T(kg.length === 16, 'default KG contactors = 16', kg.length);
      T(!!byId['KG1P'] && !!byId['KG2.7P'], 'G1 whole-group KG1 + G2 subgroup KG2.7');
      // configurable: split G1 into 5 subgroups of 2 -> KG1.1..5
      var d2 = window.EVSE_GROUPING.build({ family: 'grouping', g1Mod: 10, g1Sub: 2 });
      var kg1 = d2.devices.filter(function (x) { return /^KG1/.test(x.id); });
      T(kg1.length === 10, 'g1Sub=2 -> G1 has 5 subgroup KG pairs (10)', kg1.length);
      T(!!d2.devices.find(function (x) { return x.id === 'KG1.5P'; }), 'KG1.5 exists when split');
      // swap guns
      var d3 = window.EVSE_GROUPING.build({ family: 'grouping', g1Gun: 2, g2Gun: 1 });
      T(d3.devices.length > 100, 'swap guns builds', d3.devices.length);
      // no ring contactors
      T(!byId['S1a'] && !byId['T23'] && !byId['T41'], 'no ring S/T contactors');
      // UI switch
      if (famSel) {
        famSel.value = 'grouping';
        famSel.dispatchEvent(new Event('change', { bubbles: true }));
        T(famSel.value === 'grouping', 'UI switch to grouping', famSel.value);
        var keys = Array.prototype.map.call(document.querySelectorAll('#fields [data-k]'), function (e) { return e.getAttribute('data-k'); });
        T(keys.indexOf('g1Mod') >= 0 && keys.indexOf('g1Sub') >= 0 && keys.indexOf('g2Gun') >= 0, 'grouping config fields rendered', keys.join(','));
      }
      // render symbols
      var real = d.devices.filter(function (x) { return !x.xref && x.sym; });
      var okDraw = 0;
      real.slice(0, 40).forEach(function (x) { if (window.EVSE_RENDER.devSVG(x, {}).indexOf('data-k="dev"') >= 0) okDraw++; });
      T(okDraw >= 30, 'device symbols render', okDraw + '/40');
      d.map = {}; d.devices.forEach(function (x) { d.map[x.id] = x; });
      d.wires = []; d.hops = []; d.junctions = []; d.boxes = [];
      d.params = d.params || { name: 'test', std: 'GB' }; d.status = d.status || 'CONCEPT_DRAFT';
      d.audit = { blocking: [], stats: { pins: 0, segs: 0, hops: 0, junc: 0 } };
      d.sheets.forEach(function (s) { s.frame = { x: 0, y: 0, w: 3000, h: 3000 }; });
      var svg = window.EVSE_RENDER.fullSVG(d, 3, {});
      T(svg.indexOf('<svg') === 0 && svg.indexOf('data-k="dev"') > 0, 'DCDC sheet renders SVG', svg.length + ' bytes');
    } catch (e) { T(false, 'EXCEPTION', e && e.message); }
    var out = window.__GP_RESULTS;
    document.getElementById('gpout').textContent = out.join('\\n');
    document.title = 'GPRESULT ' + out.filter(function (s) { return s.indexOf('FAIL') === 0; }).length + '/' + out.length;
  }, 400);
});
</script>
<div id="gpout" style="white-space:pre;font-family:monospace;font-size:12px"></div>
`;
const out = html.replace('</body>', TEST + '\n</body>');
if (out === html) throw new Error('inject failed');
fs.writeFileSync(path.join(ROOT, '_grouping_test.html'), out);
console.log('written _grouping_test.html (' + out.length + ' bytes)');