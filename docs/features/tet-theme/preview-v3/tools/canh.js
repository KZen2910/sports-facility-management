// Các vật thể của cảnh Tết: cây nêu, bánh chưng, mâm ngũ quả, cây quất, cây lì xì,
// nồi bánh chưng trên bếp củi, trăng, pháo hoa, cánh rơi, nền.
'use strict';
const L = require('./lib');
const { f, rng, limb, sample, at, smoothD, rel } = L;

const T = { la1: '#4F8A2E', la2: '#2F6222', la3: '#6FA53F' };

// ---------- NỀN ----------
// 3 phương án nền Sáng. Mặc định = MAC_DINH (vẽ sau cùng nên file SVG đứng riêng hiện phương án này).
const MAC_DINH = 'b';
function nenSang(w, h, id = 's') {
  const cx = w / 2, cy = w > 800 ? h * 0.46 : h * 0.42, big = w > 800;
  const R = big ? 760 : 420;
  const rg = (k, stops) => `<radialGradient id="${id}-${k}" cx="${f(cx)}" cy="${f(cy)}" r="${R}" gradientUnits="userSpaceOnUse">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</radialGradient>`;
  const lg = (k, stops) => `<linearGradient id="${id}-${k}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const may = (c, op) => [[w * 0.08, h * 0.62, 1.2], [w * 0.88, h * 0.5, 1.1], [w * 0.3, h * 0.82, 0.9], [w * 0.7, h * 0.8, 1]].filter((_, i) => big || i < 2).map(([x, y, sc]) => mayCuon(x, y, sc, c, op)).join('');
  const pa = {
    // A: bình minh vàng kem
    a: `<defs>${lg('a', [[0, '#FFF4DC'], [0.6, '#FFE6B8'], [1, '#FFD9A0']])}${rg('a2', [[0, '#FFFBEF'], [1, '#FFFBEF00']])}</defs><rect width="${w}" height="${h}" fill="url(#${id}-a)"/><rect width="${w}" height="${h}" fill="url(#${id}-a2)" opacity=".8"/>${may('#E9A964', 0.35)}`,
    // B: hồng đào nhạt -> kem
    b: `<defs>${lg('b', [[0, '#FBDDE2'], [0.55, '#FDEDEA'], [1, '#FFF3E2']])}${rg('b2', [[0, '#FFFAF3'], [1, '#FFFAF300']])}</defs><rect width="${w}" height="${h}" fill="url(#${id}-b)"/><rect width="${w}" height="${h}" fill="url(#${id}-b2)" opacity=".85"/>${may('#E7A3B0', 0.4)}`,
    // C: đỏ gạch dịu có vân mây
    c: `<defs>${rg('c', [[0, '#A9382A'], [0.6, '#9C2E26'], [1, '#7E2220']])}</defs><rect width="${w}" height="${h}" fill="url(#${id}-c)"/>${may('#C8962E', 0.22)}${vongMatTroi(cx, cy, big ? 300 : 170)}`,
  };
  const order = ['a', 'b', 'c'].filter((k) => k !== MAC_DINH).concat(MAC_DINH);
  return order.map((k) => `<g class="nen nen-${k}">${pa[k]}</g>`).join('');
}
// Vòng hoa văn mảnh quanh tâm (nét vàng rất nhạt) — tạo chiều sâu mà không làm giảm tương phản chữ
function vongMatTroi(cx, cy, R) {
  let s = `<g fill="none" stroke="#F5C518" stroke-opacity=".13" stroke-width="1.2"><circle cx="${f(cx)}" cy="${f(cy)}" r="${R}"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${R + 14}" stroke-dasharray="2 7"/>`;
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${R * 1.55}" stroke-opacity=".07"/></g>`;
  return s;
}
// Mây cuộn (hoa văn) - path đơn
function mayCuon(x, y, s, color, op) {
  const d = 'M0,0c0,-10 10,-16 18,-12c3,-10 18,-14 26,-4c8,-8 22,-4 22,8c8,0 12,8 6,14h-72c-6,-2 -6,-8 0,-6zM18,-2c0,-6 6,-8 9,-5M44,-6c4,-5 11,-4 12,2';
  return `<path d="${d}" transform="translate(${f(x)} ${f(y)}) scale(${s})" fill="none" stroke="${color}" stroke-width="${f(2.2 / s)}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
}
function nenToi(w, h, id = 't') {
  const r = rng(91);
  let stars = '';
  const n = w > 800 ? 70 : 26;
  for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h * 0.62; const big = r() < 0.15; stars += big ? `<path d="M${f(x)},${f(y - 4)}l1,3 3,1 -3,1 -1,3 -1,-3 -3,-1 3,-1z" fill="#FFF3C4" class="sao" style="--i:${i % 7}"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r.range(0.6, 1.5))}" fill="#FFF3C4" opacity="${f(r.range(0.35, 0.9))}"/>`; }
  return `<defs><linearGradient id="${id}-troi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14123A"/><stop offset=".5" stop-color="#271A4E"/><stop offset=".82" stop-color="#47193F"/><stop offset="1" stop-color="#5C1630"/></linearGradient>`
    + `<radialGradient id="${id}-trang"><stop offset=".55" stop-color="#FFE9A8" stop-opacity=".35"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></radialGradient></defs>`
    + `<rect width="${w}" height="${h}" fill="url(#${id}-troi)"/>${stars}`;
}
function trang(x, y, R, id = 't') {
  return `<g class="trang"><circle cx="${x}" cy="${y}" r="${R * 2.6}" fill="url(#${id}-trang)"/><circle cx="${x}" cy="${y}" r="${R}" fill="#FFF1C9"/>`
    + `<path d="M${x + R * 0.2},${y - R}A${R},${R} 0 0 1 ${x + R * 0.2},${y + R}A${R * 0.82},${R} 0 0 0 ${x + R * 0.2},${y - R}z" fill="#F2D78C" opacity=".7" transform="rotate(20 ${x} ${y})"/>`
    + `<circle cx="${x - R * 0.35}" cy="${y - R * 0.15}" r="${R * 0.16}" fill="#F2D78C" opacity=".6"/><circle cx="${x + R * 0.1}" cy="${y + R * 0.4}" r="${R * 0.1}" fill="#F2D78C" opacity=".6"/></g>`;
}
// Pháo hoa: các tia + chấm, 2 màu
function phaoHoa(x, y, R, c1, c2, seed, cls = 'phao') {
  const r = rng(seed); let a = '', b = '';
  const n = 22;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + r.range(-0.05, 0.05); const r1 = R * 0.28, r2 = R * r.range(0.75, 1);
    const p1 = [x + Math.cos(ang) * r1, y + Math.sin(ang) * r1], p2 = [x + Math.cos(ang) * r2, y + Math.sin(ang) * r2 + R * 0.06];
    a += `M${f(p1[0])},${f(p1[1])}L${f(p2[0])},${f(p2[1])}`;
    b += `<circle cx="${f(p2[0])}" cy="${f(p2[1])}" r="${f(R * 0.035)}"/>`;
    if (i % 2) { const p3 = [x + Math.cos(ang) * R * 0.55, y + Math.sin(ang) * R * 0.55]; b += `<circle cx="${f(p3[0])}" cy="${f(p3[1])}" r="${f(R * 0.022)}"/>`; }
  }
  return `<g class="${cls}" style="transform-origin:${f(x)}px ${f(y)}px"><path d="${a}" stroke="${c1}" stroke-width="${f(R * 0.03)}" stroke-linecap="round" opacity=".85"/><g fill="${c2}">${b}</g><circle cx="${x}" cy="${y}" r="${f(R * 0.08)}" fill="${c2}"/></g>`;
}

