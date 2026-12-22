// Script nội tuyến trong <head> (app/layout.tsx), chạy TRƯỚC khi trình duyệt vẽ để `<html>` có sẵn
// `data-season*` (BR-07, ADR-0025). Đặt SAU THEME_INIT_SCRIPT (lớp `dark` có trước). Chuỗi cố định, không
// ghép dữ liệu người dùng; phải tự đứng được (không import), try/catch vì sessionStorage có thể ném lỗi.
// Logic giống resolveSeason / seasonArea / sanitizeSeasons trong lib/seasonal-theme.ts; test chạy chuỗi này
// và so với hàm thuần.
import {
  SEASON_BUILD_ID,
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_EXTRA_CSS,
  SEASON_EXTRA_CSS_LINK_PREFIX,
  SEASON_PREVIEW_KEY,
  safeJson,
} from "./season-keys";
import { DEFAULT_SEASONS, SCOPE_ATTR, SEASON_CATALOG_WEB } from "./seasonal-theme";
import { tetArtCompact, tetWindowsCompact } from "./tet-calendar";

// Mọi giá trị ghép vào chuỗi đi qua safeJson (escape `<`), kể cả mã build lấy từ môi trường (T-1).
const IDS = safeJson(SEASON_CATALOG_WEB.map((entry) => entry.id));
const DEFAULTS = safeJson(DEFAULT_SEASONS);
const SCOPES = safeJson(SCOPE_ATTR);
// Chủ đề âm lịch: mã không có ngày dd/MM, khoảng hiện là bảng rút gọn [[bắt đầu, kết thúc], …] dạng YYYYMMDD
// sinh từ TET_CALENDAR (không chép tay). TODO(PR2): `p.id==="tet"` trong chuỗi script là gắn cứng cho con giáp
// của Tết; chủ đề âm lịch thứ hai cần LU / ART theo mã. ART = { năm Tết: mã bộ hình con giáp }.
const LUNAR_IDS = safeJson(
  SEASON_CATALOG_WEB.filter((e) => e.calendar === "LUNAR").map((e) => e.id),
);
// CSS phụ theo chủ đề (ADR-0038): { tet: ["tet-plus"] }
const EXTRA_CSS = safeJson(SEASON_EXTRA_CSS);
const TET_WINDOWS = safeJson(tetWindowsCompact());
const TET_ART = safeJson(tetArtCompact());

