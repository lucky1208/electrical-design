/* 生成带自检脚本的临时页面（复用真实 index.html 的加载顺序） */
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const TEST = `
<script>
window.__V16_RESULTS = [];
function T(cond, label, extra) { window.__V16_RESULTS.push((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); }
window.addEventListener('load', function () {
  setTimeout(function () {
    try {
      var C = window.EVSE_CORE;
      var boxSym = C.makeBox({ w: 90, minH: 60, title: '测试框', left: [{ n: '1', name: 'IN', k: 'DC', t: 'in' }], right: [{ n: '2', name: 'OUT', k: 'DC', t: 'out' }] });
      var swSym = C.makeBox({ w: 30, minH: 60, body: 'switch_no', title: '', top: [{ n: '1', name: '1', k: 'DC', t: 'in' }], bottom: [{ n: '2', name: '2', k: 'DC', t: 'out' }] });
      var prj = {
        app: 'evse-schematic-project', v: 1,
        D: {
          version: 'test', status: 'CONCEPT_DRAFT—PROFESSIONAL_REVIEW_REQUIRED',
          params: { family: 'evse', name: 'V16 TEST', std: 'gb', kw: 120, guns: 2, gunA: 250, moduleKw: 40, ess: false, essKwh: 100, essClusters: 1, coupling: 'dc' },
          sheets: [{ no: 1, id: 'S1', title: 'TEST', frame: { x: 60, y: 60, w: 1200, h: 800 } }],
          devices: [
            { id: 'A', sheet: 1, tag: 'A1', name: 'boxdev', spec: '90x60', sym: boxSym, x: 200, y: 200, electrical: C.normalizeElectrical({}) },
            { id: 'B', sheet: 1, tag: 'Q1', name: 'swdev', spec: '30x60', sym: swSym, x: 500, y: 200, electrical: C.normalizeElectrical({}) }
          ],
          nets: [{ id: 'N1', name: 'A-OUT-B-IN', cls: 'DC', a: { d: 'A', p: '2' }, b: { d: 'B', p: '1' } }],
          wires: [{ id: 'W-N1', net: 'N1', cls: 'DC', name: 'A-OUT-B-IN', sheet: 1, pts: [[300, 230], [330, 230], [330, 170], [500, 170], [500, 190]], a: { d: 'A', p: '2', x: 300, y: 230, d: 'E' }, b: { d: 'B', p: '1', x: 515, y: 190, d: 'N' }, via: 'manual' }],
          junctions: [], boxes: [], hops: []
        }
      };
      window.__EVSE_LOAD(JSON.stringify(prj));
      var D = window.__EVSE_D();
      T(!!D, 'load project', 'devices=' + (D && D.devices.length));
      T(D.devices.length === 2, 'init 2 devices');
      T(D.nets.length === 1 && D.wires.length === 1, 'init 1 net 1 wire');

      window.__EVSE_SELECT('A');
      window.__EVSE_COPY();
      window.__EVSE_PASTE(400, 400);
      T(D.devices.length === 3, 'copy+paste single: 2->3', 'now=' + D.devices.length);
      var pasted = D.devices[D.devices.length - 1];
      T(pasted && pasted.id !== 'A', 'pasted id unique', pasted && pasted.id);
      T(pasted && pasted.tag !== 'A1', 'pasted tag incremented', pasted && pasted.tag);
      T(pasted && Math.abs(pasted.x - 400) < 2 && Math.abs(pasted.y - 400) < 2, 'pasted at coords', pasted && (pasted.x + ',' + pasted.y));
      T(pasted && pasted.sym && pasted.sym.w === 90 && pasted.sym.draw.length > 0, 'pasted symbol intact', pasted && pasted.sym.draw.length);

      window.__EVSE_SELECT_ALL();
      var n0 = D.devices.length, net0 = D.nets.length, w0 = D.wires.length;
      window.__EVSE_COPY();
      window.__EVSE_PASTE(700, 500);
      T(D.devices.length === n0 * 2, 'select-all copy doubles devices', n0 + '->' + D.devices.length);
      T(D.nets.length > net0, 'internal nets copied', net0 + '->' + D.nets.length);
      T(D.wires.length > w0, 'new wires auto-routed', w0 + '->' + D.wires.length);
      var ids = {}, dupId = 0, tags = {}, dupTag = 0;
      D.devices.forEach(function (d) { if (ids[d.id]) dupId++; ids[d.id] = 1; if (tags[d.tag]) dupTag++; tags[d.tag] = 1; });
      T(dupId === 0, 'no duplicate ids', 'dup=' + dupId);
      T(dupTag === 0, 'no duplicate tags', 'dup=' + dupTag);

      var n1 = D.devices.length;
      window.__EVSE_SELECT(D.devices[0].id);
      window.__EVSE_DUP();
      T(D.devices.length === n1 + 1, 'duplicate +1', n1 + '->' + D.devices.length);

      window.__EVSE_UNDO();
      T(D.devices.length === n1, 'undo restores device count', n1 + ' vs ' + D.devices.length);
      window.__EVSE_REDO();
      T(D.devices.length === n1 + 1, 'redo re-applies duplicate', (n1 + 1) + ' vs ' + D.devices.length);
      window.__EVSE_UNDO();
      /* 删除后撤销：器件与连线都要回来 */
      var delId = D.devices[0].id, nBefore = D.devices.length, wBefore = D.wires.length;
      window.__EVSE_SELECT(delId);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      T(D.devices.length === nBefore - 1, 'Delete removes device', nBefore + '->' + D.devices.length);
      window.__EVSE_UNDO();
      T(D.devices.length === nBefore, 'undo restores deleted device', D.devices.length + ' vs ' + nBefore);
      T(D.wires.length === wBefore, 'undo restores its wires', D.wires.length + ' vs ' + wBefore);

      var svg = document.querySelector('svg');
      var devG = svg && svg.querySelector('[data-k="dev"][data-id="B"]');
      T(!!devG, 'borderless switch rendered');
      if (devG) {
        var solid = 0, rs = devG.querySelectorAll('rect');
        for (var i = 0; i < rs.length; i++) {
          var r = rs[i], x = +r.getAttribute('x'), y = +r.getAttribute('y'), w = +r.getAttribute('width'), h = +r.getAttribute('height');
          if (x === 0 && y === 0 && Math.abs(w - 30) < 0.5 && Math.abs(h - 60) < 0.5) solid++;
        }
        T(solid === 0, 'no 30x60 border rect', 'found=' + solid);
        T(devG.querySelectorAll('line').length >= 2, 'electrical drawing lines present', 'lines=' + devG.querySelectorAll('line').length);
        T(!!devG.querySelector('circle[data-k="pin"]'), 'pins hit-testable');
      }
      /* 自定义元器件全流程：打开对话框 → 选无边框开关外形 → 改引脚边 → 保存 → 校验 spec 与符号 */
      window.__CUSTOM_NEW();
      T(document.getElementById('compDlg').style.display === 'block', 'custom dialog opens');
      document.getElementById('cdTag').value = 'Q';
      document.getElementById('cdName').value = '测试开关';
      document.getElementById('cdTitle').value = '';
      document.getElementById('cdBody').value = 'switch_no';
      document.getElementById('cdBody').onchange();
      T(+document.getElementById('cdW').value === 40, 'switch preset suggests narrow width', 'w=' + document.getElementById('cdW').value);
      var rows = document.querySelectorAll('#cdPins div[data-i]');
      if (rows.length >= 2) {
        rows[0].querySelector('.cd-side').value = 'top'; rows[0].querySelector('.cd-side').onchange();
        rows[1].querySelector('.cd-side').value = 'bottom'; rows[1].querySelector('.cd-side').onchange();
      }
      document.getElementById('cdShapes').value = 'L 0 0 0 20' + String.fromCharCode(10) + 'CF 20 20 2';
      document.getElementById('cdShapes').oninput();
      T((document.getElementById('cdShapesMsg').textContent || '').indexOf('✔') === 0, 'custom primitives parsed', document.getElementById('cdShapesMsg').textContent);
      var prevSvg = document.getElementById('cdPreview').querySelector('svg');
      T(!!prevSvg && prevSvg.innerHTML.indexOf('<circle') > 0, 'preview draws custom primitives');
      document.getElementById('cdOK').onclick();
      var saved = JSON.parse(localStorage.getItem('evse.customLib') || '[]');
      T(saved.length >= 1, 'custom component saved', 'n=' + saved.length);
      var sp = saved[saved.length - 1];
      T(sp && sp.body === 'switch_no', 'saved body = switch_no', sp && sp.body);
      T(sp && sp.title === '', 'borderless keeps empty in-box title', JSON.stringify(sp && sp.title));
      T(sp && sp.shapes && sp.shapes.length === 2, 'saved custom shapes', sp && sp.shapes && sp.shapes.length);
      var spSym = C.makeBox(sp);
      var hasBox = spSym.draw.some(function (pr) { return pr[0] === 'R' && pr[1] === 0 && pr[2] === 0 && Math.abs(pr[3] - spSym.w) < 0.01 && Math.abs(pr[4] - spSym.h) < 0.01; });
      T(!hasBox, 'saved custom symbol has no bounding frame');
      T(spSym.draw.length >= 5, 'saved custom symbol keeps electrical drawing + custom prims', 'prims=' + spSym.draw.length);
      T(spSym.pins.length === 2 && spSym.pins[0].d === 'N' && spSym.pins[1].d === 'S', 'pins on top/bottom', spSym.pins.map(function (p) { return p.d; }).join('/'));
      document.getElementById('cdCancel').onclick();
      try { localStorage.removeItem('evse.customLib'); } catch (e) {}

      var dlg = document.getElementById('compDlg');
      T(!!document.getElementById('cdBody'), 'shape selector exists in dialog');
      T(document.getElementById('cdBody') && document.getElementById('cdBody').options.length >= 15, 'shape options >=15', document.getElementById('cdBody') && document.getElementById('cdBody').options.length);
      T(!!document.getElementById('cdShapes'), 'custom primitive textarea exists');
      T(!!document.getElementById('bCopy') && !!document.getElementById('bPaste') && !!document.getElementById('bDup'), 'edit ribbon buttons exist');

      /* ===== V16b：接触器触头画法 ===== */
      window.__CUSTOM_NEW();
      var applied = window.__CUSTOM_APPLY_AI({
        name: '交流接触器 KM', tag: 'KM', title: '接触器', body: 'rect', closed: false,
        pins: [
          { n: '1', name: '1', k: 'AC', t: 'in', side: 'left' }, { n: '2', name: '2', k: 'AC', t: 'out', side: 'left' },
          { n: '3', name: '3', k: 'AC', t: 'in', side: 'left' }, { n: '4', name: '4', k: 'AC', t: 'out', side: 'left' },
          { n: '5', name: '5', k: 'AC', t: 'in', side: 'left' }, { n: '6', name: '6', k: 'AC', t: 'out', side: 'left' },
          { n: 'A1', name: 'A1', k: 'CTL', t: 'in', side: 'left' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in', side: 'left' }
        ]
      });
      T(applied.body === 'contactor', 'AI contactor -> blade body', applied.body);
      T(document.getElementById('cdBody').value === 'contactor', 'body select switched to contactor');
      T(document.getElementById('cdClosed').value === 'open', 'default state = open (NO)');
      document.getElementById('cdOK').onclick();
      var saved2 = JSON.parse(localStorage.getItem('evse.customLib') || '[]');
      var csp = saved2[saved2.length - 1];
      T(csp && csp.body === 'contactor', 'saved contactor body', csp && csp.body);
      var csym = C.makeBox(csp);
      var cf = 0, hasDashed = false, hasBox = false;
      csym.draw.forEach(function (pr) {
        if (pr[0] === 'CF') cf++;
        if (pr[0] === 'D') hasDashed = true;
        if (pr[0] === 'R' && pr[1] === 0 && pr[2] === 0 && Math.abs(pr[3] - csym.w) < 0.01 && Math.abs(pr[4] - csym.h) < 0.01) hasBox = true;
      });
      T(cf === 6, 'contactor draws 6 contact dots (3 poles)', 'cf=' + cf);
      T(hasDashed, 'contactor has mechanical link dashed line');
      T(!hasBox, 'contactor has NO bounding box');
      var openSym = C.makeBox(Object.assign({}, csp, { closed: false }));
      var closedSym = C.makeBox(Object.assign({}, csp, { closed: true }));
      var angled = function (s) { return s.draw.some(function (p) { return p[0] === 'L' && Math.abs(p[1] - p[3]) > 2 && Math.abs(p[2] - p[4]) > 2; }); };
      T(angled(openSym) && !angled(closedSym), 'open = angled blade, closed = straight blade');
      T(JSON.stringify(openSym.draw) !== JSON.stringify(closedSym.draw), 'open/closed render differently');
      /* 3 极 + 线圈引脚 → 线圈方块 */
      var sym3 = C.makeBox({ w: 96, minH: 70, body: 'contactor3', closed: false,
        top: [{ n: '1', name: '1', k: 'AC', t: 'in' }, { n: '3', name: '3', k: 'AC', t: 'in' }, { n: '5', name: '5', k: 'AC', t: 'in' }],
        bottom: [{ n: '2', name: '2', k: 'AC', t: 'out' }, { n: '4', name: '4', k: 'AC', t: 'out' }, { n: '6', name: '6', k: 'AC', t: 'out' }],
        left: [{ n: 'A1', name: 'A1', k: 'CTL', t: 'in' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in' }] });
      T(sym3.draw.filter(function (p) { return p[0] === 'CF'; }).length === 6, '3-pole contactor has 6 contacts');
      T(sym3.draw.some(function (p) { return p[0] === 'R' && p[3] < 30; }), '3-pole contactor draws coil box (A1/A2 present)');
      /* 旧件归一化：历史上保存成方框的接触器 */
      var legacy = { tag: 'KM', name: '交流接触器', title: '', body: 'rect', w: 120, minH: 56,
        left: [{ n: '1', name: '1', k: 'AC', t: 'in' }, { n: '2', name: '2', k: 'AC', t: 'out' }], right: [], top: [], bottom: [] };
      var norm = window.__CUSTOM_NORM(legacy);
      T(norm.body === 'contactor', 'legacy boxed contactor normalized', norm.body);
      T((norm.dir === 'h' ? ((norm.left || []).length === 1 && (norm.right || []).length === 1) : ((norm.top || []).length === 1 && (norm.bottom || []).length === 1)),
        'legacy pins remapped along dir=' + norm.dir);
      T(norm.w !== 120 && norm.w >= 40, 'legacy width recomputed from poles', String(norm.w));

      /* ===== V16c：横向接触器（左进右出）===== */
      var H = (function () {
        var sp = { w: 110, minH: 76, body: 'contactor3', dir: 'h', closed: false, title: '',
          left: [{ n: '1', name: '1', k: 'AC', t: 'in' }, { n: '3', name: '3', k: 'AC', t: 'in' }, { n: '5', name: '5', k: 'AC', t: 'in' }],
          right: [{ n: '2', name: '2', k: 'AC', t: 'out' }, { n: '4', name: '4', k: 'AC', t: 'out' }, { n: '6', name: '6', k: 'AC', t: 'out' }],
          bottom: [{ n: 'A1', name: 'A1', k: 'CTL', t: 'in' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in' }] };
        return C.makeBox(sp);
      })();
      T(H.dir === 'h', 'horizontal contactor dir=h', H.dir);
      T(H.draw.filter(function (p) { return p[0] === 'CF'; }).length === 6, 'h: 6 contact dots');
      var hAngled = H.draw.filter(function (p) { return p[0] === 'L' && Math.abs(p[1] - p[3]) > 2 && Math.abs(p[2] - p[4]) > 2; }).length;
      T(hAngled === 3, 'h open: 3 angled blades', 'angled=' + hAngled);
      var Hc = C.makeBox(Object.assign({}, { w: 110, minH: 76, body: 'contactor3', dir: 'h', closed: true, title: '',
        left: [{ n: '1', name: '1', k: 'AC', t: 'in' }, { n: '3', name: '3', k: 'AC', t: 'in' }, { n: '5', name: '5', k: 'AC', t: 'in' }],
        right: [{ n: '2', name: '2', k: 'AC', t: 'out' }, { n: '4', name: '4', k: 'AC', t: 'out' }, { n: '6', name: '6', k: 'AC', t: 'out' }] }));
      T(Hc.draw.filter(function (p) { return p[0] === 'L' && Math.abs(p[1] - p[3]) > 2 && Math.abs(p[2] - p[4]) > 2; }).length === 0, 'h closed: all blades straight');
      /* 横向时引脚 y 与刀片 y 对齐 */
      var pinYs = H.pins.filter(function (p) { return p.d === 'W'; }).map(function (p) { return p.y; }).sort(function (a, b) { return a - b; });
      var dotYs = H.draw.filter(function (p) { return p[0] === 'CF'; }).map(function (p) { return p[2]; }).sort(function (a, b) { return a - b; });
      var aligned = pinYs.length === 3 && pinYs.every(function (y) { return dotYs.some(function (d) { return Math.abs(d - y) < 0.51; }); });
      T(aligned, 'h: blade contacts align with left pins', JSON.stringify(pinYs));
      /* AI 返回 rect + 左/右引脚 → 自动横置 */
      window.__CUSTOM_NEW();
      var ap2 = window.__CUSTOM_APPLY_AI({
        name: '交流接触器 KM2', tag: 'KM', title: '', body: 'rect', dir: 'h', closed: true,
        pins: [
          { n: '1', name: '1', k: 'AC', t: 'in', side: 'left' }, { n: '2', name: '2', k: 'AC', t: 'out', side: 'right' },
          { n: '3', name: '3', k: 'AC', t: 'in', side: 'left' }, { n: '4', name: '4', k: 'AC', t: 'out', side: 'right' },
          { n: '5', name: '5', k: 'AC', t: 'in', side: 'left' }, { n: '6', name: '6', k: 'AC', t: 'out', side: 'right' },
          { n: 'A1', name: 'A1', k: 'CTL', t: 'in', side: 'bottom' }, { n: 'A2', name: 'A2', k: 'CTL', t: 'in', side: 'bottom' }
        ]
      });
      T(ap2.body === 'contactor' && document.getElementById('cdDir').value === 'h', 'AI contactor auto-horizontal', ap2.body + '/' + document.getElementById('cdDir').value);
      T(document.getElementById('cdClosed').value === 'closed', 'AI closed state applied');

      /* ===== V16c：文字件独立交互 ===== */
      var devA = D.map['A'];
      var lblEls = document.querySelectorAll('[data-k="label"][data-id^="A."]');
      var fields = {};
      for (var li = 0; li < lblEls.length; li++) fields[lblEls[li].getAttribute('data-id')] = 1;
      T(!!fields['A.tag'] && !!fields['A.name'] && !!fields['A.spec'], 'three independent label objects', Object.keys(fields).join(','));
      window.__EVSE_LABEL_SET('A', 'name', { dx: 40, dy: -12, rot: 90 });
      T(devA.lbl && devA.lbl.name && devA.lbl.name.dx === 40 && devA.lbl.name.rot === 90, 'label set dx/rot', JSON.stringify(devA.lbl && devA.lbl.name));
      var svgNow = document.querySelector('svg');
      T(svgNow.innerHTML.indexOf('rotate(90') > 0, 'rotated label rendered with transform');
      T(JSON.stringify(devA.lbl.tag || {}) === '{}', 'other labels unaffected');
      /* 拖动：模拟 pointer 事件 */
      var hostEl = document.getElementById('cv');
      var target = document.querySelector('[data-k="label"][data-id="A.spec"]');
      T(!!target, 'spec label hit area exists');
      var beforeSpec = JSON.stringify(devA.lbl.spec || {});
      if (target && hostEl) {
        var rb = hostEl.getBoundingClientRect();
        var cx = rb.left + 200, cy = rb.top + 200;
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, button: 0 }));
        window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx + 30, clientY: cy + 20 }));
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx + 30, clientY: cy + 20 }));
        T(JSON.stringify(devA.lbl.spec || {}) !== beforeSpec, 'drag moves that label only', JSON.stringify(devA.lbl.spec));
      }
      window.__EVSE_UNDO();
      T(!devA.lbl || !devA.lbl.spec || JSON.stringify(devA.lbl.spec) === beforeSpec, 'undo reverts label move');

      /* ===== V16d：引脚名 / 引脚号文字独立旋转与移动 ===== */
      var pinKeys = ['A.pin.1.name', 'A.pin.1.no', 'A.pin.2.name', 'A.pin.2.no'];
      var pinFound = {};
      pinKeys.forEach(function (k) { if (document.querySelector('[data-k="label"][data-id="' + k + '"]')) pinFound[k] = 1; });
      T(Object.keys(pinFound).length === 4, 'pin name/number labels are clickable objects', Object.keys(pinFound).length + '/4');
      window.__EVSE_LABEL_SET('A', 'pin.1.name', { rot: 90, dx: 6, dy: -4 });
      T(devA.pinLbl && devA.pinLbl['1'] && devA.pinLbl['1'].name && devA.pinLbl['1'].name.rot === 90, 'pin name rotation stored', JSON.stringify(devA.pinLbl && devA.pinLbl['1']));
      var svgP = document.querySelector('svg').innerHTML;
      T(svgP.indexOf('rotate(90') > 0, 'pin name rendered rotated');
      T(!devA.pinLbl['2'] || !devA.pinLbl['2'].name, 'other pin name unaffected');
      /* 拖动引脚号 */
      var targetNo = document.querySelector('[data-k="label"][data-id="A.pin.2.no"]');
      T(!!targetNo, 'pin number hit area exists');
      var host2 = document.getElementById('cv');
      if (targetNo && host2) {
        var rb2 = host2.getBoundingClientRect();
        var cx2 = rb2.left + 260, cy2 = rb2.top + 260;
        targetNo.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx2, clientY: cy2, button: 0 }));
        window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx2 + 25, clientY: cy2 + 15 }));
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx2 + 25, clientY: cy2 + 15 }));
        T(!!(devA.pinLbl && devA.pinLbl['2'] && devA.pinLbl['2'].no), 'pin number drag offsets stored', JSON.stringify(devA.pinLbl && devA.pinLbl['2']));
      }
      window.__EVSE_UNDO();
      T(!devA.pinLbl || !devA.pinLbl['2'] || !devA.pinLbl['2'].no, 'undo reverts pin number move');
    } catch (e) {
      T(false, 'EXCEPTION', e && e.message);
    }
    var out = window.__V16_RESULTS;
    document.getElementById('testout').textContent = out.join('\\n');
    document.title = 'V16RESULT ' + out.filter(function (s) { return s.indexOf('FAIL') === 0; }).length + '/' + out.length;
  }, 400);
});
</script>
<div id="testout" style="white-space:pre;font-family:monospace;font-size:12px"></div>
`;

const out = html.replace('</body>', TEST + '\n</body>');
if (out === html) throw new Error('inject failed: no </body>');
fs.writeFileSync(path.join(ROOT, '_v16_test.html'), out);
console.log('written _v16_test.html (' + out.length + ' bytes)');