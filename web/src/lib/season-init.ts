// Script nội tuyến trong <head> (app/layout.tsx), chạy TRƯỚC khi trình duyệt vẽ để `<html>` có sẵn
// `data-season*` (BR-07, ADR-0025). Đặt SAU THEME_INIT_SCRIPT (lớp `dark` có trước). Chuỗi cố định, không
// ghép dữ liệu người dùng; phải tự đứng được (không import), try/catch vì sessionStorage có thể ném lỗi.
// Logic giống resolveSeason / seasonArea / sanitizeSeasons trong lib/seasonal-theme.ts; test chạy chuỗi này
// và so với hàm thuần.
import { DEFAULT_SEASONS, SCOPE_ATTR, SEASON_CATALOG_WEB } from "./seasonal-theme";

/** Khoá sessionStorage của xem trước (theo tab, xoá khi đăng xuất – Q4). Giá trị: `{ id, scope }`. */
export const SEASON_PREVIEW_KEY = "sfc-season-preview";
/** id của `<script type="application/json">` mang cấu hình do server nhúng. */
export const SEASON_CONFIG_ELEMENT_ID = "sfc-seasons";
/** id của `<link>` CSS nặng của chủ đề (chỉ chèn một lần). */
export const SEASON_CSS_LINK_ID = "sfc-season-css";

/** Mã build để URL `/themes/<id>.css?v=` đổi theo mỗi bản build (cache 1 năm). */
export const SEASON_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

export const seasonCssHref = (id: string, buildId: string = SEASON_BUILD_ID): string =>
  `/themes/${id}.css?v=${encodeURIComponent(buildId)}`;

const IDS = JSON.stringify(SEASON_CATALOG_WEB.map((entry) => entry.id));
const DEFAULTS = JSON.stringify(DEFAULT_SEASONS);
const SCOPES = JSON.stringify(SCOPE_ATTR);

export const SEASON_INIT_SCRIPT = `(function(){try{
var D=document,R=D.documentElement,IDS=${IDS},DEF=${DEFAULTS},SC=${SCOPES},DIM=[31,28,31,30,31,30,31,31,30,31,30,31];
function md(v){return v&&typeof v==="object"&&typeof v.month==="number"&&typeof v.day==="number"&&v.month%1===0&&v.day%1===0&&v.month>=1&&v.month<=12&&v.day>=1&&v.day<=DIM[v.month-1]}
function ok(c){return c&&typeof c==="object"&&typeof c.id==="string"&&IDS.indexOf(c.id)>=0&&(c.mode==="AUTO"||c.mode==="ON"||c.mode==="OFF")&&SC.hasOwnProperty(c.scope)&&md(c.start)&&md(c.end)&&c.priority%1===0}
function load(){try{var el=D.getElementById(${JSON.stringify(SEASON_CONFIG_ELEMENT_ID)});if(el){var a=JSON.parse(el.textContent||"");if(Array.isArray(a)){var r=a.filter(ok);if(r.length)return r}}}catch(e){}return DEF}
function k(m,d){return m*100+d}
var n=new Date(Date.now()+25200000),t=k(n.getUTCMonth()+1,n.getUTCDate());
function inw(c){var s=k(c.start.month,c.start.day),e=k(c.end.month,c.end.day);return s<=e?t>=s&&t<=e:t>=s||t<=e}
function pick(){var l=load().filter(function(c){return c.mode==="ON"||(c.mode==="AUTO"&&inw(c))});
l.sort(function(a,b){return (a.mode==="ON"?0:1)-(b.mode==="ON"?0:1)||a.priority-b.priority});return l[0]||null}
var p=null,pv=false;
try{var raw=sessionStorage.getItem(${JSON.stringify(SEASON_PREVIEW_KEY)});if(raw){var o=JSON.parse(raw);if(o&&IDS.indexOf(o.id)>=0&&SC.hasOwnProperty(o.scope)){p={id:o.id,scope:o.scope};pv=true}}}catch(e){}
if(!p){var c=pick();if(c)p={id:c.id,scope:c.scope}}
var path=location.pathname,f=path.split("/")[1];
R.setAttribute("data-season-area",f==="admin"||f==="staff"?"back":"public");
if(p){R.setAttribute("data-season",p.id);R.setAttribute("data-season-scope",SC[p.scope]);
if(pv)R.setAttribute("data-season-preview","");
if((p.scope==="SITE"||p.scope==="SITE_FX")&&!D.getElementById(${JSON.stringify(SEASON_CSS_LINK_ID)})){var l=D.createElement("link");l.id=${JSON.stringify(SEASON_CSS_LINK_ID)};l.rel="stylesheet";l.href="/themes/"+p.id+".css?v="+encodeURIComponent(${JSON.stringify(SEASON_BUILD_ID)});l.setAttribute("blocking","render");D.head.appendChild(l)}}
}catch(e){}})();`;