// Đoạn "gác" ở cuối script (window.__sfcSeasonGuard): React hydrate xoá sạch thuộc tính của thẻ html rồi đặt lại
// (lang, class) trước khi SeasonEffects áp lại; giữa hai việc đó có thể có một khung hình vẽ không có data-season
// (Hero Tết nhảy bố cục, CLS 0,056 ở / 375px, B-2). MutationObserver chạy trước lần vẽ nên đặt lại đúng bộ thuộc
// tính vừa gắn; SeasonEffects gọi __sfcSeasonGuard() khi đã hydrate để không cản việc gỡ chủ đề hợp lệ.
export const buildSeasonInitScript = (buildId: string): string => `(function(){try{
var D=document,R=D.documentElement,IDS=${IDS},DEF=${DEFAULTS},SC=${SCOPES},LU=${LUNAR_IDS},TW=${TET_WINDOWS},ART=${TET_ART},EX=${EXTRA_CSS},DIM=[31,28,31,30,31,30,31,31,30,31,30,31];
function md(v){return v&&typeof v==="object"&&typeof v.month==="number"&&typeof v.day==="number"&&v.month%1===0&&v.day%1===0&&v.month>=1&&v.month<=12&&v.day>=1&&v.day<=DIM[v.month-1]}
function ok(c){return c&&typeof c==="object"&&typeof c.id==="string"&&IDS.indexOf(c.id)>=0&&(c.mode==="AUTO"||c.mode==="ON"||c.mode==="OFF")&&SC.hasOwnProperty(c.scope)&&(LU.indexOf(c.id)>=0||(md(c.start)&&md(c.end)))&&typeof c.priority==="number"&&c.priority%1===0}
function load(){var r=[];try{var el=D.getElementById(${safeJson(SEASON_CONFIG_ELEMENT_ID)});if(el){var a=JSON.parse(el.textContent||"");if(Array.isArray(a))r=a.filter(ok)}}catch(e){}
for(var i=0;DEF.length>i;i++){var d=DEF[i];if(!r.some(function(c){return c.id===d.id}))r.push(d)}return r}
function k(m,d){return m*100+d}
var n=new Date(Date.now()+25200000),t=k(n.getUTCMonth()+1,n.getUTCDate()),ty=n.getUTCFullYear()*10000+t;
function inw(c){var s=k(c.start.month,c.start.day),e=k(c.end.month,c.end.day);return s<=e?t>=s&&t<=e:t>=s||t<=e}
function inl(){for(var i=0;TW.length>i;i++)if(ty>=TW[i][0]&&ty<=TW[i][1])return true;return false}
function pick(){var l=load().filter(function(c){return c.mode==="ON"||(c.mode==="AUTO"&&(LU.indexOf(c.id)>=0?inl():inw(c)))});
l.sort(function(a,b){return (a.mode==="ON"?0:1)-(b.mode==="ON"?0:1)||a.priority-b.priority});return l[0]||null}
var p=null,pv=false;
try{var raw=sessionStorage.getItem(${safeJson(SEASON_PREVIEW_KEY)});if(raw){var o=JSON.parse(raw);if(o&&IDS.indexOf(o.id)>=0&&SC.hasOwnProperty(o.scope)){p={id:o.id,scope:o.scope};pv=true}}}catch(e){}
if(!p){var c=pick();if(c)p={id:c.id,scope:c.scope}}
var path=location.pathname,f=path.split("/")[1];
R.setAttribute("data-season-area",f==="admin"||f==="staff"?"back":"public");
if(p){R.setAttribute("data-season",p.id);R.setAttribute("data-season-scope",SC[p.scope]);
if(pv)R.setAttribute("data-season-preview","");
if(p.id==="tet"){for(var i=0;TW.length>i;i++)if(TW[i][1]>=ty){var z=ART[Math.floor(TW[i][1]/10000)];if(z)R.setAttribute("data-season-zodiac",z);break}}
if((p.scope==="SITE"||p.scope==="SITE_FX")&&!D.getElementById(${safeJson(SEASON_CSS_LINK_ID)})){var l=D.createElement("link");l.id=${safeJson(SEASON_CSS_LINK_ID)};l.rel="stylesheet";l.href="/themes/"+p.id+".css?v="+encodeURIComponent(${safeJson(buildId)});l.setAttribute("blocking","render");D.head.appendChild(l)}
if((p.scope==="SITE"||p.scope==="SITE_FX")&&EX.hasOwnProperty(p.id))EX[p.id].forEach(function(x){var i2=${safeJson(SEASON_EXTRA_CSS_LINK_PREFIX)}+x;if(D.getElementById(i2))return;var e=D.createElement("link");e.id=i2;e.rel="stylesheet";e.href="/themes/"+x+".css?v="+encodeURIComponent(${safeJson(buildId)});e.setAttribute("blocking","render");D.head.appendChild(e)})}
if(window.__sfcSeasonGuard)window.__sfcSeasonGuard();
if(p&&typeof MutationObserver==="function"){var g={d:R.classList.contains("dark"),s:R.getAttribute("style"),a:{}};
["data-season-area","data-season","data-season-scope","data-season-zodiac","data-season-preview"].forEach(function(n){var v=R.getAttribute(n);if(v!==null)g.a[n]=v});
var mo=new MutationObserver(function(){if(R.hasAttribute("data-season"))return;mo.disconnect();
for(var n in g.a)R.setAttribute(n,g.a[n]);if(g.d)R.classList.add("dark");if(g.s!==null&&!R.getAttribute("style"))R.setAttribute("style",g.s);mo.observe(R,{attributes:true})});
mo.observe(R,{attributes:true});window.__sfcSeasonGuard=function(){mo.disconnect();delete window.__sfcSeasonGuard}}
}catch(e){}})();`;

export const SEASON_INIT_SCRIPT = buildSeasonInitScript(SEASON_BUILD_ID);
