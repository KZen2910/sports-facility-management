// Chụp ảnh cuối: Hero các khổ, 3 phương án nền, khung hình pháo hoa, câu đối đang viết.
// node chup-cuoi.js <thu-muc-ra>
const path = require('path');
const { chromium } = require(process.env.PW || 'D:/Projects/sports-facility-management/web/node_modules/playwright');

(async () => {
  const out = process.argv[2] || path.join(__dirname, '../shots');
  const b = await chromium.launch();
  const url = 'file:///' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/');
  const mo = async (w) => {
    const p = await b.newPage({ viewport: { width: w, height: 900 } });
    await p.goto(url);
    await p.waitForTimeout(900);
    return p;
  };
  const hero = async (p, ten) => (await p.$('#khung')).screenshot({ path: path.join(out, ten + '.png') });
  const choDen = async (p, t0, ms) => { const w = ms - (Date.now() - t0); if (w > 0) await p.waitForTimeout(w); };

  let p = await mo(1500);
  for (const n of ['a', 'c', 'b']) {
    await p.click(`[data-nen="${n}"]`);
    await p.waitForTimeout(400);
    await hero(p, n === 'b' ? 'hero-sang-1440' : `hero-sang-1440-nen-${n}`);
  }
  await p.click('[data-che-do=toi]');
  let t = Date.now();
  let i = 0;
  for (const ms of [1000, 1900, 2500, 3100, 3800]) {
    await choDen(p, t, ms);
    await hero(p, 'phao-toi-' + ++i);
    console.log('phao', i, Date.now() - t);
  }
  await p.waitForTimeout(1500);
  await hero(p, 'hero-toi-1440');
  await p.click('[data-kho="375"]');
  await p.waitForTimeout(1500);
  await hero(p, 'hero-toi-375');
  await p.click('[data-che-do=sang]');
  await p.waitForTimeout(1500);
  await hero(p, 'hero-sang-375');
  await p.close();

  p = await mo(1500);
  await (await p.$$('section.muc'))[1].scrollIntoViewIfNeeded();
  await p.click('#nut-viet');
  t = Date.now();
  i = 0;
  for (const ms of [900, 2200, 3800, 9500]) {
    await choDen(p, t, ms);
    await p.screenshot({ path: path.join(out, `cau-doi-viet-${++i}.png`) });
    console.log('viet', i, Date.now() - t);
  }
  await p.close();

  p = await mo(1960);
  await p.click('[data-kho="1920"]');
  await p.waitForTimeout(900);
  await hero(p, 'hero-sang-1920-le');
  await b.close();
})();