// ---------- CÂY NÊU ----------
// pole: từ chân (bx,by) lên đỉnh rồi cong theo mép trên sang trái và chĩa xuống
function cayNeu(spine, w0, w1, night = false) {
  const g = limb(spine, w0, w1, { step: 10, pow: 1 });
  const base = night ? '#6E6B2E' : '#9A9233', hi = night ? '#8E8A3E' : '#C2B85A', node = night ? '#47451C' : '#5F5A1C';
  // đốt tre
  const S = g.S; let acc = 0, last = 0, nodes = '';
  for (let i = 1; i < S.length; i++) {
    acc += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
    if (acc - last > 46) { last = acc; const a = Math.atan2(S[i][1] - S[i - 1][1], S[i][0] - S[i - 1][0]) + Math.PI / 2; const w = g.w(acc / g.len) / 2 + 0.8; nodes += `M${f(S[i][0] - Math.cos(a) * w)},${f(S[i][1] - Math.sin(a) * w)}L${f(S[i][0] + Math.cos(a) * w)},${f(S[i][1] + Math.sin(a) * w)}`; }
  }
  // chùm lá ngọn
  const tip = S[S.length - 1], pre = S[S.length - 4];
  const ang = Math.atan2(tip[1] - pre[1], tip[0] - pre[0]);
  let leaves = '';
  const r = rng(5);
  for (let k = 0; k < 7; k++) {
    const a = ang + (k - 3) * 0.26 + r.range(-0.1, 0.1); const len = r.range(40, 62);
    const ex = tip[0] + Math.cos(a) * len * 0.8, ey = tip[1] + Math.abs(Math.sin(a)) * len * 0.6 + len * 0.55;
    const mx = (tip[0] + ex) / 2 + Math.cos(a - 1.57) * 9, my = (tip[1] + ey) / 2 + Math.sin(a - 1.57) * 9;
    const mx2 = (tip[0] + ex) / 2 - Math.cos(a - 1.57) * 4, my2 = (tip[1] + ey) / 2 - Math.sin(a - 1.57) * 4;
    leaves += `<path d="M${f(tip[0])},${f(tip[1])}Q${f(mx)},${f(my)} ${f(ex)},${f(ey)}Q${f(mx2)},${f(my2)} ${f(tip[0])},${f(tip[1])}z" fill="${k % 2 ? (night ? '#2E5426' : T.la1) : (night ? '#24421E' : T.la2)}"/>`;
  }
  return { svg: `<path d="${rel(g.d)}" fill="${base}"/><path d="${rel(g.h)}" fill="${hi}"/><path d="${nodes}" stroke="${node}" stroke-width="2.4" stroke-linecap="round"/>${leaves}`, S };
}
// chuông gió treo: dây + khánh vàng + chuông + tua
function chuongGio(x, y0, len, sc = 1) {
  const y = y0 + len;
  return `<g class="lac" style="transform-origin:${f(x)}px ${f(y0)}px"><path d="M${f(x)},${f(y0)}V${f(y + 30 * sc)}" stroke="#C8962E" stroke-width="1.3"/>`
    + `<g transform="translate(${f(x)} ${f(y)}) scale(${sc})">`
    + `<path d="M-22,0C-14,-8 14,-8 22,0L18,6C10,1 -10,1 -18,6Z" fill="#F5C518"/><path d="M-18,6C-10,1 10,1 18,6L20,3C12,-2 -12,-2 -20,3Z" fill="#C8962E"/>`
    + `<path d="M-6,12C-6,6 6,6 6,12L8,20H-8Z" fill="#F5C518"/><path d="M0,7C4,8 6,12 8,20H2Z" fill="#C8962E"/><circle cy="22" r="2" fill="#C8962E"/>`
    + `<path d="M0,22V30" stroke="#C8962E" stroke-width="1.2"/><path d="M-5,30h10l-2,6h-6z" fill="#C8102E"/>`
    + `<path d="M0,36V40" stroke="#C8962E"/><path d="M-3.5,40l-1,16M-1.5,40v17M1.5,40v17M3.5,40l1,16" stroke="#C8102E" stroke-width="1.4" stroke-linecap="round"/>`
    + `</g></g>`;
}
// ô thoi giấy đỏ treo (trang trí trên cây nêu)
function oThoiTreo(x, y0, len, sc = 1) {
  const y = y0 + len;
  return `<g class="lac" style="transform-origin:${f(x)}px ${f(y0)}px"><path d="M${f(x)},${f(y0)}V${f(y - 16 * sc)}" stroke="#C8962E" stroke-width="1.3"/>`
    + `<g transform="translate(${f(x)} ${f(y)}) scale(${sc})"><path d="M0,-16L16,0L0,16L-16,0Z" fill="#C8102E"/><path d="M0,-16L16,0L0,16Z" fill="#8E0E1C" opacity=".35"/><path d="M0,-12L12,0L0,12L-12,0Z" fill="none" stroke="#F5C518" stroke-width="1.2"/>`
    + `<circle r="3.4" fill="#F5C518"/><path d="M0,16V22M-3,22l-1,14M0,22v15M3,22l1,14" stroke="#F5C518" stroke-width="1.3" stroke-linecap="round"/></g></g>`;
}

