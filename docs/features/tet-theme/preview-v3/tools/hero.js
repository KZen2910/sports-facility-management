// Ghép Hero Sáng / Tối, desktop 1440x520 và mobile 375x580.
'use strict';
const L = require('./lib');
const H = require('./cay-hoa');
const K = require('./canh');
const { f } = L;
const nearY = (S, x) => { let b = S[0]; for (const p of S) if (Math.abs(p[0] - x) < Math.abs(b[0] - x) && p[1] < 120) b = p; return b[1]; };
function svg(w, h, body, cls) { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="${cls}" preserveAspectRatio="xMidYMid slice"${cls.includes('sang') ? ' style="--vien:#D9921C"' : ''}>${body}</svg>`; }
function san(w, h, y, night) {
  return `<path d="M0,${y}H${w}V${h}H0Z" fill="${night ? '#2A0E24' : '#7C0A1A'}"/><path d="M0,${y}H${w}" stroke="#C8962E" stroke-width="2" opacity="${night ? 0.5 : 0.8}"/>`
    + `<path d="M0,${y + 7}H${w}" stroke="#C8962E" stroke-width="1" stroke-dasharray="10 6" opacity="${night ? 0.3 : 0.5}"/>`;
}
const GLOW = `<radialGradient id="quang-den"><stop offset="0" stop-color="#FFB347" stop-opacity=".55"/><stop offset=".45" stop-color="#FF7A2F" stop-opacity=".22"/><stop offset="1" stop-color="#FF7A2F" stop-opacity="0"/></radialGradient>`;

function desktop(mode) {
  const W = 1440, Hh = 520, night = mode === 'toi', kind = night ? 'dao' : 'mai';
  let b = night ? K.nenToi(W, Hh, 'td') : K.nenSang(W, Hh, 'sd');
  const defs = `<defs>${L.flowerDefs(kind)}${L.lanternDef(night ? 'den-t' : 'den-s', night)}${night ? GLOW : ''}</defs>`;
  if (night) {
    b += K.trang(1074, 96, 34, 'td');
  } else {
    
  }
  b += san(W, Hh, 488, night);
  // cây nêu
  const neu = K.cayNeu([[1400, 540], [1399, 300], [1394, 130], [1380, 52], [1342, 18], [1272, 8], [1206, 18], [1166, 52], [1150, 92]], 15, 6, night);
  b += `<g id="cay-neu">${neu.svg}${K.chuongGio(1314, nearY(neu.S, 1314) + 3, 64)}${K.oThoiTreo(1246, nearY(neu.S, 1246) + 3, 112, 1.05)}${K.chuongGio(1192, nearY(neu.S, 1192) + 3, 40, 0.8)}</g>`;
  // cành hoa + đèn
  const br = H.blossomBranch(kind, 'd');
  b += `<g id="canh-hoa">${br.svg}${H.hangLanterns(br.lanterns, br.limbs, night ? 'den-t' : 'den-s')}</g>`;
  // vật dưới
  if (night) {
    b += `<g id="cay-li-xi">${K.cayLiXi(1262, 506, 1.15, 8)}</g>`;
    b += `<g id="bep">${K.bepNoi(350, 500, 0.86, 'bnd')}</g>`;
  } else {
    b += `<g id="cay-quat">${K.cayQuat(1262, 508, 0.95)}</g><g id="mam">${K.mamNguQua(1092, 504, 1.2)}</g>`;
    b += `<g id="banh"><ellipse cx="322" cy="510" rx="86" ry="7" fill="#000" opacity=".2"/>${K.banhChung(356, 482, 64)}${K.banhChung(300, 510, 80)}</g>`;
  }
  b += K.canhRoi(kind, W, Hh, 22, night ? 44 : 33, (x, y) => (x < 430 || x > 1010 || y < 110) && y < 470);
  return svg(W, Hh, defs + b, `hero hero-${mode}`);
}
function mobile(mode) {
  const W = 375, Hh = 580, night = mode === 'toi', kind = night ? 'dao' : 'mai';
  let b = night ? K.nenToi(W, Hh, 'tm') : K.nenSang(W, Hh, 'sm');
  const defs = `<defs>${L.flowerDefs(kind)}${L.lanternDef(night ? 'den-t' : 'den-s', night)}${night ? GLOW : ''}</defs>`;
  if (night) b += K.trang(326, 150, 18, 'tm');
  b += san(W, Hh, 552, night);
  const br = H.blossomBranch(kind, 'm');
  b += `<g id="canh-hoa">${br.svg}${H.hangLanterns(br.lanterns, br.limbs, night ? 'den-t' : 'den-s')}</g>`;
  if (night) b += `<g id="bep">${K.bepNoi(316, 566, 0.4, 'bnm')}</g>`;
  else b += `<g id="mam">${K.mamNguQua(318, 564, 0.5)}</g><g id="banh">${K.banhChung(112, 572, 36)}</g>`;
  b += K.canhRoi(kind, W, Hh, 9, night ? 45 : 34, (x, y) => (y < 130 || x < 40 || x > 335) && y < 540);
  return svg(W, Hh, defs + b, `hero hero-${mode}`);
}
module.exports = { desktop, mobile };
