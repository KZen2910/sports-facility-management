// Script nội tuyến trong <head> (app/layout.tsx), chạy TRƯỚC khi trình duyệt vẽ để `<html>` có sẵn
// `data-season*` (BR-07, ADR-0025). Đặt SAU THEME_INIT_SCRIPT (lớp `dark` có trước). Chuỗi cố định, không
// ghép dữ liệu người dùng; phải tự đứng được (không import), try/catch vì sessionStorage có thể ném lỗi.
// Logic giống resolveSeason / seasonArea / sanitizeSeasons trong lib/seasonal-theme.ts; test chạy chuỗi này
// và so với hàm thuần.
import {
  SEASON_BUILD_ID,
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_PREVIEW_KEY,
  safeJson,
} from "./season-keys";
import { DEFAULT_SEASONS, SCOPE_ATTR, SEASON_CATALOG_WEB } from "./seasonal-theme";

// Mọi giá trị ghép vào chuỗi đi qua safeJson (escape `<`), kể cả mã build lấy từ môi trường (T-1).
const IDS = safeJson(SEASON_CATALOG_WEB.map((entry) => entry.id));
const DEFAULTS = safeJson(DEFAULT_SEASONS);
const SCOPES = safeJson(SCOPE_ATTR);

export const buildSeasonInitScript = (buildId: string): string => `(function(){try{
var D=document,R=D.documentElement,IDS=${IDS},DEF=${DEFAULTS},SC=${SCOPES},DIM=[31,28,31,30,31,30,31,31,30,31,30,31];
function md(v){return v&&typeof v==="object"&&typeof v.month==="number"&&typeof v.day==="number"&&v.month%1===0&&v.day%1===0&&v.month>=1&&v.month<=12&&v.day>=1&&v.day<=DIM[v.month-1]}
function ok(c){return c&&typeof c==="object"&&typeof c.id==="string"&&IDS.indexOf(c.id)>=0&&(c.mode==="AUTO"||c.mode==="ON"||c.mode==="OFF")&&SC.hasOwnProperty(c.scope)&&md(c.start)&&md(c.end)&&typeof c.priority==="number"&&c.priority%1===0}
function load(){try{var el=D.getElementById(${safeJson(SEASON_CONFIG_ELEMENT_ID)});if(el){var a=JSON.parse(el.textContent||"");if(Array.isArray(a)){var r=a.filter(ok);if(r.length)return r}}}catch(e){}return DEF}
function k(m,d){return m*100+d}
var n=new Date(Date.now()+25200000),t=k(n.getUTCMonth()+1,n.getUTCDate());
function inw(c){var s=k(c.start.month,c.start.day),e=k(c.end.month,c.end.day);return s<=e?t>=s&&t<=e:t>=s||t<=e}
function pick(){var l=load().filter(function(c){return c.mode==="ON"||(c.mode==="AUTO"&&inw(c))});
l.sort(function(a,b){return (a.mode==="ON"?0:1)-(b.mode==="ON"?0:1)||a.priority-b.priority});return l[0]||null}
var p=null,pv=false;
try{var raw=sessionStorage.getItem(${safeJson(SEASON_PREVIEW_KEY)});if(raw){var o=JSON.parse(raw);if(o&&IDS.indexOf(o.id)>=0&&SC.hasOwnProperty(o.scope)){p={id:o.id,scope:o.scope};pv=true}}}catch(e){}
if(!p){var c=pick();if(c)p={id:c.id,scope:c.scope}}
var path=location.pathname,f=path.split("/")[1];
R.setAttribute("data-season-area",f==="admin"||f==="staff"?"back":"public");
if(p){R.setAttribute("data-season",p.id);R.setAttribute("data-season-scope",SC[p.scope]);
if(pv)R.setAttribute("data-season-preview","");
if((p.scope==="SITE"||p.scope==="SITE_FX")&&!D.getElementById(${safeJson(SEASON_CSS_LINK_ID)})){var l=D.createElement("link");l.id=${safeJson(SEASON_CSS_LINK_ID)};l.rel="stylesheet";l.href="/themes/"+p.id+".css?v="+encodeURIComponent(${safeJson(buildId)});l.setAttribute("blocking","render");D.head.appendChild(l)}}
}catch(e){}})();`;

export const SEASON_INIT_SCRIPT = buildSeasonInitScript(SEASON_BUILD_ID);
