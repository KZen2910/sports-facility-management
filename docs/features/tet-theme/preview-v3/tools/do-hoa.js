// Triện, hoa văn góc, thẻ vé, QR, bao lì xì, ảnh giả lập sân, cành góc thẻ, lề hai bên.
'use strict';
const L = require('./lib');
const K = require('./canh');
const CH = require('./chu');
const CD = require('../scene/cau-doi');
const { f, rng } = L;
const S = (w, h, b, cls) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"${cls ? ` class="${cls}"` : ''}>${b}</svg>`;
const FONT = process.env.FONT_CHINH || 'charm';
const words = (txt, key = FONT) => txt.split(' ').map((w) => CH.word(key, CH.hoa(w)));

// Viền con dấu hơi sần (đóng dấu thật không tròn tuyệt đối)
function blobCircle(cx, cy, R, seed, amp = 1.4) {
  const r = rng(seed); const pts = [];
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; const rr = R + r.range(-amp, amp); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  return L.smoothD(pts, true);
}
// Triện tròn "Xuân" + vòng chữ ĐINH MÙI 2027
function trienXuan(size = 140, key = FONT) {
  const c = size / 2, R = c - 4;
  let s = `<path d="${blobCircle(c, c, R, 7)}" fill="#C8102E"/>`;
  s += `<circle cx="${c}" cy="${c}" r="${f(R - 6)}" fill="none" stroke="#FFF8EC" stroke-width="2.2"/>`;
  s += `<circle cx="${c}" cy="${c}" r="${f(R * 0.6)}" fill="none" stroke="#FFF8EC" stroke-width="1.6"/>`;
  // vòng chữ: "ĐINH MÙI" cung trên (đọc xuôi chiều kim đồng hồ), "2027" cung dưới (đọc ngược để chữ đứng thẳng)
  const rr = R * 0.79, fs = size * 0.13;
  const cung = (txt, mid, top) => {
    const gs = CH.glyphs('lobster', txt, fs); const tot = gs.reduce((q, g) => q + g.w * 1.06, 0);
    let acc = -tot / 2, out = '';
    for (const g of gs) {
      const m = acc + g.w * 0.53; acc += g.w * 1.06; if (g.c === ' ') continue;
      const a = mid + (top ? 1 : -1) * (m / rr);
      const x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr;
      const rot = a * 180 / Math.PI + (top ? 90 : -90);
      out += `<path d="${g.d}" transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) translate(${f(-g.w / 2)} ${f(fs * 0.34)})"/>`;
    }
    return out;
  };
  let ring = cung('ĐINH MÙI', -Math.PI / 2, true) + cung('2027', Math.PI / 2, false);
  for (const a of [Math.PI * 0.03, Math.PI * 0.97]) ring += `<circle cx="${f(c + Math.cos(a) * rr)}" cy="${f(c + Math.sin(a) * rr)}" r="${f(size * 0.018)}"/>`;
  s += `<g class="vong" style="transform-origin:${c}px ${c}px" fill="#FFF8EC">${ring}</g>`;
  s += `<g class="tam">${CD.fit(CH.word(key, 'Xuân'), c, c + 1, R * 0.95, R * 0.6, '#FFF8EC', 1.5)}</g>`;
  return S(size, size, s, 'trien-xuan');
}
// Triện vuông đầu dê cách điệu (nét ngà trên nền đỏ)
function trienDe(size = 120) {
  const r = rng(3); const pts = [];
  const m = 6, e = size - 6;
  for (const [x0, y0, x1, y1] of [[m, m, e, m], [e, m, e, e], [e, e, m, e], [m, e, m, m]]) for (let i = 0; i < 8; i++) { const t = i / 8; pts.push([x0 + (x1 - x0) * t + r.range(-1, 1), y0 + (y1 - y0) * t + r.range(-1, 1)]); }
  const k = size / 120;
  let s = `<path d="${L.smoothD(pts, true)}" fill="#C8102E"/><rect x="${12 * k}" y="${12 * k}" width="${96 * k}" height="${96 * k}" rx="${4 * k}" fill="none" stroke="#FFF8EC" stroke-width="${2.4 * k}"/>`;
  s += `<g transform="scale(${k})" fill="none" stroke="#FFF8EC" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">`
    // sừng xoắn
    + `<path d="M50,44C46,30 34,24 26,30C20,35 24,44 32,42C37,41 37,35 33,35"/><path d="M70,44C74,30 86,24 94,30C100,35 96,44 88,42C83,41 83,35 87,35"/>`
    // tai cụp
    + `<path d="M46,52C38,52 28,56 24,62C32,64 40,60 46,58"/><path d="M74,52C82,52 92,56 96,62C88,64 80,60 74,58"/>`
    // mặt
    + `<path d="M46,46C52,42 68,42 74,46C76,60 72,80 60,92C48,80 44,60 46,46Z"/>`
    + `<path d="M52,82C56,86 64,86 68,82"/></g>`
    + `<g transform="scale(${k})" fill="#FFF8EC"><circle cx="53" cy="60" r="3.2"/><circle cx="67" cy="60" r="3.2"/><circle cx="56" cy="76" r="1.8"/><circle cx="64" cy="76" r="1.8"/></g>`;
  return S(size, size, s, 'trien-de');
}
// Góc hoa văn mây cuộn
function gocMay(size = 120, color = '#C8962E') {
  const k = size / 120;
  const s = `<g transform="scale(${k})" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">`
    + `<path d="M6,114V30C6,16 16,6 30,6H114"/><path d="M14,114V34C14,22 22,14 34,14H114" stroke-width="1.4"/>`
    + `<path d="M30,52c-10,0 -14,-12 -6,-18c-2,-12 12,-18 20,-10c4,-10 20,-8 20,4c10,0 12,12 4,16"/>`
    + `<path d="M36,40c0,-6 8,-8 10,-3c1,4 -4,5 -5,2"/><path d="M56,36c2,-6 10,-5 10,1"/>`
    + `<path d="M24,70c-6,4 -6,12 0,14c6,2 10,-4 6,-8"/><path d="M70,24c4,-6 12,-6 14,0c2,6 -4,10 -8,6"/>`
    + `</g><circle cx="${f(30 * k)}" cy="${f(30 * k)}" r="${f(4 * k)}" fill="${color}"/>`;
  return S(size, size, s, 'goc-may');
}
// Góc hồi văn (meander)
function gocHoiVan(size = 120, color = '#C8962E') {
  const k = size / 120;
  let d = 'M6,114V6H114';
  d += 'M16,104V16H104';
  // móc hồi văn dọc 2 cạnh
  for (let i = 0; i < 3; i++) { const o = 30 + i * 26; d += `M${o},16v14h12v-8h-6`; d += `M16,${o}h14v12h-8v-6`; }
  return S(size, size, `<g transform="scale(${k})"><path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="square"/><rect x="22" y="22" width="10" height="10" fill="${color}" transform="rotate(45 27 27)"/></g>`, 'goc-hoi-van');
}
// Thẻ vé (khung, chữ sẽ đặt bằng HTML)
function theVe(w = 360, h = 150) {
  const nx = 112;
  const body = `M12,0H${nx - 10}A10,10 0 0 0 ${nx + 10},0H${w - 12}Q${w},0 ${w},12V${h - 12}Q${w},${h} ${w - 12},${h}H${nx + 10}A10,10 0 0 0 ${nx - 10},${h}H12Q0,${h} 0,${h - 12}V12Q0,0 12,0Z`;
  let s = `<defs><clipPath id="ve-c"><path d="${body}"/></clipPath></defs><path d="${body}" fill="#FFF8EC"/>`;
  s += `<g clip-path="url(#ve-c)"><rect width="${nx}" height="${h}" fill="#C8102E"/><rect x="${nx * 0.62}" width="${nx * 0.38}" height="${h}" fill="#A80D26"/>`;
  s += `<path d="M${nx + 20},${h - 8}H${w - 10}" stroke="#C8962E" stroke-width="1" stroke-dasharray="2 4"/>`;
  // hoa mai nhỏ góc phải trên
  s += `<g transform="translate(${w - 26} 22)" style="${L.VARS.mai}"><use href="#mai-hoa" transform="scale(1.3)"/><use href="#mai-nu" transform="translate(-16 6) rotate(-60) scale(1.1)"/><use href="#mai-hoa" transform="translate(-6 18) rotate(30) scale(.9)"/></g></g>`;
  s += `<path d="M${nx},14V${h - 14}" stroke="#C8962E" stroke-width="1.6" stroke-dasharray="4 5"/>`;
  s += `<path d="${body}" fill="none" stroke="#C8962E" stroke-width="1.4"/>`;
  // triện nhỏ trên cuống vé
  s += `<g transform="translate(${nx / 2} ${h / 2})"><circle r="30" fill="none" stroke="#F5C518" stroke-width="1.6"/><circle r="25" fill="none" stroke="#F5C518" stroke-width=".8"/>${CD.fit(CH.word(FONT, 'Xuân'), 0, 0, 36, 22, '#F5C518', 1)}</g>`;
  return S(w, h, `<defs>${L.flowerDefs('mai')}</defs>${s}`, 'the-ve');
}
// Mã QR giả (đủ 3 ô định vị, giữ vùng trống 4 mô-đun)
function qrGia(n = 25, m = 6) {
  const r = rng(2027); const q = 4; const size = (n + q * 2) * m;
  let d = '';
  const finder = (x, y) => { d += `M${(x + q) * m},${(y + q) * m}h${7 * m}v${7 * m}h-${7 * m}zM${(x + q + 1) * m},${(y + q + 1) * m}v${5 * m}h${5 * m}v-${5 * m}zM${(x + q + 2) * m},${(y + q + 2) * m}h${3 * m}v${3 * m}h-${3 * m}z`; };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  const inF = (x, y) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (inF(x, y)) continue; if (r() < 0.47) d += `M${(x + q) * m},${(y + q) * m}h${m}v${m}h-${m}z`; }
  return S(size, size, `<rect width="${size}" height="${size}" rx="6" fill="#FFFFFF"/><path d="${d}" fill="#1A1210" fill-rule="evenodd"/>`, 'qr');
}
// Bao lì xì lớn (thân + nắp tách riêng để làm hiệu ứng mở)
function baoLon(key = FONT) {
  const w = 220, h = 300;
  const than = `<rect width="${w}" height="${h}" rx="14" fill="#C8102E"/><path d="M${w * 0.6},0H${w - 14}Q${w},0 ${w},14V${h - 14}Q${w},${h} ${w - 14},${h}H${w * 0.6}Z" fill="#A80D26"/>`
    + `<rect x="12" y="12" width="${w - 24}" height="${h - 24}" rx="8" fill="none" stroke="#F5C518" stroke-width="2"/><rect x="18" y="18" width="${w - 36}" height="${h - 36}" rx="6" fill="none" stroke="#C8962E" stroke-width="1"/>`
    + `<g transform="translate(${w / 2} ${h * 0.6})"><circle r="46" fill="#F5C518"/><circle r="40" fill="none" stroke="#C8102E" stroke-width="1.4"/>${CD.fit(CH.word(key, 'Lộc'), 0, 2, 58, 50, '#C8102E', 1.2)}</g>`
    + `<g style="${L.VARS.mai}"><use href="#mai-hoa" transform="translate(34 ${h - 34}) scale(1.6)"/><use href="#mai-nu" transform="translate(54 ${h - 30}) rotate(70) scale(1.2)"/><use href="#mai-hoa" transform="translate(${w - 34} ${h - 34}) rotate(20) scale(1.6)"/><use href="#mai-he" transform="translate(${w - 54} ${h - 36}) rotate(-70) scale(1.2)"/></g>`;
  const nap = `<path d="M0,14Q0,0 14,0H${w - 14}Q${w},0 ${w},14V40L${w / 2},${h * 0.36}L0,40Z" fill="#B00E28"/><path d="M8,40L${w / 2},${h * 0.36 - 8}L${w - 8},40" fill="none" stroke="#F5C518" stroke-width="2"/><circle cx="${w / 2}" cy="${h * 0.36 - 14}" r="10" fill="#F5C518"/><circle cx="${w / 2}" cy="${h * 0.36 - 14}" r="5" fill="#C8962E"/>`;
  const defs = `<defs>${L.flowerDefs('mai')}</defs>`;
  return { than: S(w, h, defs + than, 'bao-than'), nap: S(w, h * 0.38, nap, 'bao-nap') };
}
// Pháo hoa rời (cho màn thành công)
function phaoHoaSvg(c1, c2, seed) { return S(160, 160, K.phaoHoa(80, 80, 74, c1, c2, seed, 'phao'), 'phao-hoa'); }
// Ảnh giả lập sân (thẻ cụm sân / ảnh bìa)
function anhSan(kind, w, h) {
  const r = rng(kind === 'bong-da' ? 11 : 12);
  let s = '';
  if (kind === 'bong-da') {
    s += `<defs><linearGradient id="bd-tr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F39A5B"/><stop offset=".45" stop-color="#D9677A"/><stop offset="1" stop-color="#5B3A6E"/></linearGradient></defs>`;
    s += `<rect width="${w}" height="${h}" fill="url(#bd-tr)"/>`;
    const hz = h * 0.46;
    s += `<path d="M0,${hz}H${w}V${h}H0Z" fill="#2F8A3E"/>`;
    for (let i = 0; i < 9; i++) { const y0 = hz + (h - hz) * Math.pow(i / 9, 1.4), y1 = hz + (h - hz) * Math.pow((i + 1) / 9, 1.4); if (i % 2) s += `<path d="M0,${f(y0)}H${w}V${f(y1)}H0Z" fill="#3A9A48"/>`; }
    const cx = w / 2;
    s += `<path d="M${cx - w * 0.32},${hz + 8}L${cx + w * 0.32},${hz + 8}L${w * 1.1},${h}H${-w * 0.1}Z" fill="none" stroke="#FFFFFF" stroke-opacity=".75" stroke-width="2"/><path d="M${cx},${hz + 8}V${h}" stroke="#fff" stroke-opacity=".6" stroke-width="2"/><ellipse cx="${cx}" cy="${f(hz + (h - hz) * 0.5)}" rx="${w * 0.12}" ry="${(h - hz) * 0.16}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>`;
    s += `<path d="M${cx - 40},${hz + 8}v-26h80v26" fill="none" stroke="#fff" stroke-width="3"/>`;
    for (const x of [w * 0.08, w * 0.92]) s += `<path d="M${f(x)},${hz + 10}V${f(hz - h * 0.32)}" stroke="#2A2230" stroke-width="4"/><rect x="${f(x - 16)}" y="${f(hz - h * 0.36)}" width="32" height="10" rx="2" fill="#FFF3C4"/><circle cx="${f(x)}" cy="${f(hz - h * 0.31)}" r="40" fill="#FFF3C4" opacity=".18"/>`;
    s += `<path d="M0,${hz}H${w}" stroke="#1F5E2B" stroke-width="3"/>`;
  } else {
    s += `<rect width="${w}" height="${h}" fill="#3F7A5A"/>`;
    for (let i = 0; i < 14; i++) s += `<circle cx="${f(r() * w)}" cy="${f(r() * h * 0.35)}" r="${f(r.range(20, 46))}" fill="${r() < 0.5 ? '#356B4D' : '#4B8A66'}"/>`;
    const hz = h * 0.34;
    s += `<path d="M0,${hz}H${w}V${h}H0Z" fill="#2D6E86"/>`;
    const tl = w * 0.28, tr = w * 0.72, bl = -w * 0.05, br = w * 1.05;
    s += `<path d="M${tl},${hz + 14}H${tr}L${br},${h - 8}H${bl}Z" fill="#2F6FB8"/><path d="M${tl},${hz + 14}H${tr}L${br},${h - 8}H${bl}Z" fill="none" stroke="#fff" stroke-width="2.4"/>`;
    s += `<path d="M${w / 2},${hz + 14}V${h - 8}" stroke="#fff" stroke-width="2"/>`;
    const ny = hz + (h - hz) * 0.42, nl = tl - (tl - bl) * 0.42, nr = tr + (br - tr) * 0.42;
    s += `<path d="M${f(nl - 6)},${f(ny)}H${f(nr + 6)}" stroke="#1A1210" stroke-width="3"/><path d="M${f(nl - 6)},${f(ny - 26)}H${f(nr + 6)}" stroke="#fff" stroke-width="3"/>`;
    let net = ''; for (let x = nl; x < nr; x += 8) net += `M${f(x)},${f(ny - 26)}V${f(ny)}`; s += `<path d="${net}" stroke="#1A1210" stroke-opacity=".35" stroke-width="1"/>`;
    s += `<path d="M${f(nl - 6)},${f(ny - 28)}V${f(ny + 2)}M${f(nr + 6)},${f(ny - 28)}V${f(ny + 2)}" stroke="#1A1210" stroke-width="4"/>`;
    s += `<circle cx="${f(w * 0.36)}" cy="${f(h * 0.82)}" r="6" fill="#E8F04A"/>`;
  }
  // lớp ánh sáng ảnh chụp
  s += `<defs><linearGradient id="${kind}-anh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${kind}-anh)"/>`;
  return S(w, h, s, 'anh-san');
}
// Cành mai góc thẻ (từ góc trên phải chĩa xuống)
function canhGoc(kind = 'mai') {
  const r = rng(77);
  const t = L.tree([[190, -6], [150, 10], [100, 22], [56, 42], [24, 70]], 11, r, { depth: 2, gap: 40, t0: 0.2, len: (len, d, rr) => (d === 0 ? rr.range(30, 56) : rr.range(16, 28)), dir: (ang, side, d, rr) => ang + side * rr.range(0.5, 1), droop: () => 0.06, wk: 0.55 });
  L.setPrec(0); const wood = L.drawLimbs(t.limbs, '#4A2A20', '#76472F', r); L.setPrec(1);
  const fl = L.bloomsOn(t.twigs.concat([{ spine: [[190, -6], [150, 10], [100, 22], [56, 42], [24, 70]], w: 2 }]), r, { scale: 1.15, space: 15, from: 0.1 });
  const U = L.useFlowers(fl, kind);
  return S(190, 130, `<defs>${L.flowerDefs(kind)}</defs><g style="${L.VARS[kind + 'Sau']}">${U.back}</g>${wood}<g style="${L.VARS[kind]}">${U.front}</g>`, 'canh-goc');
}
// Lề hai bên (>=1440): dây ô thoi xen đèn lồng treo từ trên
function le(side = 'trai') {
  const W = 240, H = 720;
  const cau = side === 'trai' ? 'Phúc lộc đầy nhà' : 'An khang thịnh vượng';
  const od = CD.oThoi(words(cau), { d: 76, gap: 10, extra: 1.2 });
  const xO = side === 'trai' ? 46 : W - 46 - od.w;
  let s = `<defs>${L.lanternDef('den-le')}</defs>`;
  s += `<g class="lac" style="transform-origin:${xO + od.w / 2}px 0px"><g transform="translate(${xO} 0)">${od.svg}</g></g>`;
  const xL = side === 'trai' ? 176 : 64;
  s += `<g class="lac" style="transform-origin:${xL}px 0px"><path d="M${xL},0V${300}" stroke="#C8962E" stroke-width="2"/><use href="#den-le" transform="translate(${xL} 130) scale(1.3)"/><use href="#den-le" transform="translate(${xL} 270) scale(.9)"/></g>`;
  const xS = side === 'trai' ? 216 : 24;
  s += `<g class="lac" style="transform-origin:${xS}px 0px"><path d="M${xS},0V40" stroke="#C8962E" stroke-width="1.6"/>${CD.tuaRua(xS, 40, '#C8102E', '#F5C518', 0.9)}</g>`;
  // dải hoa văn trên cùng
  s += `<path d="M0,3H${W}" stroke="#C8962E" stroke-width="4"/>`;
  return S(W, H, s, `le le-${side}`);
}
module.exports = { trienXuan, trienDe, gocMay, gocHoiVan, theVe, qrGia, baoLon, phaoHoaSvg, anhSan, canhGoc, le, words };