// ---------- BÁNH CHƯNG (gói sẵn, buộc lạt xanh) ----------
// gốc (0,0) = tâm đáy trước; s = cạnh
function banhChung(x, y, s = 60, id = 'bc') {
  const k = s / 60;
  const tr = (d) => d; // giữ nguyên
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(k)})">`
    // khối: mặt trên, mặt trước, mặt bên
    + `<path d="M-34,-44L4,-56L38,-44L0,-32Z" fill="#6FA84A"/>`
    + `<path d="M-34,-44L0,-32V6L-34,-6Z" fill="#3F7D2E"/>`
    + `<path d="M0,-32L38,-44V-6L0,6Z" fill="#2E6424"/>`
    // vân lá
    + `<path d="M-26,-40L8,-51M-18,-37L20,-49M-34,-30L0,-18M0,-18L38,-30" stroke="#5B9440" stroke-width="1.2" opacity=".7"/>`
    // lạt (2 x 2)
    + `<g fill="#DDE7A6"><path d="M-22,-40L16,-52L20,-50.6L-18,-38.6Z"/><path d="M-11,-36.4L27,-48.4L31,-47L-7,-35Z"/>`
    + `<path d="M-14,-49L-10,-50.2L24,-38.4L20,-37.2Z"/><path d="M-1,-53L3,-54.2L36,-42.6L32,-41.4Z"/></g>`
    + `<g fill="#BCC97A"><path d="M-22,-40L-18,-38.6V-1.2L-22,-2.6Z"/><path d="M-11,-36.4L-7,-35V2.4L-11,1Z"/><path d="M20,-37.2L24,-38.4V-0.6L20,0.6Z"/><path d="M32,-41.4L36,-42.6V-4.6L32,-3.4Z"/></g>`
    // nút buộc
    + `<path d="M4,-46c-6,-8 -12,-6 -10,-1c2,4 8,2 10,1c2,1 8,3 10,-1c2,-5 -4,-7 -10,1z" fill="#C9D68C"/><circle cx="4" cy="-46" r="2.4" fill="#A8B866"/>`
    + `</g>`;
}

