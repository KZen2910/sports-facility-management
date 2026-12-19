// Chụp từng mục của trang xem trước (file://), câu đối chờ 10 s cho viết xong. node chup-muc.js <thu-muc-ra> [che-do] [kho] [giam]
const path = require('path');
const { chromium } = require(process.env.PW || 'D:/Projects/sports-facility-management/web/node_modules/playwright');
(async () => {
  const [out, cheDo = 'sang', kho = '1440', giam] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: kho === '1920' ? 1960 : 1500, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
  const loi = []; p.on('pageerror', (e) => loi.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') loi.push(m.text()); });
  await p.goto('file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/'));
  await p.waitForTimeout(800);
  if (giam) await p.click('#nut-giam');
  if (cheDo === 'toi') await p.click('[data-che-do=toi]');
  if (kho !== '1440') await p.click(`[data-kho="${kho}"]`);
  await p.waitForTimeout(1200);
  const muc = await p.$$('section.muc');
  for (let i = 0; i < muc.length; i++) {
    await muc[i].scrollIntoViewIfNeeded(); if (i === 1) await p.click('#nut-viet'); await p.waitForTimeout(i === 0 ? 300 : i === 1 ? 10000 : 2600);
    await muc[i].screenshot({ path: path.join(out, `muc-${i}-${cheDo}-${kho}${giam ? '-giam' : ''}.png`) });
  }
  if (loi.length) console.log('LOI:\n' + loi.join('\n'));
  await b.close();
})();
