/* ============================================================
 * EVSE-SCHEMATIC RENDER v2.0 —— 基元 → SVG（分层，可命中，可编辑）
 *   图层：frame（图框/标题栏/图例/明细表）· wires（走线+跨越半圆）
 *        · devs（器件符号+位号+引脚号）· sel（选中反馈）
 *   每个可选中对象带 data-k / data-id，供编辑器命中测试。
 * ============================================================ */
window.EVSE_RENDER = (function () {
  'use strict';

  const NETC = () => window.EVSE_CORE.NETC;
  const HOP_R = 4.5;
  const TS = {
    title: 'font-size:10px;font-weight:600;fill:#101418',
    dim: 'font-size:7.5px;fill:#5b6472',
    bar: 'font-size:8.5px;font-weight:600;fill:#101418',
    xref: 'font-size:7.6px;fill:#334155',
    pinno: 'font-size:5.6px;fill:#8a93a0',
    pinname: 'font-size:6.8px;fill:#39424f',
    tag: 'font-size:11px;font-weight:700;fill:#0b0f14',
    name: 'font-size:8px;fill:#3c4553',
    spec: 'font-size:7px;fill:#6b7480',
    xrtag: 'font-size:6.5px;font-weight:600;fill:#1e5cc8' /* v2.12: 跨页配对编号 */
  };
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const safeHref = (u) => { try { const x = new URL(String(u || '')); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  /* XSS 防线：拼进 SVG 属性的动态值一律走 esc（字符串）或 num（数值）；
   * path d 只允许坐标/命令字符，其余丢弃。工程导入的恶意 JSON 不能再注入 onload 等事件属性。 */
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  const safePathD = (d) => {
    const s = String(d == null ? '' : d);
    return /^[A-Za-z0-9 ,.\-+eE]*$/.test(s) ? s : '';
  };
  const anch = { m: 'middle', s: 'start', e: 'end' };
  const n2 = (v) => Math.round(v * 100) / 100;

  function primSVG(pr) {
    const t = pr[0];
    if (t === 'L') return '<line x1="' + n2(num(pr[1])) + '" y1="' + n2(num(pr[2])) + '" x2="' + n2(num(pr[3])) + '" y2="' + n2(num(pr[4])) + '" stroke="#101418" stroke-width="' + num(pr[5] || 0.9) + '" stroke-linecap="square"/>';
    if (t === 'D') return '<line x1="' + n2(num(pr[1])) + '" y1="' + n2(num(pr[2])) + '" x2="' + n2(num(pr[3])) + '" y2="' + n2(num(pr[4])) + '" stroke="#101418" stroke-width="0.7" stroke-dasharray="4 3"/>';
    if (t === 'R') return '<rect x="' + n2(num(pr[1])) + '" y="' + n2(num(pr[2])) + '" width="' + n2(num(pr[3])) + '" height="' + n2(num(pr[4])) + '" rx="' + num(pr[5] || 0) + '" fill="#fff" stroke="#101418" stroke-width="1"/>';
    if (t === 'C') return '<circle cx="' + n2(num(pr[1])) + '" cy="' + n2(num(pr[2])) + '" r="' + n2(num(pr[3])) + '" fill="none" stroke="#101418" stroke-width="0.9"/>';
    if (t === 'CF') return '<circle cx="' + n2(num(pr[1])) + '" cy="' + n2(num(pr[2])) + '" r="' + n2(num(pr[3])) + '" fill="#101418"/>';
    if (t === 'A') {
      const a0 = num(pr[4]) * Math.PI / 180, a1 = num(pr[5]) * Math.PI / 180, r = num(pr[3]);
      const x0 = num(pr[1]) + r * Math.cos(a0), y0 = num(pr[2]) + r * Math.sin(a0);
      const x1 = num(pr[1]) + r * Math.cos(a1), y1 = num(pr[2]) + r * Math.sin(a1);
      return '<path d="M ' + n2(x0) + ' ' + n2(y0) + ' A ' + n2(r) + ' ' + n2(r) + ' 0 0 1 ' + n2(x1) + ' ' + n2(y1) + '" fill="none" stroke="#101418" stroke-width="0.9"/>';
    }
    if (t === 'P') return '<path d="' + esc(safePathD(pr[1])) + '" fill="none" stroke="#101418" stroke-width="0.9"/>';
    if (t === 'M') return '<rect x="' + n2(num(pr[1])) + '" y="' + n2(num(pr[2])) + '" width="' + n2(num(pr[3])) + '" height="' + n2(num(pr[4])) + '" fill="#fff" stroke="none"/>';
    if (t === 'T') return '<text x="' + n2(num(pr[1])) + '" y="' + n2(num(pr[2])) + '" text-anchor="' + (anch[pr[5]] || 'start') + '" style="' + (TS[pr[6]] || TS.dim) + '">' + esc(pr[3]) + '</text>';
    return '';
  }

  const OFF = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };

  /* V16d: 通用文字件——任意一段文字都可独立偏移 + 旋转，并带透明命中框便于单独点选 */
  const txtW = function (str, size) {
    let w = 0;
    for (const ch of String(str == null ? '' : str)) w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? size : size * 0.55;
    return w;
  };
  const lblOff = function (node) {
    return { dx: (node && isFinite(node.dx)) ? node.dx : 0, dy: (node && isFinite(node.dy)) ? node.dy : 0, rot: (node && isFinite(node.rot)) ? node.rot : 0 };
  };
  /* devId + key 组成 data-id：tag / name / spec / pin.<脚号>.name / pin.<脚号>.no */
  function labelSVG(devId, key, text, x, y, a, style, size, rot, selKey) {
    const an = anch[a] || 'start';
    const tx = n2(x), ty = n2(y);
    const wid = txtW(text, size) + 4, hh = size + 3;
    const rx = an === 'middle' ? tx - wid / 2 : (an === 'end' ? tx - wid : tx);
    const id = esc(devId + '.' + key);
    const hit = '<rect class="lblhit" data-k="label" data-id="' + id + '" x="' + n2(rx) + '" y="' + n2(ty - size) + '" width="' + n2(wid) + '" height="' + n2(hh) + '" fill="transparent"/>';
    const on = selKey && selKey === (devId + '.' + key);
    const t = '<text class="lbl' + (on ? ' lbldon' : '') + '" data-k="label" data-id="' + id + '" x="' + tx + '" y="' + ty + '" text-anchor="' + an + '" style="' + style + '">' + esc(text) + '</text>';
    return '<g' + (rot ? ' transform="rotate(' + num(rot) + ' ' + tx + ' ' + ty + ')"' : '') + '>' + hit + t + '</g>';
  }

  function devSVG(dv, opts) {    const o = opts || {};
    let s = '<g class="dev" data-k="dev" data-id="' + esc(dv.id) + '" transform="translate(' + n2(num(dv.x)) + ',' + n2(num(dv.y)) + ')">';
    if (dv.rot) s += '<g transform="rotate(' + num(dv.rot) + ',' + n2(num(dv.sym.w) / 2) + ',' + n2(num(dv.sym.h) / 2) + ')">';
    s += '<rect class="devhit" x="-14" y="-14" width="' + (num(dv.sym.w) + 28) + '" height="' + (num(dv.sym.h) + 28) + '" fill="transparent"/>';
    if (!dv.sym.isBus && !dv.sym.isXref && !dv.pwr) s += '<rect x="-8" y="-8" width="' + (num(dv.sym.w) + 16) + '" height="' + (num(dv.sym.h) + 16) + '" fill="none" stroke="#1e5cc8" stroke-width="0.7" stroke-dasharray="4 3" opacity="0.4"/>'; /* V7-PIN3: 蓝色禁布框常显 = 走线/挪动禁入区 */
    dv.sym.draw.forEach(function (pr) { if (pr[7] === 'desc' && !o.devName) return; s += primSVG(pr); });
    dv.sym.pins.forEach(function (p) {
      const v = OFF[p.d] || [1, 0];
      const ext = 0; /* V11b: 外伸腿取消；平齐由框线=pin 线保证 */
      const tx = num(p.x) + v[0] * ext, ty = num(p.y) + v[1] * ext;
      if (p.len) s += '<line x1="' + n2(num(p.x)) + '" y1="' + n2(num(p.y)) + '" x2="' + n2(num(p.x) - v[0] * num(p.len)) + '" y2="' + n2(num(p.y) - v[1] * num(p.len)) + '" stroke="#101418" stroke-width="0.9"/>';
      const conn = o.connPins && o.connPins[dv.id + ':' + p.n];
      /* V11-FLUSH: 外伸腿取消——pin 电气点已与外边框平齐，框线→端子内线由符号自画 */
      s += '<circle class="pin" data-k="pin" data-id="' + esc(dv.id) + '/' + esc(p.n) + '" cx="' + n2(tx) + '" cy="' + n2(ty) + '" r="7" fill="transparent"/>'; /* v2.27: 命中圈加大 */
      if (o.pinName && p.name && dv.sym.nameIn) {
        let ix, iy, a;
        if (p.d === 'N') { ix = p.x; iy = p.y - 27; a = 'm'; }            /* V7-PIN2: 顶部引脚名让开外伸腿 */
        else if (p.d === 'S') { ix = p.x; iy = p.y + 33; a = 'm'; }        /* V7-PIN2: 底部引脚名让开外伸腿 */
        else {
          ix = p.x - v[0] * (p.len + 5); iy = p.y + 2.4;
          a = p.d === 'W' ? 's' : 'e';
        }
        /* V16d: 引脚名可单独拖动/旋转（dv.pinLbl[脚号].name） */
        const pn1 = lblOff(dv.pinLbl && dv.pinLbl[p.n] && dv.pinLbl[p.n].name);
        s += labelSVG(dv.id, 'pin.' + p.n + '.name', p.name, ix + pn1.dx, iy + pn1.dy, a, TS.pinname, 6.8, pn1.rot, o.selLabel);
      }
      if (o.pinNo && p.n) {
        const vert = p.d === 'N' || p.d === 'S';
        const px = vert ? p.x + 4 : p.x + (p.d === 'E' ? 6 : -6);
        const py = p.y + (vert ? (p.d === 'N' ? -3 : 7) : -4);
        const a = vert ? 'start' : (p.d === 'E' ? 'start' : 'end');
        /* V16d: 引脚号可单独拖动/旋转（dv.pinLbl[脚号].no） */
        const pn2 = lblOff(dv.pinLbl && dv.pinLbl[p.n] && dv.pinLbl[p.n].no);
        s += labelSVG(dv.id, 'pin.' + p.n + '.no', p.n, px + pn2.dx, py + pn2.dy, a, TS.pinno, 5.6, pn2.rot, o.selLabel);
      }
    });
    /* V16c/d: 位号 / 名称 / 规格三段文字各自独立——独立偏移（dv.lbl[field]）+ 独立旋转 */
    if (dv.sym.tagAt) {
      const legacy = dv.tagOff || { dx: 0, dy: 0 };
      const base = { x: dv.sym.tagAt.x + legacy.dx, y: dv.sym.tagAt.y + legacy.dy, a: dv.sym.tagAt.a };
      const below = base.a === 'e' ? -4 : 0;
      const fields = [];
      if (dv.tag) fields.push({ f: 'tag', text: dv.tag, x: base.x, y: base.y, style: 'tag', size: 11 });
      if (o.devName) {
        fields.push({ f: 'name', text: dv.name, x: base.x + below, y: base.y + 10, style: 'name', size: 8 });
        if (dv.spec) fields.push({ f: 'spec', text: dv.spec, x: base.x + below, y: base.y + 19, style: 'spec', size: 7 });
      }
      fields.forEach(function (fd) {
        const L = lblOff(dv.lbl && dv.lbl[fd.f]);
        s += labelSVG(dv.id, fd.f, fd.text, fd.x + L.dx, fd.y + L.dy, base.a, TS[fd.style], fd.size, L.rot, o.selLabel);
      });
    }
    if (dv.rot) s += '</g>';
    s += '</g>';
    return s;
  }

  /* 符号内嵌描述文字（标题/副标题）——默认隐藏，选中时叠加显示。 */
  function descSVG(dv, scale) {
    const sc = Number(scale) || 1;
    if (!dv || !dv.sym) return '';
    let out = '';
    (dv.sym.draw || []).forEach(function (pr) {
      if (pr[0] !== 'T' || pr[7] !== 'desc') return;
      const size = (Number(pr[4]) || 7.5) * sc;
      const style = (TS[pr[6]] || TS.dim).replace(/font-size:[\d.]+px/, 'font-size:' + size + 'px');
      out += '<text x="' + n2(num(pr[1])) + '" y="' + n2(num(pr[2])) + '" text-anchor="' + (anch[pr[5]] || 'start') + '" style="' + style + '">' + esc(pr[3]) + '</text>';
    });
    return out;
  }

  /* 走线：把 hop 烘进 path（半圆跨越），另出透明命中线段。
   * AUDIT-FIX: 水平段上的跨越（horiz:true，T-split 让位与穿引脚电点）此前被
   * `if (!vert) return false` 整体丢弃——审计 C03 通过但 SVG 仍是裸交叉。
   * 现在横竖段都按几何匹配绘制半圆。 */
  function wirePath(w, hops) {
    const pts = w.pts;
    let d = '';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (i === 0) d += 'M ' + n2(a[0]) + ' ' + n2(a[1]) + ' ';
      const vert = Math.abs(a[0] - b[0]) < 0.01;
      const hs = (hops || []).filter(function (h) {
        if (vert) {
          if (Math.abs(h.x - a[0]) > 0.6) return false;
          return h.y > Math.min(a[1], b[1]) + 1 && h.y < Math.max(a[1], b[1]) - 1;
        }
        if (Math.abs(h.y - a[1]) > 0.6) return false;
        return h.x > Math.min(a[0], b[0]) + 1 && h.x < Math.max(a[0], b[0]) - 1;
      }).sort(function (m, n) {
        return vert ? (b[1] > a[1] ? 1 : -1) * (m.y - n.y) : (b[0] > a[0] ? 1 : -1) * (m.x - n.x);
      });
      if (vert) {
        const down = b[1] > a[1];
        hs.forEach(function (h) {
          const y0 = down ? h.y - HOP_R : h.y + HOP_R, y1 = down ? h.y + HOP_R : h.y - HOP_R;
          d += 'L ' + n2(a[0]) + ' ' + n2(y0) + ' A ' + HOP_R + ' ' + HOP_R + ' 0 0 ' + (down ? 1 : 0) + ' ' + n2(a[0]) + ' ' + n2(y1) + ' ';
        });
      } else {
        const right = b[0] > a[0];
        hs.forEach(function (h) {
          const x0 = right ? h.x - HOP_R : h.x + HOP_R, x1 = right ? h.x + HOP_R : h.x - HOP_R;
          d += 'L ' + n2(x0) + ' ' + n2(a[1]) + ' A ' + HOP_R + ' ' + HOP_R + ' 0 0 ' + (right ? 0 : 1) + ' ' + n2(x1) + ' ' + n2(a[1]) + ' ';
        });
      }
      d += 'L ' + n2(b[0]) + ' ' + n2(b[1]) + ' ';
    }
    return d;
  }

  function wiresSVG(design, no, opts) {
    const o = opts || {}, C = NETC();
    const hopsBy = {};
    (design.hops || []).forEach(function (h) { (hopsBy[h.w] = hopsBy[h.w] || []).push(h); });
    let s = '';
    design.wires.forEach(function (w) {
      if (w.sheet !== no) return;
      if (o.layers && o.layers[w.cls] === false) return;
      const c = C[w.cls] || C.CTL;
      const hi = o.hiNet === w.net || (o.selWires && o.selWires[w.id]);
      s += '<path data-k="wireview" data-cls="' + esc(w.cls) + '" data-id="' + esc(w.id) + '" d="' + esc(wirePath(w, hopsBy[w.id])) + '" fill="none" stroke="' + (hi ? '#0ea5e9' : c.color) + '" stroke-width="' + (hi ? c.w + 1.6 : c.w) + '" stroke-linejoin="round" stroke-linecap="round"/>';
    });
    design.wires.forEach(function (w) {
      if (w.sheet !== no) return;
      if (o.layers && o.layers[w.cls] === false) return;
      window.EVSE_GEO.segsOf(w.pts).forEach(function (sg, i) {
        s += '<line class="whit" data-k="wire" data-id="' + esc(w.id) + '" data-seg="' + i + '" x1="' + n2(num(sg.x1)) + '" y1="' + n2(num(sg.y1)) + '" x2="' + n2(num(sg.x2)) + '" y2="' + n2(num(sg.y2)) + '" stroke="transparent" stroke-width="7"/>';
      });
    });
    /* AUDIT-PRO: 未布线网络在图上以红色虚线占位并标注——绝不允许静默断路。
     * 源器件所在页绘制；跨页对端不在本页时画短引出线。 */
    if (o.showUnrouted !== false) {
      const _routed = {};
      (design.wires || []).forEach(function (w) { _routed[w.net] = 1; });
      const _dm = {}; (design.devices || []).forEach(function (d) { _dm[d.id] = d; }); /* FIX-2026-12: 导入的不完整工程可能缺 devices/nets，不应抛异常 */
      (design.nets || []).forEach(function (n) {
        if (_routed[n.id] || n.byLabel) return;
        const da = _dm[n.a.d], db = _dm[n.b.d];
        if (!da || !db || da.x == null) return;
        if (da.sheet !== no) return;
        const A = window.EVSE_GEO.pinAbs(_dm, n.a);
        if (!A) return;
        const B = (db.sheet === no && db.x != null) ? window.EVSE_GEO.pinAbs(_dm, n.b) : null;
        const bx = B ? B.x : A.x + 34, by = B ? B.y : A.y;
        s += '<line x1="' + n2(A.x) + '" y1="' + n2(A.y) + '" x2="' + n2(bx) + '" y2="' + n2(by) + '" stroke="#dc2626" stroke-width="1.4" stroke-dasharray="6 4"/>';
        s += '<text x="' + n2((A.x + bx) / 2) + '" y="' + n2((A.y + by) / 2 - 3) + '" font-size="7" fill="#dc2626" text-anchor="middle">未布线 ' + esc(n.id) + '</text>';
      });
    }
    /* 阶段1：网络标号——控制/通信/辅助/安全类网络以信号名标注引脚端点，不画长线（专业控制回路表达） */
    if (o.netLabels !== false && (design.nets || []).some(function (n) { return n.byLabel; })) {
      const _dm = {}; (design.devices || []).forEach(function (d) { _dm[d.id] = d; }); /* FIX-2026-12: 导入的不完整工程可能缺 devices/nets，不应抛异常 */
      (design.nets || []).forEach(function (n) {
        if (!n.byLabel) return;
        const da = _dm[n.a.d]; if (!da || da.sheet !== no) return;
        const label = '=' + String(n.name || n.id).replace(/^N0*/, '');
        const col = (C[n.cls] || C.CTL).color;
        [[n.a, _dm[n.a.d]], [n.b, _dm[n.b.d]]].forEach(function (pair) {
          const ep = pair[0], dv = pair[1];
          if (!dv || dv.x == null) return;
          const q = (dv.sym.pins || []).filter(function (x) { return String(x.n) === String(ep.p); })[0] || null;
          const A = window.EVSE_GEO.pinAbs(_dm, ep); if (!A) return;
          const dir = q ? q.d : 'E';
          const off = ({ N: [0, -12], S: [0, 15], W: [-10, 3], E: [10, 3] })[dir] || [10, 3];
          const anchor = dir === 'W' ? 'end' : 'start';
          s += '<text class="netlbl" x="' + n2(A.x + off[0]) + '" y="' + n2(A.y + off[1]) + '" font-size="6" fill="' + col + '" text-anchor="' + anchor + '" opacity="0.9">' + esc(label) + '</text>';
        });
      });
    }
    (design.junctions || []).forEach(function (j, i) {
      s += (j.sheet !== no) ? '' : '<circle class="junc" data-k="junc" data-id="J' + i + '" cx="' + n2(j.x) + '" cy="' + n2(j.y) + '" r="2.6" fill="#101418"/>'
        + '<circle class="junchit" data-k="junc" data-id="J' + i + '" cx="' + n2(j.x) + '" cy="' + n2(j.y) + '" r="8" fill="transparent" style="cursor:move"/>';
    });
    /* AUDIT-PRO: 线号标注（工程出图要素）——每条网络在最长的直线段中点标唯一线号(=网络号)，
     * 与网表 JSON 一一对应，供施工/查线。o.wireNo 开启时渲染。 */
    if (o.wireNo) {
      design.wires.forEach(function (w) {
        if (w.sheet !== no) return;
        if (o.layers && o.layers[w.cls] === false) return;
        const segs = window.EVSE_GEO.segsOf(w.pts);
        if (!segs.length) return;
        let best = null, bl = 0;
        segs.forEach(function (sg) { const L = Math.hypot(sg.x2 - sg.x1, sg.y2 - sg.y1); if (L > bl) { bl = L; best = sg; } });
        if (!best || bl < 34) return;
        const mx = (best.x1 + best.x2) / 2, my = (best.y1 + best.y2) / 2;
        const horiz = Math.abs(best.x2 - best.x1) >= Math.abs(best.y2 - best.y1);
        const label = String(w.net || w.id).replace(/^N0*/, '');
        const ty = horiz ? my - 3.5 : my;
        s += '<text class="wireno" x="' + n2(mx) + '" y="' + n2(ty) + '" font-size="6.5" fill="#6a7482" text-anchor="middle"' + (horiz ? '' : ' transform="rotate(-90 ' + n2(mx) + ' ' + n2(ty) + ')"') + '>' + esc(label) + '</text>';
      });
    }
    return s;
  }

  /* ---------- 图框 / 标题栏 / 图例 / 明细表 ---------- */
  function frameSVG(design, no, opts) {
    const sh = design.sheets.filter(function (s) { return s.no === no; })[0];
    const FR = sh.frame || {};
    const F = { x: num(FR.x), y: num(FR.y), w: num(FR.w), h: num(FR.h) };
    const C = NETC();
    let s = '<rect x="0" y="0" width="' + (F.w + 120) + '" height="' + (F.h + 120) + '" fill="#ffffff"/>';
    s += '<rect x="' + F.x + '" y="' + F.y + '" width="' + F.w + '" height="' + F.h + '" fill="none" stroke="#101418" stroke-width="2.4"/>';
    s += '<rect x="' + (F.x + 14) + '" y="' + (F.y + 14) + '" width="' + (F.w - 28) + '" height="' + (F.h - 28) + '" fill="none" stroke="#101418" stroke-width="0.8"/>';
    /* AUDIT-PRO: 未完成连接横幅（工程图不得静默断路；红字+红框，醒目） */
    (function () {
      const unr = (design.nets || []).filter(function (n) {
        const routed = (design.wires || []).some(function (w) { return w.net === n.id; });
        if (routed || n.byLabel) return false; /* FIX-2026-12: 网络标号连接（byLabel）无线是设计行为，不是"未完成连接"——旧版横幅把它们全算成断路，与第 202 行红虚线口径不一致 */
        const da = (design.devices || []).filter(function (d) { return d.id === n.a.d; })[0];
        return da && da.sheet === no;
      }).length;
      if (unr > 0) {
        s += '<rect x="' + (F.x + 30) + '" y="' + (F.y + 22) + '" width="520" height="28" fill="#fee2e2" stroke="#dc2626" stroke-width="1.4"/>';
        s += '<text x="' + (F.x + 42) + '" y="' + (F.y + 42) + '" style="font-size:15px;font-weight:700;fill:#dc2626">⚠ 本页未完成连接 ' + unr + ' 条（红色虚线）—— 非工程交付状态</text>';
      }
    })();
    /* 分区标尺 A/B/C… 1/2/3… */
    const cols = Math.floor((F.w - 28) / 200), rows = Math.floor((F.h - 28) / 200);
    for (let i = 1; i < cols; i++) {
      const x = F.x + 14 + i * 200;
      s += '<line x1="' + x + '" y1="' + F.y + '" x2="' + x + '" y2="' + (F.y + 14) + '" stroke="#101418" stroke-width="0.8"/>';
      s += '<line x1="' + x + '" y1="' + (F.y + F.h - 14) + '" x2="' + x + '" y2="' + (F.y + F.h) + '" stroke="#101418" stroke-width="0.8"/>';
      s += '<text x="' + (x - 100) + '" y="' + (F.y + 11) + '" text-anchor="middle" style="' + TS.dim + '">' + i + '</text>';
    }
    for (let i = 1; i < rows; i++) {
      const y = F.y + 14 + i * 200;
      s += '<line x1="' + F.x + '" y1="' + y + '" x2="' + (F.x + 14) + '" y2="' + y + '" stroke="#101418" stroke-width="0.8"/>';
      s += '<text x="' + (F.x + 7) + '" y="' + (y - 92) + '" text-anchor="middle" style="' + TS.dim + '">' + String.fromCharCode(64 + i) + '</text>';
    }
    /* 标题栏（按打印比例缩放，使打印后标题物理尺寸与字高恒定） */
    const ts = Number(sh.textScale) || 1;
    const TW = 560 * ts, TH = 175 * ts, tx = F.x + F.w - 14 - TW, ty = F.y + F.h - 14 - TH;
    s += '<rect x="' + tx + '" y="' + ty + '" width="' + TW + '" height="' + TH + '" fill="#fff" stroke="#101418" stroke-width="' + (1.6 * ts) + '"/>';
    const tb = (design.params && design.params.tb) || {}; /* V13: 自定义标题栏（新建图纸对话框写入）；无则保持生成方案原样 */
    const rowsT = [
      ['项目', design.params.name, '图号', tb.dwgNo || ('EVSE-CONCEPT-10' + no)],
      ['图名', sh.title.split('·')[0].trim(), '页次', no + ' / ' + design.sheets.length],
      ['标准', tb.std || (design.params.std === 'gb' ? 'GB/T 20234.3 · GB/T 27930' : 'IEC 62196-3 · DIN 70121'), '图幅', (sh.iso || 'A3') + ' 1:' + (sh.scale || 1)],
      ['版本', tb.ver || 'P01', '打印字高', (sh.printTagMM == null ? '—' : sh.printTagMM + 'mm')],
      ['编制', tb.author || 'AUTO_GENERATED', '校核', tb.checker || 'UNASSIGNED'],
      ['批准', tb.approver || 'UNASSIGNED', '状态', tb.status || 'CONCEPT_DRAFT']
    ];
    const td = 'font-size:' + (7.5 * ts) + 'px;fill:#5b6472';
    const tt = 'font-size:' + (10 * ts) + 'px;font-weight:600;fill:#101418';
    rowsT.forEach(function (r, i) {
      const y = ty + (26 + i * 25) * ts;
      s += '<line x1="' + tx + '" y1="' + (y - 18 * ts) + '" x2="' + (tx + TW) + '" y2="' + (y - 18 * ts) + '" stroke="#101418" stroke-width="' + (0.6 * ts) + '"/>';
      s += '<text x="' + (tx + 8 * ts) + '" y="' + y + '" style="' + td + '">' + esc(r[0]) + '</text>';
      s += '<text x="' + (tx + 62 * ts) + '" y="' + y + '" style="' + tt + '">' + esc(r[1]) + '</text>';
      s += '<text x="' + (tx + 330 * ts) + '" y="' + y + '" style="' + td + '">' + esc(r[2]) + '</text>';
      s += '<text x="' + (tx + 386 * ts) + '" y="' + y + '" style="' + tt + '">' + esc(r[3]) + '</text>';
    });
    s += '<text x="' + (tx + 8 * ts) + '" y="' + (ty + TH - 6 * ts) + '" style="font-size:' + (7 * ts) + 'px;fill:#94a3b8">方案级概念草图，须经电气专业复核；不构成生产/施工图或合规证明。</text>';
    /* 图例 */
    const lx = F.x + 30, ly = ty - 30;
    const keys = ['AC', 'DC', 'ESS', 'AUX', 'CTL', 'COMM', 'SAF', 'PE'];
    s += '<text x="' + lx + '" y="' + (ly - keys.length * 18 - 10) + '" style="' + TS.title + '">线型图例</text>';
    keys.forEach(function (k, i) {
      const y = ly - (keys.length - 1 - i) * 18;
      s += '<line x1="' + lx + '" y1="' + y + '" x2="' + (lx + 46) + '" y2="' + y + '" stroke="' + C[k].color + '" stroke-width="' + C[k].w + '"/>';
      s += '<text x="' + (lx + 56) + '" y="' + (y + 3) + '" style="' + TS.dim + '">' + esc(C[k].name) + '</text>';
    });
    /* 设备明细表：类别·名称·型号参考·推荐厂家·关键参数·数量·说明·手册链接 */
    const wrap = function (t, cw, size, max) {
      const per = Math.max(1, Math.floor(cw / (size * 0.62)));
      const src = String(t == null ? '' : t), out = [];
      let cur = '', w = 0;
      for (let i = 0; i < src.length && out.length < (max || 3); i++) {
        const ch = src[i], cwid = /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.62 : 1;
        if (w + cwid > per) { out.push(cur); cur = ch; w = cwid; } else { cur += ch; w += cwid; }
      }
      if (cur && out.length < (max || 3)) out.push(cur);
      if (out.length === (max || 3) && cur && out[out.length - 1] !== cur) out[out.length - 1] += '…';
      return out.length ? out : [''];
    };
    const BOM = window.EVSE_BOM;
    const devs = design.devices.filter(function (d) { return d.sheet === no && !d.sym.isXref && !d.pwr; }); /* v2.23: 旗标非实体不入 BOM */
    const grp = {}, order = [];
    devs.forEach(function (d) {
      const k = BOM ? BOM.classify(d) : { cat: '—', series: '—', vendors: [], note: '' };
      const key = k.cat + '|' + d.name + '|' + (d.spec || '');
      if (!grp[key]) {
        grp[key] = { cat: k.cat, name: d.name, model: k.series, vendors: k.vendors,
          params: d.spec || '—', qty: 0, note: k.note || '—', tags: [], sym: d.sym };
        const dl = BOM ? BOM.docLink(grp[key]) : null;
        grp[key].doc = dl ? dl.url : '';
        grp[key].docKind = dl ? dl.kind : 'none';
        grp[key].docVendor = dl ? dl.vendor : '';
        grp[key].hint = dl ? dl.hint : '';
        order.push(key);
      }
      grp[key].qty++; grp[key].tags.push(d.tag);
    });
    const bomRows = order.map(function (k) { return grp[k]; }).sort(function (a, b) {
      const ia = BOM ? BOM.CATS.indexOf(a.cat) : 0, ib = BOM ? BOM.CATS.indexOf(b.cat) : 0;
      if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return a.name.localeCompare(b.name, 'zh');
    });
    /* 列宽（合计 1180） */
    const CW = [96, 132, 176, 168, 210, 34, 200, 164];
    const CH = ['类别', '设备名称', '型号参考', '推荐厂家', '关键参数', '数量', '说明', '手册下载链接'];
    const bw = CW.reduce(function (a, c) { return a + c; }, 0) + 16;
    /* MWESS frame sizing reserves a right-hand column for this table. */
    const bx = F.x + F.w - 14 - bw, by = F.y + 40;
    const FS = 6.6, LH = 8.4;
    const cells = bomRows.map(function (r) {
      const dl = BOM ? BOM.docLabel(r) : { text: '—', url: '' };
      const c = [
        wrap(r.cat, CW[0] - 8, FS, 2),
        wrap(r.name, CW[1] - 8, FS, 2),
        wrap(r.model, CW[2] - 8, FS, 3),
        wrap(r.vendors.length ? r.vendors.join(' / ') : '—', CW[3] - 8, FS, 3),
        wrap(r.params, CW[4] - 8, FS, 3),
        [String(r.qty)],
        wrap(r.note, CW[6] - 8, FS, 3),
        wrap(dl.text, CW[7] - 8, FS, 2)
      ];
      const h = Math.max.apply(null, c.map(function (x) { return x.length; })) * LH + 5;
      return { c: c, h: h, dl: dl, tags: r.tags.join(' ') };
    });
    const bodyH = cells.reduce(function (a, r) { return a + r.h; }, 0);
    const HDR = 40, TOTH = HDR + bodyH + 20;
    s += '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + TOTH + '" fill="#fff" stroke="#101418" stroke-width="1.2"/>';
    s += '<text x="' + (bx + 8) + '" y="' + (by + 15) + '" style="' + TS.title + '">设备明细表 / 工程 BOM（页 ' + no + '）· ' + bomRows.length + ' 项 / ' + devs.length + ' 件 · 全部条目 RFQ_REQUIRED</text>';
    s += '<line x1="' + bx + '" y1="' + (by + 22) + '" x2="' + (bx + bw) + '" y2="' + (by + 22) + '" stroke="#101418" stroke-width="1"/>';
    s += '<rect x="' + bx + '" y="' + (by + 22) + '" width="' + bw + '" height="' + (HDR - 22) + '" fill="#eef2f6"/>';
    let cx0 = bx + 8;
    CH.forEach(function (h, i) {
      s += '<text x="' + cx0 + '" y="' + (by + 35) + '" style="font-size:6.8px;font-weight:700;fill:#101418">' + esc(h) + '</text>';
      cx0 += CW[i];
      if (i < CH.length - 1) s += '<line x1="' + (cx0 - 4) + '" y1="' + (by + 22) + '" x2="' + (cx0 - 4) + '" y2="' + (by + HDR + bodyH) + '" stroke="#c9d2dc" stroke-width="0.5"/>';
    });
    s += '<line x1="' + bx + '" y1="' + (by + HDR) + '" x2="' + (bx + bw) + '" y2="' + (by + HDR) + '" stroke="#101418" stroke-width="0.8"/>';
    let ry = by + HDR;
    let lastCat = null;
    cells.forEach(function (rc, ri) {
      const r = bomRows[ri];
      if (ri > 0) s += '<line x1="' + bx + '" y1="' + ry + '" x2="' + (bx + bw) + '" y2="' + ry + '" stroke="' + (r.cat !== lastCat ? '#101418' : '#dde4ec') + '" stroke-width="' + (r.cat !== lastCat ? 0.8 : 0.4) + '"/>';
      lastCat = r.cat;
      let x = bx + 8;
      rc.c.forEach(function (lines, ci) {
        const bold = ci === 1 || ci === 5;
        const isDoc = ci === 7;
        const fill = ci === 0 ? '#1F5FC0' : ci === 6 ? '#6b7480' : isDoc ? (rc.dl.url ? '#1F5FC0' : '#94a3b8') : '#26303c';
        lines.forEach(function (ln, li) {
          const body = '<text x="' + (ci === 5 ? x + 12 : x) + '" y="' + (ry + 11 + li * LH) + '"'
            + (ci === 5 ? ' text-anchor="middle"' : '')
            + ' style="font-size:' + FS + 'px;' + (bold ? 'font-weight:700;' : '')
            + (isDoc && rc.dl.url ? 'text-decoration:underline;' : '') + 'fill:' + fill + '">' + esc(ln) + '</text>';
          const href = isDoc ? safeHref(rc.dl.url) : '';
          s += href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener"><title>' + esc(href) + '</title>' + body + '</a>' : body;
        });
        x += CW[ci];
      });
      if (rc.tags) {
        s += '<text x="' + (bx + 8 + CW.slice(0, 6).reduce(function (a, c) { return a + c; }, 0)) + '" y="'
          + (ry + rc.h - 2) + '" style="font-size:5.8px;fill:#a8b2bd">位号 ' + esc(rc.tags) + '</text>';
      }
      ry += rc.h;
    });
    s += '<text x="' + (bx + 8) + '" y="' + (ry + 13) + '" style="font-size:6.2px;fill:#94a3b8">数量·关键参数·位号由引脚级网表计算得出；型号参考仅到系列级，推荐厂家为该品类常见候选（非推荐背书、非授权关系）；手册链接优先原厂文档中心，标 AI 的链接为模型/搜索推荐，均须人工核验并归档厂家原文。</text>';
    return s;
  }

  function sheet(design, no, opts) {
    const sh = design.sheets.filter(function (s) { return s.no === no; })[0];
    const F = sh.frame;
    opts = opts || {};
    /* V10: 已接线 pin 集合 → devSVG 不画外伸腿（线即引线，消除双线重合） */
    const cp = {};
    (design.wires || []).forEach(function (w) { if (w.a) cp[w.a.dev + ':' + w.a.pin] = 1; if (w.b) cp[w.b.dev + ':' + w.b.pin] = 1; });
    const connPins = cp;
    opts.connPins = connPins;
    let ws = wiresSVG(design, no, opts);
    let ds = design.devices.filter(function (d) { return d.sheet === no && d.x != null; }).map(function (d) { return devSVG(d, opts); }).join('');
    /* 阶段1：图面文字（位号/引脚名/网络标号/线号）随图幅比例放大，打印后字高恒为 2.75mm；
     * 标题栏/图框保持固定画布尺寸（避免固定行高溢出），作为已知限制记录。 */
    const ts = Number(sh.textScale) || 1;
    if (ts !== 1) {
      const scaleFonts = function (svg) {
        const r2 = function (n) { return Math.round(Number(n) * ts * 100) / 100; };
        return svg.replace(/font-size:([\d.]+)px/g, function (m, n) { return 'font-size:' + r2(n) + 'px'; })
                  .replace(/font-size="([\d.]+)"/g, function (m, n) { return 'font-size="' + r2(n) + '"'; });
      };
      ws = scaleFonts(ws); ds = scaleFonts(ds);
    }
    return {
      w: F.w + 120, h: F.h + 120,
      svg: '<g id="lay-frame">' + frameSVG(design, no, opts) + '</g>'
        + '<g id="lay-wires">' + ws + '</g>'
        + '<g id="lay-devs">' + ds + '</g>'
        + '<g id="lay-sel"></g>'
    };
  }

  function fullSVG(design, no, opts) {
    const r = sheet(design, no, opts);
    let extra = '';
    /* AUDIT-PRO: 导出水印——当图纸不满足工程可交付（blocking/未布线/未验证）时，
     * 导出强制打 "NOT FOR CONSTRUCTION"，防止误当作施工/认证图。 */
    if (opts && opts.watermark) {
      const cx = r.w / 2, cy = r.h / 2, base = Math.min(r.w, r.h);
      extra = '<g opacity="0.13" transform="rotate(-30 ' + cx + ' ' + cy + ')">'
        + '<text x="' + cx + '" y="' + cy + '" text-anchor="middle" font-size="' + Math.round(base / 13) + '" font-weight="800" fill="#dc2626">NOT FOR CONSTRUCTION</text>'
        + '<text x="' + cx + '" y="' + (cy + Math.round(base / 9)) + '" text-anchor="middle" font-size="' + Math.round(base / 26) + '" font-weight="700" fill="#dc2626">非工程交付状态 · 须专业复核</text>'
        + '</g>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + r.w + '" height="' + r.h + '" viewBox="0 0 ' + r.w + ' ' + r.h + '" font-family="Arial Narrow, Helvetica Neue, Helvetica, Microsoft YaHei, sans-serif">' + r.svg + extra + '</svg>';
  }

  return { sheet, fullSVG, wiresSVG, devSVG, frameSVG, descSVG, TS };
})();