// ---------- MÂM NGŨ QUẢ ----------
function mamNguQua(x, y, s = 1) {
  const fr = (cx, cy, rr, c1, c2) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="${c1}"/><path d="M${cx + rr * 0.15},${cy - rr}A${rr},${rr} 0 0 1 ${cx + rr * 0.15},${cy + rr}A${rr * 0.7},${rr} 0 0 0 ${cx + rr * 0.15},${cy - rr}z" fill="${c2}" transform="rotate(25 ${cx} ${cy})"/><ellipse cx="${f(cx - rr * 0.38)}" cy="${f(cy - rr * 0.4)}" rx="${f(rr * 0.2)}" ry="${f(rr * 0.13)}" fill="#FFFFFF" opacity=".55" transform="rotate(-35 ${f(cx - rr * 0.38)} ${f(cy - rr * 0.4)})"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">`
    // chân mâm
    + `<path d="M-18,-2h36l8,2h-52z" fill="#C8962E"/><path d="M-10,-22h20l6,20h-32z" fill="#C8962E"/><path d="M-10,-22h20l-1,6h-18z" fill="#9C7020"/>`
    // lòng mâm
    + `<path d="M-64,-30C-60,-18 60,-18 64,-30z" fill="#F5C518"/><path d="M-64,-30C-60,-18 60,-18 64,-30C40,-22 -40,-22 -64,-30z" fill="#C8962E"/>`
    // nải chuối xanh ôm đáy
    + `<path d="M-60,-34C-50,-20 50,-20 62,-36C58,-26 40,-28 30,-28C10,-26 -30,-26 -60,-34z" fill="#9FC24A"/>`
    + `<path d="M-58,-38C-44,-26 44,-26 60,-40C56,-30 44,-32 34,-32C14,-30 -30,-30 -58,-38z" fill="#B9D45E"/>`
    + `<path d="M-60,-34l-6,-4M62,-36l6,-5" stroke="#4A6B22" stroke-width="3" stroke-linecap="round"/>`
    // quả: thanh long, bưởi, quýt, xoài
    + `<g transform="translate(-36 -48)"><ellipse rx="17" ry="20" fill="#D62C6A"/><path d="M5,-19C15,-14 18,0 14,10C10,18 4,20 0,20C9,10 10,-6 5,-19z" fill="#A81A50"/><path d="M-14,-6l-9,-5M-6,-17l-5,-9M8,-18l4,-9M15,-4l9,-4M-15,8l-8,2" stroke="#7FB13A" stroke-width="3.4" stroke-linecap="round"/></g>`
    + fr(36, -46, 16, '#F28C1A', '#D9650F')
    + fr(16, -40, 12, '#F5A623', '#DE7E12')
    + `<g transform="translate(-2 -64)"><circle r="24" fill="#C8D44A"/><path d="M4,-24A24,24 0 0 1 4,24A17,24 0 0 0 4,-24z" fill="#A2B23A" transform="rotate(25)"/><ellipse cx="-9" cy="-10" rx="5" ry="3.4" fill="#fff" opacity=".5" transform="rotate(-35 -9 -10)"/><path d="M0,-24c-2,-6 2,-10 6,-11" stroke="#4A6B22" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M5,-31c8,-6 16,-2 18,2c-8,3 -14,2 -18,-2z" fill="#4F8A2E"/></g>`
    + fr(-18, -36, 11, '#F28C1A', '#D9650F')
    + `<path d="M50,-58c6,6 4,18 -2,22c-3,-6 -3,-16 2,-22z" fill="#C8102E"/><path d="M50,-58c2,-3 5,-4 7,-3" stroke="#4A6B22" stroke-width="2" fill="none" stroke-linecap="round"/>`
    + `</g>`;
}

