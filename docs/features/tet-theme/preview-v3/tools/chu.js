// Chuyển chữ tiếng Việt thành path SVG (không tải font trên web).
// Font OFL tải về thư mục FONT_DIR (xem tai-font.sh). Cần opentype.js (cài ngoài dự án, NODE_PATH).
'use strict';
const path = require('path');
const ot = require('opentype.js');
const FONT_DIR = process.env.FONT_DIR; // bắt buộc: thư mục chứa font đã tải bằng tai-font.sh
const FONTS = [
  { key: 'pacifico', name: 'Pacifico', file: 'Pacifico-Regular.ttf', by: 'Vernon Adams, Jacques Le Bailly, Botjo Nikoltchev, Ani Petrova', url: 'https://github.com/google/fonts/tree/main/ofl/pacifico' },
  { key: 'dancing', name: 'Dancing Script', file: 'DancingScript[wght].ttf', by: 'Impallari Type', url: 'https://github.com/google/fonts/tree/main/ofl/dancingscript' },
  { key: 'charm', name: 'Charm Bold', file: 'Charm-Bold.ttf', by: 'Cadson Demak', url: 'https://github.com/google/fonts/tree/main/ofl/charm' },
  { key: 'lobster', name: 'Lobster', file: 'Lobster-Regular.ttf', by: 'Pablo Impallari', url: 'https://github.com/google/fonts/tree/main/ofl/lobster' },
];
const CAU = ['Vạn sự như ý', 'An khang thịnh vượng', 'Phú quý vinh hoa', 'Hòa khí cát tường', 'Tấn tài tấn lộc', 'Chúc mừng năm mới', 'Phúc lộc đầy nhà', 'Xuân an khang', 'Cung chúc tân xuân', 'Đắc lộc đắc tài', 'Tài lộc dồi dào', 'Năm mới bình an'];
const hoa = (w) => w[0].toUpperCase() + w.slice(1);
const cache = {};
function font(key) { const F = FONTS.find((x) => x.key === key); if (!cache[key]) cache[key] = ot.loadSync(path.join(FONT_DIR, F.file)); return cache[key]; }
// path của một chữ, cỡ 100, gốc trái - đường cơ sở
function word(key, txt, size = 100, dec = 1) {
  const F = font(key); const p = F.getPath(txt, 0, 0, size, { kerning: true });
  const bb = p.getBoundingBox();
  return { d: p.toPathData(dec), w: F.getAdvanceWidth(txt, size, { kerning: true }), x1: bb.x1, x2: bb.x2, y1: bb.y1, y2: bb.y2 };
}
// path từng ký tự (dùng cho vòng chữ của triện)
function glyphs(key, txt, size) { const F = font(key); return [...txt].map((c) => { const p = F.getPath(c, 0, 0, size); return { c, d: p.toPathData(1), w: F.getAdvanceWidth(c, size) }; }); }
// các glyph của một chữ kèm vị trí x (cỡ 100) – dùng để ghép đường tâm từng ký tự
function run(key, txt) {
  const F = font(key); const out = [];
  F.forEachGlyph(txt, 0, 0, 100, { kerning: true }, (g, gx) => { const p = g.getPath(0, 0, 100); const bb = p.getBoundingBox(); out.push({ id: g.index, gx, d: p.toPathData(2), x1: bb.x1, x2: bb.x2, y1: bb.y1, y2: bb.y2 }); });
  return out;
}
module.exports = { FONTS, CAU, hoa, word, glyphs, font, run };
