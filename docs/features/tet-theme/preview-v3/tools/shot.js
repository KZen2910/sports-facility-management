// Chụp ảnh bằng Playwright qua file:// (không mở server).
// node shot.js <file.html|svg> <out.png> <w> <h> [selector] [js-truoc-khi-chup] [cho-ms]
const path=require('path');
const {chromium}=require(process.env.PW||'D:/Projects/sports-facility-management/web/node_modules/playwright');
(async()=>{const [f,out,w,h,sel,js,wait]=process.argv.slice(2);
const b=await chromium.launch();const p=await b.newPage({viewport:{width:+w||1440,height:+h||900},deviceScaleFactor:+(process.env.DPR||1)});
const logs=[];p.on('console',m=>{if(m.type()==='error')logs.push(m.text())});p.on('pageerror',e=>logs.push(e.message));
await p.goto('file:///'+path.resolve(f).replace(/\\/g,'/'));
if(js)await p.evaluate(js);await p.waitForTimeout(+wait||400);
if(sel)await (await p.$(sel)).screenshot({path:out,animations:'disabled',timeout:60000});else await p.screenshot({path:out,clip:process.env.CLIP?(([x,y,width,height])=>({x,y,width,height}))(process.env.CLIP.split(',').map(Number)):undefined,fullPage:(process.env.FULL==='1'),animations:'disabled',timeout:60000});
if(logs.length)console.log('LOI:',logs.join('\n'));await b.close();})();