// ---------- CÂY QUẤT (chậu men lam) ----------
function cayQuat(x, y, s = 1, seed = 12) {
  const r = rng(seed);
  let leaves = '', fruits = '', cards = '';
  const cx = 0, cy = -150, R = 78;
  const lobes = [[-42, -132, 44], [40, -134, 46], [-18, -186, 46], [26, -190, 42], [0, -140, 52], [-60, -168, 30], [62, -170, 30]];
  const inLobe = (x, y) => lobes.some(([lx, ly, lr]) => (x - lx) ** 2 + (y - ly) ** 2 < lr * lr);
  const lf = [];
  for (let i = 0; i < 230; i++) { const [lx0, ly0, lr] = r.pick(lobes); const a = r() * Math.PI * 2, d = Math.sqrt(r()) * lr; lf.push([lx0 + Math.cos(a) * d, ly0 + Math.sin(a) * d, r.range(0, 360), r()]); }
  lf.sort((p, q) => p[1] - q[1]);
  const leaf = (lx, ly, rot, t) => { const lit = (lx - cx) + (ly - cy) < -30; const c = lit ? (t < 0.55 ? T.la3 : T.la1) : (t < 0.35 ? T.la1 : T.la2); return `<path d="M0,0c4,-5 12,-6 17,0c-5,6 -13,5 -17,0z" fill="${c}" transform="translate(${f(lx)} ${f(ly)}) rotate(${Math.round(rot)})"/>`; };
  for (const [lx, ly, lr] of lobes) leaves += `<circle cx="${lx + 3}" cy="${ly + 4}" r="${lr * 0.92}" fill="#24501C"/>`;
  for (const p of lf) leaves += leaf(...p);
  for (let i = 0, k = 0; i < 34 && k < 400; k++) {
    const [lx0, ly0, lr] = r.pick(lobes); const a = r() * Math.PI * 2, d = Math.sqrt(r()) * lr * 0.9; const fx = lx0 + Math.cos(a) * d, fy = ly0 + Math.sin(a) * d; const fr = r.range(6, 8.5);
    if (fruits.includes(`cx="${f(fx)}"`)) continue; i++;
    fruits += `<circle cx="${f(fx)}" cy="${f(fy)}" r="${f(fr)}" fill="#F7931E"/><path d="M${f(fx + fr * 0.2)},${f(fy - fr)}a${f(fr)},${f(fr)} 0 0 1 0,${f(fr * 2)}a${f(fr * 0.7)},${f(fr)} 0 0 0 0,${f(-fr * 2)}z" fill="#DA6A10"/><circle cx="${f(fx - fr * 0.35)}" cy="${f(fy - fr * 0.38)}" r="${f(fr * 0.22)}" fill="#FFE7B0"/>`;
  }
  for (const [tx, ty] of [[-40, -130], [30, -175], [48, -112]]) cards += `<g class="lac" style="transform-origin:${tx}px ${ty - 12}px"><path d="M${tx},${ty - 12}v6" stroke="#F5C518" stroke-width="1"/><rect x="${tx - 7}" y="${ty - 6}" width="14" height="20" rx="1.5" fill="#C8102E"/><rect x="${tx - 5}" y="${ty - 4}" width="10" height="16" rx="1" fill="none" stroke="#F5C518" stroke-width=".9"/><circle cx="${tx}" cy="${ty + 4}" r="2.2" fill="#F5C518"/></g>`;
  const trunk = `<path d="M-6,-60C-8,-80 -2,-100 -4,-120L4,-120C4,-100 8,-82 6,-60z" fill="#5A3A26"/><path d="M-2,-100C-14,-112 -24,-118 -30,-130M2,-104C14,-116 22,-124 26,-136" stroke="#5A3A26" stroke-width="4" stroke-linecap="round" fill="none"/>`;
  const pot = `<path d="M-50,-64H50L42,-6C40,0 -40,0 -42,-6Z" fill="#1F4FA0"/><path d="M14,-64H50L42,-6C41,-2 30,0 20,0C24,-20 22,-44 14,-64Z" fill="#163B7A"/>`
    + `<rect x="-56" y="-72" width="112" height="12" rx="5" fill="#2C66C2"/><rect x="18" y="-72" width="38" height="12" rx="5" fill="#1E4E9C"/>`
    + `<path d="M-30,-40c6,-10 16,-10 18,0c2,-8 12,-8 14,0M2,-40c6,-10 16,-10 18,0c2,-8 12,-8 14,0" stroke="#DCE8F7" stroke-width="2" fill="none" stroke-linecap="round"/>`
    + `<path d="M-40,-20H40M-44,-54H44" stroke="#DCE8F7" stroke-width="1.6" opacity=".8"/><rect x="-34" y="-4" width="68" height="6" rx="2" fill="#12306A"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})"><ellipse cy="2" rx="60" ry="7" fill="#000" opacity=".18"/>${trunk}${leaves}${fruits}${cards}${pot}</g>`;
}

