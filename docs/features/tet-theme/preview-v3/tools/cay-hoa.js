// Cành mai / đào lớn bám mép trên của banner (Hero) và cành nhỏ (góc thẻ).
'use strict';
const L = require('./lib');
const { f, rng, tree, drawLimbs, bloomsOn, useFlowers, sample, at } = L;

// Bố cục cho 1440x520 (desktop) và 375x580 (mobile)
const LAYOUT = {
  d: {
    seed: 27,
    roots: [
      // thân chính: vào từ góc trên trái, ôm mép trên rồi vươn sang phải
      { spine: [[-90, 210], [-20, 112], [60, 52], [190, 22], [360, 20], [540, 36], [700, 30], [860, 48], [990, 84]], w0: 78, w1: 3, gap: 46 },
      // nhánh rủ dọc mép trái
      { spine: [[34, 84], [74, 140], [66, 200], [96, 250]], w0: 24, w1: 2.5, gap: 44 },
      // nhánh phụ trên trái
      { spine: [[150, 34], [230, 70], [300, 130], [330, 190]], w0: 16, w1: 2, gap: 42 },
    ],
    zone: (x, y) => (x < 250 ? y < 280 : x < 330 ? y < 320 : x < 420 ? y < 230 : x < 1010 ? y < 118 : y < 130) && x < 1060,
    lanterns: [[262, 222, 1.15], [452, 140, 0.95], [986, 112, 0.75]],
  },
  m: {
    seed: 31,
    roots: [
      { spine: [[-50, 120], [0, 56], [70, 22], [170, 16], [270, 34], [330, 62]], w0: 44, w1: 2.5, gap: 40 },
      { spine: [[14, 52], [30, 96], [24, 134], [38, 168]], w0: 14, w1: 2, gap: 40 },
    ],
    zone: (x, y) => (x < 34 ? y < 132 : y < 92) && x < 360,
    lanterns: [[262, 86, 0.62]],
  },
};

function blossomBranch(kind, v, opts = {}) {
  const lay = LAYOUT[v];
  const r = rng(lay.seed + (opts.seedAdd || 0));
  const limbs = [], twigs = [];
  for (const root of lay.roots) {
    const t = tree(root.spine, root.w0, r, {
      depth: 3, w1: root.w1, gap: root.gap, t0: 0.12,
      dir: (ang, side, depth, rr, p) => {
        // phần lớn nhánh con chĩa / rủ xuống, một số vươn lên khỏi mép
        const up = rr() < (depth === 0 ? 0.32 : 0.18);
        if (up) return -Math.PI / 2 + rr.range(-0.9, 0.9);
        return ang + Math.abs(side) * rr.range(0.5, 1.15) * (Math.cos(ang) >= 0 ? 1 : -1);
      },
      len: (len, depth, rr, t, p, dir) => {
        const base = depth === 0 ? rr.range(60, 150) : depth === 1 ? rr.range(30, 80) : rr.range(16, 40);
        const down = Math.sin(dir) > 0.2;
        // giữ trống vùng giữa banner
        const lim = !lay.zone(p[0] + Math.cos(dir) * base, p[1] + Math.sin(dir) * base);
        return down && lim ? base * 0.45 : base;
      },
      droop: (depth) => 0.04 + depth * 0.03,
      wk: 0.55,
    });
    limbs.push(...t.limbs); twigs.push(...t.twigs);
  }
  const knots = [];
  L.setPrec(0);
  const wood = drawLimbs(limbs, opts.wood || '#4A2A20', opts.woodHi || '#76472F', r, { knotList: knots });
  let knotS = knots.map(([x, y, s]) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * 1.4)}" ry="${f(s * 0.8)}" fill="#33190F"/>`).join('');
  // hoa
  const scale = v === 'd' ? 1.25 : 1.05;
  let fl = bloomsOn(twigs, r, { scale, space: v === 'd' ? 19 : 17, from: 0.4, dens: 1 });
  // hoa nở dọc cành lớn
  for (const Lb of limbs.filter((l) => l.depth <= 1)) {
    const S = sample(Lb.spine, 6);
    for (let k = 0; k < S.length; k += 5) if (r() < 0.22) { const p = S[k]; fl.push({ x: p[0] + r.range(-6, 6), y: p[1] + r.range(-8, 8), s: scale * r.range(0.8, 1.4), rot: r.range(0, 72), type: r() < 0.8 ? 'hoa' : 'nu', back: r() < 0.4 }); }
  }
  fl = fl.filter((b) => b.y > -12 && b.x > -12);
  const U = useFlowers(fl, kind);
  L.setPrec(1);
  // lá non lác đác
  let la = '';
  fl.filter((b) => b.type !== 'hoa').forEach((b, i) => { if (i % 4 === 0) la += `<use href="#${kind}-la" transform="translate(${f(b.x)} ${f(b.y)}) rotate(${Math.round(b.rot + 120)}) scale(${(scale * 0.9).toFixed(2)})"/>`; });
  const vb = L.VARS[kind + 'Sau'], vf = L.VARS[kind];
  return {
    svg: `<g style="${vb}">${U.back}</g>${wood}${knotS}<g style="${vf}">${la}${U.front}</g>`,
    lanterns: lay.lanterns,
    limbs,
    count: fl.length,
  };
}
// Treo đèn lồng: dây từ cành lớn gần nhất xuống
function hangLanterns(list, limbs, id) {
  let s = '';
  for (const [x, y, sc] of list) {
    // tìm điểm cành gần nhất phía trên
    let best = null;
    for (const Lb of limbs) { if (Lb.w0 < 5) continue; for (const p of sample(Lb.spine, 8)) if (p[1] < y - 40 && Math.abs(p[0] - x) < 40 && (!best || p[1] > best[1])) best = p; }
    const top = best ? best[1] + 2 : 0;
    s += `<g class="lac" style="transform-origin:${f(x)}px ${f(top)}px"><path d="M${f(x)},${f(top)}V${f(y - 30 * sc)}" stroke="#C8962E" stroke-width="1.4"/><use href="#${id}" transform="translate(${f(x)} ${f(y)}) scale(${sc})"/></g>`;
  }
  return s;
}
module.exports = { blossomBranch, hangLanterns, LAYOUT };
