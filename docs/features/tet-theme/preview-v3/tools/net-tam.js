// Tạo đường tâm (centerline) cho từng glyph để làm mask "viết tay theo nét".
// Cách làm: vẽ glyph lên canvas (Chromium headless qua Playwright, file tạm), làm mảnh Zhang–Suen,
// dò đường đi trên khung xương (ưu tiên đi thẳng ở chỗ rẽ nhánh), sắp thứ tự nét: thân chữ trái→phải,
// rồi dấu phía trên, rồi dấu phía dưới. Trả về các polyline theo đơn vị font cỡ 100 + bán kính nét lớn nhất.
'use strict';
const PW = process.env.PW || 'D:/Projects/sports-facility-management/web/node_modules/playwright';
const SC = 2.4; // 1 đơn vị (cỡ 100) = 2.4 px khi làm mảnh

// Chạy trong trình duyệt
function xuLy(ds) {
  const out = {};
  for (const g of ds) {
    const pad = 8, W = Math.ceil((g.x2 - g.x1) * g.sc) + pad * 2, H = Math.ceil((g.y2 - g.y1) * g.sc) + pad * 2;
    if (W < 4 || H < 4) { out[g.id] = { s: [], r: 0 }; continue; }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.setTransform(g.sc, 0, 0, g.sc, pad - g.x1 * g.sc, pad - g.y1 * g.sc); c.fill(new Path2D(g.d));
    const px = c.getImageData(0, 0, W, H).data; const A = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) A[i] = px[i * 4 + 3] > 110 ? 1 : 0;
    // khoảng cách (chamfer 3-4) để biết độ dày nét
    const D = new Float32Array(W * H); for (let i = 0; i < W * H; i++) D[i] = A[i] ? 1e9 : 0;
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : D[y * W + x]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!A[i]) continue; D[i] = Math.min(D[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4); }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!A[i]) continue; D[i] = Math.min(D[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4); }
    let maxR = 0; for (let i = 0; i < W * H; i++) if (A[i] && D[i] / 3 > maxR) maxR = D[i] / 3;
    // Zhang–Suen
    const S = A.slice(); const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : S[y * W + x]);
    let doi = true;
    while (doi) {
      doi = false;
      for (const buoc of [0, 1]) {
        const xoa = [];
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          if (!S[y * W + x]) continue;
          const p = [get(x, y - 1), get(x + 1, y - 1), get(x + 1, y), get(x + 1, y + 1), get(x, y + 1), get(x - 1, y + 1), get(x - 1, y), get(x - 1, y - 1)];
          const b = p.reduce((a, v) => a + v, 0); if (b < 2 || b > 6) continue;
          let a = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) a++; if (a !== 1) continue;
          if (buoc === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue;
          xoa.push(y * W + x);
        }
        if (xoa.length) { doi = true; for (const i of xoa) S[i] = 0; }
      }
    }
    // đồ thị 8 lân cận
    const nb = (i) => { const x = i % W, y = (i / W) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && S[yy * W + xx]) r.push(yy * W + xx); } return r; };
    const diem = []; for (let i = 0; i < W * H; i++) if (S[i]) diem.push(i);
    // thành phần liên thông
    const comp = new Int32Array(W * H).fill(-1); const comps = [];
    for (const i of diem) { if (comp[i] >= 0) continue; const id = comps.length, st = [i], ds2 = []; comp[i] = id; while (st.length) { const v = st.pop(); ds2.push(v); for (const n of nb(v)) if (comp[n] < 0) { comp[n] = id; st.push(n); } } comps.push(ds2); }
    const daDi = new Set(); const key = (a, b) => (a < b ? a * W * H + b : b * W * H + a);
    const xy = (i) => [i % W, (i / W) | 0];
    const toU = (i) => { const [x, y] = xy(i); return [(x - pad) / g.sc + g.x1, (y - pad) / g.sc + g.y1]; };
    const ketQua = [];
    comps.forEach((ds2, ci) => {
      const segs = [];
      const conCanh = (v) => nb(v).some((n) => !daDi.has(key(v, n)));
      const di = (start) => {
        const p = [start]; let cur = start, truoc = -1;
        for (;;) {
          const cand = nb(cur).filter((n) => !daDi.has(key(cur, n))); if (!cand.length) break;
          let best = cand[0];
          if (truoc >= 0) { const [x0, y0] = xy(truoc), [x1, y1] = xy(cur); const a0 = Math.atan2(y1 - y0, x1 - x0); let bd = 9; for (const n of cand) { const [x2, y2] = xy(n); let d = Math.abs(Math.atan2(y2 - y1, x2 - x1) - a0); if (d > Math.PI) d = 2 * Math.PI - d; if (d < bd) { bd = d; best = n; } } }
          // đánh dấu cả các cạnh chéo thừa quanh điểm để không sinh nhánh vụn
          daDi.add(key(cur, best)); for (const n of cand) if (n !== best && nb(best).includes(n)) daDi.add(key(cur, n));
          p.push(best); truoc = cur; cur = best;
        }
        return p;
      };
      const diemCuoi = () => ds2.filter((v) => conCanh(v) && nb(v).length === 1);
      let vong = 0;
      while (ds2.some(conCanh) && vong++ < 60) {
        let dc = diemCuoi();
        let start;
        if (dc.length) { dc.sort((a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return (ax + ay * 0.6) - (bx + by * 0.6); }); start = dc[0]; }
        else { const cl = ds2.filter(conCanh); cl.sort((a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return (ay - ax * 0.3) - (by - bx * 0.3); }); start = cl[0]; }
        const p = di(start); if (p.length >= 4 || segs.length === 0) segs.push(p);
      }
      if (!segs.length) segs.push([ds2[0], ds2[0]]);
      // đơn giản hoá (RDP)
      const rdp = (pts, e) => { if (pts.length < 3) return pts; const [a, b] = [pts[0], pts[pts.length - 1]];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2.5 / g.sc) { let fi = 1, fd = 0; for (let i = 1; i < pts.length - 1; i++) { const d = Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]); if (d > fd) { fd = d; fi = i; } } if (fd > 0) return rdp(pts.slice(0, fi + 1), e).slice(0, -1).concat(rdp(pts.slice(fi), e)); } let md = 0, mi = 0; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L; if (d > md) { md = d; mi = i; } } return md > e ? rdp(pts.slice(0, mi + 1), e).slice(0, -1).concat(rdp(pts.slice(mi), e)) : [a, b]; };
      const polys = segs.map((s) => { let u = rdp(s.map(toU), 0.9 / g.sc * 2.4); if (u.length === 1) u = [u[0], [u[0][0] + 0.3, u[0][1]]]; if (u.length === 2 && u[0][0] === u[1][0] && u[0][1] === u[1][1]) u[1] = [u[1][0] + 0.3, u[1][1]]; return u; });
      let x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9; for (const v of ds2) { const [x, y] = toU(v); x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
      ketQua.push({ polys, n: ds2.length, x1, x2, y1, y2 });
    });
    // thứ tự: thân chữ trái→phải, dấu trên (theo y), dấu dưới
    const lon = Math.max(...ketQua.map((k) => k.n), 1);
    ketQua.forEach((k) => { const nho = k.n < lon * 0.3; k.loai = !nho ? 0 : (k.y2 < -30 ? 1 : (k.y1 > -8 ? 2 : 0)); });
    ketQua.sort((a, b) => a.loai - b.loai || (a.loai === 0 ? a.x1 - b.x1 : a.y1 - b.y1));
    out[g.id] = { s: ketQua.flatMap((k) => k.polys.map((p) => p.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]))), r: Math.round(maxR / g.sc * 10) / 10 };
  }
  return out;
}

// glyphs: [{id, d (path cỡ 100, gốc 0,0), x1,x2,y1,y2}]
async function netCho(glyphs) {
  const { chromium } = require(PW);
  const b = await chromium.launch(); const p = await b.newPage();
  const res = await p.evaluate(xuLy, glyphs.map((g) => ({ ...g, sc: SC })));
  await b.close();
  return res;
}
module.exports = { netCho };