// ---------- CÂY LÌ XÌ ----------
function baoLiXi(x, y, s = 1, rot = 0, chu = '') {
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${s})"><rect x="-9" y="0" width="18" height="26" rx="2" fill="#C8102E"/><path d="M0,0h9v26h-9z" fill="#A80D26"/><path d="M-9,2l9,7 9,-7" fill="none" stroke="#F5C518" stroke-width="1.3"/>`
    + `<rect x="-6.5" y="12" width="13" height="10" rx="1" fill="none" stroke="#F5C518" stroke-width=".9"/>${chu || '<circle cy="17" r="2.6" fill="#F5C518"/>'}</g>`;
}
function cayLiXi(x, y, s = 1, seed = 8, chuLoc = '') {
  const r = rng(seed);
  const root = [[0, -60], [-10, -100], [8, -140], [-6, -180], [6, -214]];
  const t = L.tree(root, 16, r, { depth: 3, gap: 30, t0: 0.25, len: (len, d, rr) => (d === 0 ? rr.range(60, 95) : rr.range(28, 50)), dir: (ang, side, d, rr) => ang + side * rr.range(0.55, 1.0), droop: () => -0.03, wk: 0.62 });
  L.setPrec(0); const wood = L.drawLimbs(t.limbs, '#4A2A20', '#6E4330', r); L.setPrec(1);
  let env = '';
  t.twigs.forEach((tw, i) => { if (i % 3 === 2) return; const e = tw.spine[tw.spine.length - 1]; env += `<g class="lac" style="transform-origin:${f(e[0])}px ${f(e[1])}px"><path d="M${f(e[0])},${f(e[1])}v8" stroke="#F5C518" stroke-width="1"/>${baoLiXi(e[0], e[1] + 8, 0.78, 0, chuLoc)}<path d="M${f(e[0] - 2)},${f(e[1] + 32)}l-1,9M${f(e[0])},${f(e[1] + 32)}v10M${f(e[0] + 2)},${f(e[1] + 32)}l1,9" stroke="#F5C518" stroke-width="1.1" stroke-linecap="round"/></g>`; });
  const pot = `<path d="M-40,-62H40L34,-6C32,0 -32,0 -34,-6Z" fill="#C8102E"/><path d="M10,-62H40L34,-6C33,-2 24,0 16,0C20,-20 18,-44 10,-62Z" fill="#8E0E1C"/><rect x="-46" y="-70" width="92" height="12" rx="5" fill="#F5C518"/><rect x="14" y="-70" width="32" height="12" rx="5" fill="#C8962E"/>`
    + `<circle cy="-32" r="14" fill="#F5C518"/><circle cy="-32" r="11" fill="none" stroke="#C8962E" stroke-width="1.4"/><rect x="-4.5" y="-36.5" width="9" height="9" fill="#C8102E"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})"><ellipse cy="2" rx="50" ry="6" fill="#000" opacity=".25"/>${wood}${env}${pot}</g>`;
}

