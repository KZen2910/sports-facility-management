// Dựng toàn bộ hình cảnh vật v3 vào ../scene và gói cho trang xem trước.
// Chạy: NODE_PATH=<node_modules có opentype.js> FONT_DIR=<thư mục font> node build.js
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const Hero = require('./hero');
const D = require('./do-hoa');
const CH = require('./chu');
const L = require('./lib');
const K = require('./canh');
const CD = require('../scene/cau-doi');
const NT = require('./net-tam');

const OUT = path.join(__dirname, '..', 'scene');
const MAS = path.join(__dirname, '..', 'mascots');
const gz = (s) => zlib.gzipSync(Buffer.from(s), { level: 9 }).length;
const files = {};
const put = (name, svg) => { files[name] = svg; };

for (const m of ['sang', 'toi']) { put(`hero-${m}-1440`, Hero.desktop(m)); put(`hero-${m}-375`, Hero.mobile(m)); }
put('le-trai', D.le('trai')); put('le-phai', D.le('phai'));
// câu đối mẫu (font chính) – trang xem trước dựng lại theo font được chọn
put('cau-doi-o-thoi-van-su-nhu-y', CD.wrap(CD.oThoi(D.words('Vạn sự như ý'), { extra: 1.2 })));
put('cau-doi-cuon-an-khang-thinh-vuong', CD.wrap(CD.cuon(D.words('An khang thịnh vượng'), { extra: 1.2 })));
const sv = (w, h, b, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs}${b}</svg>`;
put('cay-quat', sv(180, 290, K.cayQuat(90, 280, 1)));
put('cay-li-xi', sv(200, 330, K.cayLiXi(100, 320, 1.15, 8)));
put('banh-chung', sv(100, 90, K.banhChung(48, 80, 60)));
put('mam-ngu-qua', sv(160, 112, K.mamNguQua(80, 104, 1)));
put('noi-banh-chung', sv(400, 360, K.bepNoi(200, 340, 1, 'nb')));
put('canh-mai-goc', D.canhGoc('mai'));
put('canh-dao-goc', D.canhGoc('dao'));
put('anh-bong-da', D.anhSan('bong-da', 1200, 360));
put('anh-pickleball', D.anhSan('pickleball', 400, 240));
put('trien-xuan', D.trienXuan(140));
put('trien-de', D.trienDe(120));
put('goc-may-cuon', D.gocMay(120));
put('goc-hoi-van', D.gocHoiVan(120));
put('the-ve', D.theVe());
put('qr-gia', D.qrGia());
const bao = D.baoLon(); put('bao-li-xi-than', bao.than); put('bao-li-xi-nap', bao.nap);
put('phao-hoa-vang', D.phaoHoaSvg('#F5C518', '#FFE59A', 3));
put('phao-hoa-hong', D.phaoHoaSvg('#F2A1B3', '#FFD6E0', 4));
put('phao-hoa-do', D.phaoHoaSvg('#FF5A5F', '#F5C518', 9));

const size = {};
for (const [k, v] of Object.entries(files)) { fs.writeFileSync(path.join(OUT, k + '.svg'), v); size[k] = { raw: Buffer.byteLength(v), gz: gz(v) }; }
// nhân vật (agent khác vẽ): chỉ đo dung lượng nếu đã có
const MASCOTS = ['lan-mua', 'de-om-mai', 'de-canh-bep', 'de-gio-cau-doi', 'de-trao-li-xi', 'de-chap-tay', 'de-ngo-ngac', 'de-nho-64', 'rai-ca-cau-doi', 'rai-ca-li-xi', 'rai-ca-canh-dao'];
const mas = {};
for (const m of MASCOTS) { const p = path.join(MAS, m + '.svg'); if (fs.existsSync(p)) { const v = fs.readFileSync(p, 'utf8'); mas[m] = { raw: Buffer.byteLength(v), gz: gz(v) }; } }
// dữ liệu chữ cho bộ chọn font
const chu = { fonts: CH.FONTS.map(({ key, name, by, url }) => ({ key, name, by, url })), cau: CH.CAU, w: {} };
const all = new Set(); CH.CAU.forEach((c) => c.split(' ').forEach((w) => all.add(CH.hoa(w)))); ['Lộc', 'Xuân'].forEach((w) => all.add(w));
(async () => {
  // đường tâm từng ký tự (viết tay theo nét)
  for (const F of CH.FONTS) {
    chu.w[F.key] = {};
    const runs = {}, glyphs = {};
    for (const w of all) { runs[w] = CH.run(F.key, w); for (const g of runs[w]) glyphs[g.id] = g; }
    const net = await NT.netCho(Object.values(glyphs).filter((g) => g.x2 > g.x1).map((g) => ({ id: g.id, d: g.d, x1: g.x1, x2: g.x2, y1: g.y1, y2: g.y2 })));
    for (const w of all) {
      const r = CH.word(F.key, w); let rmax = 0;
      const n = runs[w].map((g) => { const k = net[g.id]; if (!k) return []; rmax = Math.max(rmax, k.r); return k.s.map((poly) => 'M' + poly.map(([x, y]) => Math.round((x + g.gx) * 10) / 10 + ',' + y).join('L')); }).filter((c) => c.length);
      chu.w[F.key][w] = { d: r.d, w: Math.round(r.w), x1: Math.round(r.x1), x2: Math.round(r.x2), y1: Math.round(r.y1), y2: Math.round(r.y2), n, r: rmax };
    }
    console.log('duong tam', F.key, Object.keys(glyphs).length, 'glyph');
  }
  fs.writeFileSync(path.join(OUT, 'chu-data.js'), 'window.CHU=' + JSON.stringify(chu) + ';\n');
})();
fs.writeFileSync(path.join(OUT, 'bundle.js'), '// Tự sinh bởi tools/build.js – không sửa tay\nwindow.TET=' + JSON.stringify({ svg: files, size, mascots: mas, built: new Date().toISOString() }) + ';\n');
const pad = (s, n) => (s + ' '.repeat(n)).slice(0, n);
for (const [k, v] of Object.entries(size)) console.log(pad(k, 36), (v.raw / 1024).toFixed(1).padStart(6), 'KB', (v.gz / 1024).toFixed(1).padStart(6), 'KB gz');
console.log('nhan vat da co:', Object.keys(mas).join(', ') || '(chua co)');
