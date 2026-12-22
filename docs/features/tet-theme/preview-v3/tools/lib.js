// Thư viện tạo hình theo thuật toán (seed cố định) cho bộ hình Tết v3.
// Cành: khung xương bezier (Catmull-Rom) -> viền thon dần, 2 tông (nền + vệt sáng phía trên trái).
// Hoa: <symbol> 5 cánh dùng lại, đổi màu bằng biến CSS (--p1 cánh, --p2 bóng, --c nhị).
'use strict';
let PREC = 10;
const f = (n) => Math.round(n * PREC) / PREC;
const setPrec = (d) => { PREC = Math.pow(10, d); };
const C = {
  R: '#C8102E', RD: '#8E0E1C', Y: '#F5C518', YN: '#C8962E', K: '#1A1210', W: '#FFF8EC', P: '#F2A1B3',
};
function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a1, b1) => a1 + (b1 - a1) * r();
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  return r;
}
// Đường cong mượt đi qua các điểm (Catmull-Rom -> cubic)
function smoothD(pts, closed = false) {
  if (pts.length < 2) return '';
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${f(P[1][0])},${f(P[1][1])}`;
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}
// Đổi path tuyệt đối (M/C/L/Z) sang tương đối để nén tốt hơn
function rel(d) {
  const tk = d.match(/[MCLZ]|-?\d*\.?\d+/g); let out = '', cx = 0, cy = 0, sx = 0, sy = 0, cmd = '', i = 0;
  const num = (v) => { const r = Math.round(v * PREC) / PREC; return (r < 0 ? '' : ' ') + r; };
  while (i < tk.length) {
    const t = tk[i];
    if (/[MCLZ]/.test(t)) { cmd = t; i++; if (t === 'Z') { out += 'z'; cx = sx; cy = sy; continue; } }
    if (cmd === 'M') { const x = +tk[i], y = +tk[i + 1]; i += 2; out += 'M' + Math.round(x * PREC) / PREC + num(y); cx = sx = x; cy = sy = y; cmd = 'L'; }
    else if (cmd === 'L') { const x = +tk[i], y = +tk[i + 1]; i += 2; out += 'l' + num(x - cx).trim() + num(y - cy); cx = x; cy = y; }
    else if (cmd === 'C') { const v = tk.slice(i, i + 6).map(Number); i += 6; out += 'c' + [v[0] - cx, v[1] - cy, v[2] - cx, v[3] - cy, v[4] - cx, v[5] - cy].map(num).join('').trim(); cx = v[4]; cy = v[5]; }
  }
  return out.replace(/ -/g, '-');
}
// Lấy mẫu dày trên Catmull-Rom
function sample(pts, step = 6) {
  const out = [];
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const q = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      out.push([q(p0[0], p1[0], p2[0], p3[0]), q(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
const LIGHT = [-0.6, -0.8];
// Viền cành thon dần. Trả về {d (nền), h (vệt sáng)}
function limb(spine, w0, w1, opt = {}) {
  const S = sample(spine, opt.step || 5);
  const n = S.length;
  const L = [], R = [], HL = [], HI = [];
  let len = 0; const acc = [0];
  for (let i = 1; i < n; i++) { len += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]); acc.push(len); }
  // chọn phía sáng
  let side = 0;
  for (let i = 0; i < n - 1; i++) { const dx = S[i + 1][0] - S[i][0], dy = S[i + 1][1] - S[i][1]; side += (-dy) * LIGHT[0] + dx * LIGHT[1]; }
  const sgn = side >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
    const nx = -dy, ny = dx; const t = acc[i] / (len || 1);
    const wob = opt.wob ? 1 + opt.wob * Math.sin(t * 17 + (opt.ph || 0)) : 1;
    const w = (w0 + (w1 - w0) * Math.pow(t, opt.pow || 0.85)) * wob / 2;
    L.push([S[i][0] + nx * w, S[i][1] + ny * w]); R.push([S[i][0] - nx * w, S[i][1] - ny * w]);
    HL.push([S[i][0] + sgn * nx * w * 0.98, S[i][1] + sgn * ny * w * 0.98]);
    HI.push([S[i][0] + sgn * nx * w * 0.15, S[i][1] + sgn * ny * w * 0.15]);
  }
  const tip = S[n - 1];
  const d = smoothD(L).replace(/^M/, 'M') + `L${f(tip[0])},${f(tip[1])}` + smoothD(R.slice().reverse()).replace(/^M/, 'L') + 'Z';
  const cut = Math.floor(n * (opt.hlEnd || 0.92));
  const h = smoothD(HL.slice(0, cut)) + smoothD(HI.slice(0, cut).reverse()).replace(/^M/, 'L') + 'Z';
  return { d, h, S, len, w: (t) => w0 + (w1 - w0) * Math.pow(t, opt.pow || 0.85) };
}
// Điểm và hướng tại tỉ lệ t trên S
function at(S, t) {
  const i = Math.min(S.length - 2, Math.max(0, Math.floor(t * (S.length - 1))));
  const a = S[i], b = S[i + 1];
  return { p: a, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
// Mọc một nhánh: từ p, góc ang, dài len; cong, rủ xuống theo trọng lực
function growSpine(p, ang, len, r, o = {}) {
  const pts = [p]; const steps = Math.max(3, Math.round(len / 14)); const st = len / steps;
  let a = ang, x = p[0], y = p[1]; const curl = o.curl ?? r.range(-0.06, 0.06);
  for (let i = 0; i < steps; i++) {
    a += curl + r.range(-0.12, 0.12) * (o.jit ?? 1);
    // trọng lực: kéo dần về hướng xuống (PI/2)
    const g = o.droop ?? 0.05; a += Math.sin(Math.PI / 2 - a) * g;
    x += Math.cos(a) * st; y += Math.sin(a) * st; pts.push([x, y]);
  }
  return pts;
}
// Cây đệ quy: trả về {limbs:[{spine,w0,w1,depth}], twigs:[spine]}
function tree(rootSpine, w0, r, o = {}) {
  const limbs = [], twigs = [];
  const maxD = o.depth ?? 3;
  function rec(spine, wa, wb, depth) {
    limbs.push({ spine, w0: wa, w1: wb, depth });
    const S = sample(spine, 8); let len = 0; for (let i = 1; i < S.length; i++) len += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
    if (depth >= maxD || len < 30) { twigs.push({ spine, w: wb, depth }); return; }
    const kids = o.kids ? o.kids(depth, len, r) : Math.max(1, Math.round(len / ((o.gap ?? 70) * (1 + depth * 0.5))));
    for (let k = 0; k < kids; k++) {
      const t = (o.t0 ?? 0.22) + (0.95 - (o.t0 ?? 0.22)) * ((k + r.range(0.2, 0.8)) / kids);
      const { p, ang } = at(S, t);
      const side = (k % 2 ? 1 : -1) * (o.flip ? -1 : 1);
      const dir = o.dir ? o.dir(ang, side, depth, r, p) : ang + side * r.range(0.45, 0.95);
      const cl = (o.len ? o.len(len, depth, r, t, p, dir) : len * r.range(0.35, 0.6) * (1 - t * 0.4));
      const wbase = wa + (wb - wa) * t;
      if (o.keep && !o.keep(p, dir, cl)) continue;
      rec(growSpine(p, dir, cl, r, { droop: o.droop ? o.droop(depth) : 0.05 }), wbase * (o.wk ?? 0.58), Math.max(0.9, wbase * 0.12), depth + 1);
    }
    if (depth >= 2) twigs.push({ spine, w: wb, depth });
  }
  rec(rootSpine, w0, o.w1 ?? Math.max(1.5, w0 * 0.12), 0);
  return { limbs, twigs };
}
// Vẽ các cành thành 2 lớp (nền, sáng)
function drawLimbs(limbs, cBase, cHi, r, o = {}) {
  let base = '', hi = '';
  for (const L of limbs) {
    const g = limb(L.spine, L.w0, L.w1, { step: Math.max(9, Math.min(22, 40 / Math.sqrt(L.w0 + 1) * 2.2)), wob: L.depth === 0 ? 0.08 : 0.04, ph: r() * 6, pow: L.depth === 0 ? 0.7 : 0.9 });
    base += rel(g.d); if (L.w0 > 5) hi += rel(g.h);
    // mắt cành
    if (L.depth <= 1 && L.w0 > 10 && o.knots !== false) {
      for (let k = 0; k < 2; k++) { const { p } = at(g.S, r.range(0.2, 0.8)); base += '';  }
    }
  }
  return `<path d="${base}" fill="${cBase}"/><path d="${hi}" fill="${cHi}"/>`;
}
// Đặt hoa dọc cành con. Trả về mảng {x,y,s,rot,type,back}
function bloomsOn(twigs, r, o = {}) {
  const out = [];
  for (const tw of twigs) {
    const S = sample(tw.spine, 4); const n = S.length;
    let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
    const dens = o.dens ?? 1; const cnt = Math.max(1, Math.round(len / (o.space ?? 13) * dens));
    for (let k = 0; k < cnt; k++) {
      const t = (o.from ?? 0.3) + (1 - (o.from ?? 0.3)) * (k + r.range(0, 0.9)) / cnt;
      const { p, ang } = at(S, Math.min(0.999, t));
      const side = r() < 0.5 ? -1 : 1; const off = r.range(2, 7) * (o.scale ?? 1);
      const x = p[0] + Math.cos(ang + Math.PI / 2) * off * side, y = p[1] + Math.sin(ang + Math.PI / 2) * off * side;
      const near = t > 0.88;
      const u = r();
      const type = near ? (u < 0.55 ? 'nu' : 'he') : (u < 0.7 ? 'hoa' : u < 0.84 ? 'he' : 'nu');
      const s = (o.scale ?? 1) * (type === 'hoa' ? r.range(0.75, 1.55) : r.range(0.7, 1.1)) * (o.sz ? o.sz(x, y) : 1);
      const rot = type === 'hoa' ? r.range(0, 72) : (ang * 180 / Math.PI) + 90 + r.range(-40, 40) + (side * 25);
      out.push({ x, y, s, rot, type, back: r() < (o.back ?? 0.28) });
    }
    // hoa lớn ở đầu cành
    const e = S[n - 1]; if (r() < 0.8) out.push({ x: e[0], y: e[1], s: (o.scale ?? 1) * r.range(0.75, 1.0), rot: r.range(0, 360), type: r() < 0.6 ? 'nu' : 'he', back: false });
  }
  return out;
}
function useFlowers(list, kind) {
  const front = list.filter((b) => !b.back), back = list.filter((b) => b.back);
  const one = (b) => `<use href="#${kind}-${b.type}" transform="translate(${f(b.x)} ${f(b.y)}) rotate(${Math.round(b.rot)}) scale(${Math.round(b.s * 100) / 100})"/>`;
  return { back: back.map(one).join(''), front: front.map(one).join('') };
}
// ===== SYMBOL HOA =====
// kind: 'mai' | 'dao'. Toạ độ: bán kính cánh ~10
function flowerDefs(kind) {
  const dao = kind === 'dao';
  const petal = dao
    ? 'M0,-1.2C-3.8,-2.4 -6.6,-6.6 -5.6,-9.4C-4.7,-11.7 -1.8,-12 0,-10.3C1.8,-12 4.7,-11.7 5.6,-9.4C6.6,-6.6 3.8,-2.4 0,-1.2Z'
    : 'M0,-1C-3.4,-2.6 -5.4,-7.4 -4.2,-10.1C-3,-12.4 3,-12.4 4.2,-10.1C5.4,-7.4 3.4,-2.6 0,-1Z';
  const shade = 'M0,-1C-2.6,-2.3 -3.6,-4.9 -2.9,-6.6C-1.3,-5.7 1.3,-5.7 2.9,-6.6C3.6,-4.9 2.6,-2.3 0,-1Z';
  let hoa = '';
  for (let k = 0; k < 5; k++) hoa += `<path transform="rotate(${k * 72})" d="${petal}" style="fill:var(--p1);stroke:var(--vien,none);stroke-width:.8"/>`;
  // bóng: 2 cánh dưới phải + gốc mọi cánh
  hoa += `<path transform="rotate(144)" d="${petal}" style="fill:var(--p2)" opacity=".55"/>`;
  for (let k = 0; k < 5; k++) hoa += `<path transform="rotate(${k * 72})" d="${shade}" style="fill:var(--p2)"/>`;
  hoa += `<circle r="2.3" style="fill:var(--c)"/>`;
  let st = '', dots = '';
  for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2 + 0.2, rr = k % 2 ? 4.4 : 5.6; st += `M${f(Math.cos(a) * 1.6)},${f(Math.sin(a) * 1.6)}L${f(Math.cos(a) * rr)},${f(Math.sin(a) * rr)}`; dots += `<circle cx="${f(Math.cos(a) * rr)}" cy="${f(Math.sin(a) * rr)}" r=".75"/>`; }
  hoa += `<path d="${st}" style="stroke:var(--n)" stroke-width=".55" stroke-linecap="round"/><g style="fill:var(--d)">${dots}</g>`;
  // hoa hé (nhìn nghiêng)
  const he = `<path d="M-5,-3C-6,-9.5 -2,-11.5 0,-10.4C2,-11.5 6,-9.5 5,-3Z" style="fill:var(--p2)"/>`
    + `<path d="M-1.5,-7.5L-2.6,-11.6M0,-7.5L0.2,-12.4M1.5,-7.5L2.8,-11.4" style="stroke:var(--n)" stroke-width=".55" stroke-linecap="round"/>`
    + `<g style="fill:var(--d)"><circle cx="-2.6" cy="-11.6" r=".75"/><circle cx="0.2" cy="-12.4" r=".75"/><circle cx="2.8" cy="-11.4" r=".75"/></g>`
    + `<path d="M0,1.5C-5.4,1.4 -9.6,-3.6 -8.6,-8.4C-5.2,-8.6 -1.8,-5.2 0,1.5Z" style="fill:var(--p1);stroke:var(--vien,none);stroke-width:.8"/>`
    + `<path d="M0,1.5C5.4,1.4 9.6,-3.6 8.6,-8.4C5.2,-8.6 1.8,-5.2 0,1.5Z" style="fill:var(--p2)"/>`
    + `<path d="M0,2.4C-3.6,1.6 -4.8,-3.8 -2.6,-7C-1,-8.2 1,-8.2 2.6,-7C4.8,-3.8 3.6,1.6 0,2.4Z" style="fill:var(--p1)"/>`
    + `<path d="M0,2.4C2.6,1.8 3.9,-1.6 3.4,-4.6C2,-2.4 1,-0.6 0,2.4Z" style="fill:var(--p2)"/>`
    + `<path d="M-2.6,1.6C-2.4,4.2 2.4,4.2 2.6,1.6L0,6.4Z" style="fill:var(--k)"/>`;
  const nu = `<path d="M0,-6.4C3.6,-6.4 4.3,-1.2 2.8,1.8C1.7,3.2 -1.7,3.2 -2.8,1.8C-4.3,-1.2 -3.6,-6.4 0,-6.4Z" style="fill:var(--p1);stroke:var(--vien,none);stroke-width:.8"/>`
    + `<path d="M0,-6.4C3.6,-6.4 4.3,-1.2 2.8,1.8C1.9,2.9 0.8,3.1 0,3.1C1.4,0.6 1.9,-3.6 0,-6.4Z" style="fill:var(--p2)"/>`
    + `<path d="M-3,0.6C-3.4,3.6 -1.2,4.6 0,6.2C1.2,4.6 3.4,3.6 3,0.6C1.6,2.2 -1.6,2.2 -3,0.6Z" style="fill:var(--k)"/>`;
  const canh = `<path d="${petal}" transform="translate(0 6)" style="fill:var(--p1)"/><path d="${shade}" transform="translate(0 6)" style="fill:var(--p2)"/>`;
  const la = `<path d="M0,0C3,-4 9,-5 13,-1C9,3 3,3 0,0Z" style="fill:var(--l1)"/><path d="M0,0C4,-1.2 9,-1.4 13,-1C9,3 3,3 0,0Z" style="fill:var(--l2)"/>`;
  return `<symbol id="${kind}-hoa" overflow="visible">${hoa}</symbol><symbol id="${kind}-he" overflow="visible">${he}</symbol><symbol id="${kind}-nu" overflow="visible">${nu}</symbol><symbol id="${kind}-canh" overflow="visible">${canh}</symbol><symbol id="${kind}-la" overflow="visible">${la}</symbol>`;
}
const VARS = {
  mai: '--p1:#FFC928;--p2:#E69A12;--c:#D9661A;--n:#C8541A;--d:#8E2A10;--k:#7A3A1E;--l1:#7FA83A;--l2:#557F2A',
  maiSau: '--p1:#EDAD17;--p2:#C97F0C;--c:#B8501A;--n:#A8441A;--d:#7A2410;--k:#5E2C18',
  dao: '--p1:#FBC3D0;--p2:#EC8FA8;--c:#C8102E;--n:#C8264A;--d:#F5C518;--k:#5E6B2A;--l1:#7FA83A;--l2:#557F2A',
  daoSau: '--p1:#EFA2B6;--p2:#D9718E;--c:#9E0E2A;--n:#A81E40;--d:#D9A818;--k:#4A5522',
};
// ===== ĐÈN LỒNG =====
function lanternDef(id = 'den', glow = false) {
  return `<symbol id="${id}" overflow="visible">`
    + (glow ? `<circle r="78" fill="url(#quang-den)"/>` : '')
    + `<rect x="-9" y="-30" width="18" height="7" rx="2.5" fill="#F5C518"/><rect x="-9" y="-26.5" width="18" height="3.5" rx="1.5" fill="#C8962E"/>`
    + `<ellipse rx="21" ry="24" fill="${glow ? '#E8283E' : '#C8102E'}"/>`
    + `<path d="M4,-23.4C17,-20 22,-8 21,1C20,12 13,21 4,23.4C11,15 13,6 13,0C13,-8 10,-17 4,-23.4Z" fill="#8E0E1C" opacity="${glow ? 0.55 : 0.85}"/>`
    + `<path d="M0,-24C-7,-16 -7,16 0,24M0,-24C7,-16 7,16 0,24M-1,-24C-15,-16 -15,16 -1,24M1,-24C15,-16 15,16 1,24" stroke="#8E0E1C" stroke-width="1.2" fill="none" opacity=".6"/>`
    + (glow ? `<ellipse cx="-6" cy="-4" rx="8" ry="13" fill="#FFB25A" opacity=".55"/>` : `<path d="M-12,-14C-16,-6 -16,6 -12,13" stroke="#E8475D" stroke-width="3" stroke-linecap="round" fill="none"/>`)
    + `<rect x="-9" y="23" width="18" height="7" rx="2.5" fill="#F5C518"/><rect x="-9" y="26.5" width="18" height="3.5" rx="1.5" fill="#C8962E"/>`
    + `<circle cy="33" r="2.6" fill="#F5C518"/><path d="M-3.2,35L-4.4,54M-1.4,35L-1.6,56M0,35L0,57M1.4,35L1.6,56M3.2,35L4.4,54" stroke="#F5C518" stroke-width="1.3" stroke-linecap="round"/><path d="M-3,35L-4,54M3,35L4,54" stroke="#C8962E" stroke-width="1.3" stroke-linecap="round"/>`
    + `</symbol>`;
}
module.exports = { rel, setPrec, f, C, rng, smoothD, sample, limb, at, growSpine, tree, drawLimbs, bloomsOn, useFlowers, flowerDefs, VARS, lanternDef };
