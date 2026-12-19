// Chụp file HTML/SVG bằng Playwright (file://, không mở server).
// Chạy: node shot.cjs <file.html|svg> <out.png> [width] [height]
// Dùng playwright có sẵn trong web/node_modules (chỉ đọc, không cài thêm).
const path = require('node:path');
const { chromium } = require(path.resolve(__dirname, '../../../../../../web/node_modules/playwright'));

(async () => {
  const [src, out, w = '900', h = '700'] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  await page.goto('file:///' + path.resolve(src).replace(/\\/g, '/'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
  console.log(out);
})();