// ---------- NỒI BÁNH CHƯNG TRÊN BẾP CỦI ----------
function bepNoi(x, y, s = 1, id = 'bn') {
  const daurau = (dx, sc, c1, c2) => `<g transform="translate(${dx} 0) scale(${sc})"><path d="M-16,0C-18,-20 -14,-40 -4,-52C2,-58 12,-56 12,-48C12,-40 6,-34 8,-24C10,-14 16,-6 16,0Z" fill="${c1}"/><path d="M4,-50C12,-52 14,-44 10,-38C6,-30 8,-18 16,0H6C2,-14 -2,-30 4,-50Z" fill="${c2}"/></g>`;
  const cui = (x1, y1, x2, y2, w) => { const a = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(a) * w / 2, ny = Math.cos(a) * w / 2; return `<path d="M${f(x1 + nx)},${f(y1 + ny)}L${f(x2 + nx)},${f(y2 + ny)}L${f(x2 - nx)},${f(y2 - ny)}L${f(x1 - nx)},${f(y1 - ny)}Z" fill="#6B4026"/><path d="M${f(x1 + nx)},${f(y1 + ny)}L${f(x2 + nx)},${f(y2 + ny)}L${f(x2)},${f(y2)}L${f(x1)},${f(y1)}Z" fill="#8A5634"/><ellipse cx="${f(x1)}" cy="${f(y1)}" rx="${f(w * 0.32)}" ry="${f(w / 2)}" fill="#D9A877" transform="rotate(${Math.round(a * 180 / Math.PI)} ${f(x1)} ${f(y1)})"/><ellipse cx="${f(x1)}" cy="${f(y1)}" rx="${f(w * 0.14)}" ry="${f(w / 4.5)}" fill="#B07A4C" transform="rotate(${Math.round(a * 180 / Math.PI)} ${f(x1)} ${f(y1)})"/>`; };
  const flame = (sc, c, cls) => `<path class="${cls}" style="transform-origin:0px 0px" transform="scale(${sc})" d="M0,0C-24,-2 -34,-22 -24,-44C-20,-34 -14,-32 -12,-36C-16,-56 -4,-72 4,-84C2,-66 14,-58 18,-46C20,-40 22,-34 26,-38C34,-20 22,-2 0,0Z" fill="${c}"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">`
    + `<defs><radialGradient id="${id}-q"><stop offset="0" stop-color="#FF9A3C" stop-opacity=".6"/><stop offset=".5" stop-color="#F37021" stop-opacity=".22"/><stop offset="1" stop-color="#F37021" stop-opacity="0"/></radialGradient></defs>`
    + `<ellipse class="quang" cx="0" cy="-40" rx="190" ry="140" fill="url(#${id}-q)"/>`
    + `<ellipse cy="4" rx="110" ry="12" fill="#000" opacity=".3"/>`
    // ông đầu rau phía sau
    + daurau(0, 0.8, '#7A4A30', '#5A3420')
    // than hồng
    + `<g class="than"><ellipse cx="-14" cy="-6" rx="14" ry="6" fill="#C8102E"/><ellipse cx="10" cy="-5" rx="16" ry="6" fill="#E0401F"/><circle cx="-6" cy="-8" r="4" fill="#FFB347"/><circle cx="14" cy="-8" r="3" fill="#FFD34A"/><circle cx="-22" cy="-7" r="2.6" fill="#FFB347"/></g>`
    // lửa 3 lớp
    + `<g class="lua-nhom"><g transform="translate(0 -6)">${flame(1.05, '#E2401F', 'lua lua1')}${flame(0.78, '#F7861E', 'lua lua2')}${flame(0.48, '#FFD34A', 'lua lua3')}</g></g>`
    // nồi gang (không có lá)
    + `<g transform="translate(0 -92)">`
    + `<path d="M-74,-52H74C76,-20 70,14 50,30C30,42 -30,42 -50,30C-70,14 -76,-20 -74,-52Z" fill="#2F2C31"/>`
    + `<path d="M30,-52H74C76,-20 70,14 50,30C40,36 26,40 14,41C38,22 42,-14 30,-52Z" fill="#1D1B20"/>`
    + `<path d="M-60,-40C-62,-10 -54,10 -40,22" stroke="#4E4A54" stroke-width="5" stroke-linecap="round" fill="none"/>`
    + `<rect x="-82" y="-60" width="164" height="13" rx="6" fill="#45414A"/><rect x="30" y="-60" width="52" height="13" rx="6" fill="#2F2C31"/>`
    + `<path d="M-82,-50c-14,0 -16,14 -4,14M82,-50c14,0 16,14 4,14" stroke="#2F2C31" stroke-width="6" fill="none" stroke-linecap="round"/>`
    // nắp
    + `<path d="M-70,-60C-60,-80 60,-80 70,-60Z" fill="#3A363E"/><path d="M20,-76C44,-74 62,-68 70,-60H30C30,-66 26,-72 20,-76Z" fill="#26232A"/><rect x="-12" y="-86" width="24" height="10" rx="4" fill="#45414A"/>`
    + `</g>`
    // hơi nước dạng mây cuộn
    + `<g class="hoi">${[[-20, -200, 1, 0.5], [18, -250, 0.8, 0.34], [-10, -292, 0.6, 0.2]].map(([hx, hy, hs, op]) => `<g transform="translate(${hx} ${hy}) scale(${hs})" opacity="${op}"><path d="M-40,8c-12,0 -14,-16 -2,-18c0,-14 18,-20 26,-8c6,-12 28,-10 28,4c12,-2 18,14 6,20z" fill="#FFF8EC"/><path d="M-22,-2c0,-8 10,-10 12,-3c1,5 -6,6 -7,2M8,-4c2,-8 14,-6 12,2" stroke="#C9C0D9" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>`).join('')}</g>`
    // củi + đầu rau trước
    + cui(-70, 6, -20, -10, 14) + cui(74, 8, 22, -8, 13) + cui(-10, 12, 4, -6, 12)
    + daurau(-44, 1, '#8A5638', '#6A3E26') + `<g transform="scale(-1 1)">${daurau(-44, 1, '#8A5638', '#6A3E26')}</g>`
    + `<g class="than"><circle cx="-30" cy="-2" r="3" fill="#FF6A2A"/><circle cx="34" cy="0" r="2.4" fill="#FF6A2A"/><circle cx="0" cy="2" r="2.8" fill="#FFB347"/></g>`
    + `</g>`;
}
// Cánh hoa rơi rải rác (mỗi cánh có class roi + biến --i để CSS làm rơi)
function canhRoi(kind, w, h, n, seed, zone) {
  const r = rng(seed); let s = '';
  for (let i = 0; i < n; i++) { let x, y, k = 0; do { x = r() * w; y = r() * h; k++; } while (zone && !zone(x, y) && k < 30); s += `<use class="roi" style="--i:${i}" href="#${kind}-canh" transform="translate(${f(x)} ${f(y)}) rotate(${Math.round(r() * 360)}) scale(${f(r.range(0.7, 1.3))})"/>`; }
  return `<g class="canh-roi" style="${L.VARS[kind]}">${s}</g>`;
}
module.exports = { MAC_DINH, nenSang, nenToi, trang, phaoHoa, cayNeu, chuongGio, oThoiTreo, banhChung, mamNguQua, cayQuat, baoLiXi, cayLiXi, bepNoi, canhRoi, mayCuon };
