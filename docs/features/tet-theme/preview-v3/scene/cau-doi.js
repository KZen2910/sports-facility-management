// Dựng câu đối từ path chữ (dùng chung cho node build và trang xem trước).
// words: [{d, w, x1, x2, y1, y2}] – path chữ cỡ 100, gốc ở đường cơ sở.
// Mỗi chữ là <path class="net" pathLength="1"> để làm hiệu ứng viết dần (stroke-dashoffset).
(function (root) {
  'use strict';
  var r1 = function (n) { return Math.round(n * 10) / 10; };
  // Đặt chữ vừa ô (cx, cy, rộng, cao)
  // Chiều cao chữ đồng đều theo cỡ font (không theo khung bao, để chữ có dấu không bị thu nhỏ);
  // chữ dài thì nén ngang tối đa 30% rồi mới thu nhỏ. Đường cơ sở đặt sao cho thân chữ nằm giữa ô.
  var REF = 72, DEM = 0;
  // Nhịp viết: mỗi ký tự 0,35–0,5 s (theo độ dài nét), nghỉ 0,3 s giữa các chữ
  var NHIP = { kyTu: [0.33, 0.46], nghi: 0.28, toiDa: 7 };
  // câu dài (An khang thịnh vượng) viết nhanh hơn một chút để cả câu không quá 7 giây
  function nhipCau(words) {
    var ky = 0; words.forEach(function (w) { ky += w.n ? w.n.length : 0; });
    return { t: 0.15, k: Math.min(1, NHIP.toiDa / (ky * 0.46 + (words.length - 1) * NHIP.nghi + 0.15)) };
  }
  // tl: {t: giây bắt đầu} – được cộng dồn qua các chữ trong một câu
  function fit(wd, cx, cy, bw, bh, color, extra, tl) {
    var ww = wd.x2 - wd.x1;
    var s = bh / REF, sx = 1;
    if (ww * s > bw) { sx = Math.max(0.6, bw / (ww * s)); if (ww * s * sx > bw) s = bw / (ww * sx); }
    var tx = cx - (wd.x1 + ww / 2) * s * sx, ty = cy + 30 * s;
    var k = function (n) { return Math.round(n * 1000) / 1000; };
    var tf = 'translate(' + r1(tx) + ' ' + r1(ty) + ') scale(' + k(s * sx) + ' ' + k(s) + ')';
    var glyph = '<path class="net" d="' + wd.d + '" fill="' + color + '" stroke="' + color + '" stroke-width="' + r1((extra || 0) / s) + '" stroke-linejoin="round"';
    if (!wd.n || !tl) return '<g transform="' + tf + '">' + glyph + '/></g>';
    // mask = đường tâm dày hơn nét chữ, vẽ dần từng đoạn theo thứ tự viết
    var id = 'm' + (++DEM) + Math.random().toString(36).slice(2, 6), mw = r1(wd.r * 2 + 6 + (extra || 0) / s), segs = '', t = tl.t;
    wd.n.forEach(function (kt) {
      var dai = kt.map(function (d) { var p = d.slice(1).split('L').map(function (q) { return q.split(',').map(Number); }), L = 0; for (var i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return Math.max(L, 4); });
      var tong = dai.reduce(function (a, b) { return a + b; }, 0);
      var dur = NHIP.kyTu[0] + (NHIP.kyTu[1] - NHIP.kyTu[0]) * Math.min(1, tong / 160);
      dur *= tl.k;
      kt.forEach(function (d, i) { var di = dur * dai[i] / tong; segs += '<path class="seg" pathLength="1" d="' + d + '" style="--t:' + k(t) + 's;--d:' + k(di) + 's"/>'; t += di; });
    });
    tl.t = t + NHIP.nghi * tl.k;
    return '<g transform="' + tf + '"><mask id="' + id + '" maskUnits="userSpaceOnUse" x="' + (wd.x1 - 40) + '" y="' + (wd.y1 - 40) + '" width="' + (ww + 80) + '" height="' + (wd.y2 - wd.y1 + 80) + '"><g fill="none" stroke="#fff" stroke-width="' + mw + '" stroke-linecap="round" stroke-linejoin="round">' + segs + '</g></mask>' + glyph + ' mask="url(#' + id + ')"/></g>';
  }
  function tuaRua(x, y, c1, c2, s) {
    s = s || 1;
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><circle r="5" fill="' + c2 + '"/><path d="M-6,4h12l-2,6h-8z" fill="' + c2 + '"/>'
      + '<path d="M-5,10l-2,30M-2.5,10l-1,32M0,10v33M2.5,10l1,32M5,10l2,30" stroke="' + c1 + '" stroke-width="1.8" stroke-linecap="round"/>'
      + '<path d="M-7,16h14" stroke="' + c2 + '" stroke-width="3"/></g>';
  }
  // Dây ô thoi dọc: mỗi chữ một ô vuông xoay 45°
  function oThoi(words, o) {
    o = o || {};
    var D = o.d || 74, gap = o.gap || 12, top = 30, n = words.length, W = D + 20;
    var H = top + n * (D + gap) + 52, cx = W / 2, s = '', tl = nhipCau(words);
    s += '<path d="M' + cx + ',0V' + (top + n * (D + gap) - gap) + '" stroke="#C8962E" stroke-width="2"/>';
    s += '<circle cx="' + cx + '" cy="10" r="4" fill="#C8962E"/>';
    for (var i = 0; i < n; i++) {
      var cy = top + i * (D + gap) + D / 2, h = D / 2;
      s += '<g class="o" style="--i:' + i + '">';
      s += '<path d="M' + cx + ',' + (cy - h) + 'L' + (cx + h) + ',' + cy + 'L' + cx + ',' + (cy + h) + 'L' + (cx - h) + ',' + cy + 'Z" fill="#C8102E"/>';
      s += '<path d="M' + cx + ',' + (cy - h) + 'L' + (cx + h) + ',' + cy + 'L' + cx + ',' + (cy + h) + 'Z" fill="#A80D26"/>';
      var k = h - 6;
      s += '<path d="M' + cx + ',' + (cy - k) + 'L' + (cx + k) + ',' + cy + 'L' + cx + ',' + (cy + k) + 'L' + (cx - k) + ',' + cy + 'Z" fill="none" stroke="#F5C518" stroke-width="1.6"/>';
      var k2 = h - 10;
      s += '<path d="M' + cx + ',' + (cy - k2) + 'L' + (cx + k2) + ',' + cy + 'L' + cx + ',' + (cy + k2) + 'L' + (cx - k2) + ',' + cy + 'Z" fill="none" stroke="#C8962E" stroke-width=".8"/>';
      s += fit(words[i], cx, cy + 1, D * 0.52, D * 0.25, '#F5C518', o.extra, tl);
      s += '</g>';
      if (i < n - 1) s += '<circle cx="' + cx + '" cy="' + (cy + h + gap / 2) + '" r="3" fill="#F5C518"/>';
    }
    s += tuaRua(cx, top + n * (D + gap) - gap + 2, '#C8102E', '#F5C518', 1.1);
    return { w: W, h: H, svg: s };
  }
  // Cuộn giấy đỏ chữ vàng, trục gỗ trên dưới
  function cuon(words, o) {
    o = o || {};
    var Wp = o.w || 78, cell = o.cell || 78, n = words.length, pad = 22, roll = 12;
    var W = Wp + 34, cx = W / 2, top = 34, ph = n * cell + pad * 2, H = top + ph + roll * 2 + 8, s = '';
    // dây treo
    s += '<path d="M' + (cx - 26) + ',' + (top - 4) + 'L' + cx + ',6L' + (cx + 26) + ',' + (top - 4) + '" stroke="#C8962E" stroke-width="2" fill="none"/><circle cx="' + cx + '" cy="6" r="4" fill="#C8962E"/>';
    var px = cx - Wp / 2, py = top + roll / 2;
    s += '<rect x="' + px + '" y="' + py + '" width="' + Wp + '" height="' + (ph + roll) + '" fill="#C8102E"/>';
    s += '<rect x="' + (px + Wp * 0.62) + '" y="' + py + '" width="' + (Wp * 0.38) + '" height="' + (ph + roll) + '" fill="#A80D26"/>';
    s += '<rect x="' + (px + 6) + '" y="' + (py + 12) + '" width="' + (Wp - 12) + '" height="' + (ph + roll - 24) + '" fill="none" stroke="#F5C518" stroke-width="1.4"/>';
    s += '<rect x="' + (px + 10) + '" y="' + (py + 16) + '" width="' + (Wp - 20) + '" height="' + (ph + roll - 32) + '" fill="none" stroke="#C8962E" stroke-width=".7"/>';
    // hoa văn mây ở đầu
    var may = function (y, f) { return '<path d="M' + (cx - 14) + ',' + y + 'c0,' + (-7 * f) + ' 9,' + (-9 * f) + ' 11,' + (-3 * f) + 'c3,' + (-6 * f) + ' 13,' + (-4 * f) + ' 11,' + (3 * f) + 'M' + (cx - 4) + ',' + (y - 4 * f) + 'c1,' + (-2 * f) + ' 4,' + (-2 * f) + ' 4,' + (1 * f) + '" stroke="#F5C518" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".8"/>'; };
    s += may(py + 30, 1) + may(py + ph + roll - 26, -1);
    var tl = nhipCau(words);
    for (var i = 0; i < n; i++) s += fit(words[i], cx, py + roll / 2 + pad + i * cell + cell / 2, Wp * 0.76, cell * 0.42, '#F5C518', o.extra, tl);
    // trục gỗ
    var truc = function (y) { return '<rect x="' + (cx - Wp / 2 - 8) + '" y="' + (y - roll / 2) + '" width="' + (Wp + 16) + '" height="' + roll + '" rx="' + roll / 2 + '" fill="#5A3424"/><rect x="' + (cx - Wp / 2 - 8) + '" y="' + (y - roll / 2) + '" width="' + (Wp + 16) + '" height="' + roll / 2.6 + '" rx="2" fill="#7A4A33"/>'
      + '<rect x="' + (cx - Wp / 2 - 16) + '" y="' + (y - roll / 2 - 1) + '" width="10" height="' + (roll + 2) + '" rx="3" fill="#F5C518"/><rect x="' + (cx + Wp / 2 + 6) + '" y="' + (y - roll / 2 - 1) + '" width="10" height="' + (roll + 2) + '" rx="3" fill="#C8962E"/>'; };
    s += truc(py) + truc(py + ph + roll);
    return { w: W, h: H, svg: s };
  }
  function wrap(r, cls) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + r.w + ' ' + r.h + '" width="' + r.w + '" height="' + r.h + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + r.svg + '</svg>'; }
  var api = { oThoi: oThoi, cuon: cuon, wrap: wrap, fit: fit, tuaRua: tuaRua };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CauDoi = api;
})(this);
