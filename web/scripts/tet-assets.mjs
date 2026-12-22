// Chuyển hình Tết đã duyệt từ docs/features/tet-theme/preview-v3/ sang public/themes/tet/<tên>.vN.svg
// (tet-theme design 4.5, FE-10).
//
//   node scripts/tet-assets.mjs            ghi các file chưa có
//   node scripts/tet-assets.mjs --list     chỉ in tên các file đích
//   node scripts/tet-assets.mjs --bump     file đích đã có VÀ nội dung khác: ghi ra bản vN+1 (/themes/* cache
//                                          1 năm, immutable)
//
// KHÔNG chạy preview-v3/tools/build-all.sh hay build.js: ảnh gốc của nhân vật nằm ngoài repo, chạy thiếu ảnh
// sẽ ghi đè hình đã duyệt bằng bản cũ. Script này chỉ ĐỌC các SVG đã dựng và dựng câu đối từ cau-doi.js +
// chu-data.js (font Charm Bold, OFL 1.1, chỉ dùng dạng path).
//
// Mỗi hình qua các bước (design 4.5): bỏ <title> / aria-label; thêm tiền tố tên file vào mọi id và
// url(#…) / href="#…" (nhiều SVG inline cùng một trang không được trùng id); bỏ nền A / C của Hero Sáng
// (chủ dự án chọn nền B); id mask câu đối đổi từ ngẫu nhiên thành m1…mN để chạy lại ra đúng file cũ. Báo lỗi
// khi gặp script, style, foreignObject, filter, image, on*, href ra ngoài. Không ghi đè file .vN đã có:
// giống nguồn thì bỏ qua; khác mà không có --bump thì báo lỗi.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const preview = join(root, "..", "docs", "features", "tet-theme", "preview-v3");
// Nguồn thứ hai (tet-nang-cao, TQ-7): docs/features/tet-nang-cao/preview/assets/<tên>.svg, tên đích cùng tên
const previewPlus = join(root, "..", "docs", "features", "tet-nang-cao", "preview", "assets");
const target = join(root, "public", "themes", "tet");
const bump = process.argv.includes("--bump");
const listOnly = process.argv.includes("--list");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const read = (...parts) => readFileSync(join(preview, ...parts), "utf8");

// Danh sách phần tử cấm dùng chung với inline-svg.ts (src/components/theme/tet/svg-forbidden.json)
const { elements: FORBIDDEN_TAGS } = JSON.parse(
  readFileSync(join(root, "src", "components", "theme", "tet", "svg-forbidden.json"), "utf8"),
);
const FORBIDDEN = new RegExp(
  `<(?:${FORBIDDEN_TAGS.join("|")})(?=[\\s/>])|\\son[a-z]+\\s*=|href="(?!#)|xlink:href|url\\((?!\\s*#)|expression\\s*\\(|@import|javascript:`,
  "i",
);

/** Id mới cho mọi id trong file, theo tên file (không trùng giữa các file trên cùng một trang). */
function prefixIds(svg, prefix) {
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  let out = svg;
  for (const id of new Set(ids)) {
    const next = `${prefix}-${id}`;
    out = out
      .replaceAll(`id="${id}"`, `id="${next}"`)
      .replaceAll(`url(#${id})`, `url(#${next})`)
      .replaceAll(`href="#${id}"`, `href="#${next}"`);
  }
  return out;
}

/** Bỏ nhóm <g class="…"> (kể cả phần lồng bên trong) đầu tiên có class khớp. */
function dropGroup(svg, className) {
  const start = svg.indexOf(`<g class="${className}"`);
  if (start < 0) throw new Error(`Không thấy nhóm ${className}`);
  let depth = 0;
  let i = start;
  for (;;) {
    const open = svg.indexOf("<g", i);
    const close = svg.indexOf("</g>", i);
    if (close < 0) throw new Error(`Nhóm ${className} không đóng`);
    if (open >= 0 && open < close && /[\s>]/.test(svg[open + 2])) {
      depth += 1;
      i = open + 2;
    } else {
      depth -= 1;
      i = close + 4;
      if (depth === 0) break;
    }
  }
  return svg.slice(0, start) + svg.slice(i);
}

function clean(svg, prefix) {
  let out = svg
    .replace(/<title>[\s\S]*?<\/title>/g, "")
    .replace(/(<svg\b[^>]*?)\saria-label="[^"]*"/, "$1")
    .trim();
  if (FORBIDDEN.test(out)) throw new Error(`${prefix}: có phần tử / thuộc tính cấm (design 4.5)`);
  return prefixIds(out, prefix);
}

// --- Tách Hero thành nền tĩnh (<img>) + lớp động (inline) --------------------------------------------
// Style recalc khi đổi Sáng / Tối tỉ lệ với số phần tử trong DOM; nền tĩnh (hơn 90% phần tử) đưa vào <img> nên
// không nằm trong DOM. Lớp động giữ đúng các phần tử có animation / mục tiêu của GSAP, kèm chuỗi <g> tổ tiên (transform,
// style, id) để vị trí và biến màu không đổi; <defs> chỉ giữ phần được tham chiếu.
function parseTree(svg) {
  const root = { tag: "#root", open: "", children: [], close: "" };
  const stack = [root];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [raw, closing, tag, attrs, selfClose] = m;
    if (closing) {
      const node = stack.pop();
      node.close = raw;
      continue;
    }
    const node = {
      tag,
      attrs,
      open: raw,
      children: [],
      close: selfClose ? "" : `</${tag}>`,
      selfClose: !!selfClose,
    };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  return root.children[0];
}
const emit = (node) =>
  node.selfClose ? node.open : `${node.open}${node.children.map(emit).join("")}${node.close}`;
const classesOf = (node) => (/\sclass="([^"]*)"/.exec(node.attrs ?? "")?.[1] ?? "").split(/\s+/);
const idOf = (node) => /\sid="([^"]*)"/.exec(node.attrs ?? "")?.[1] ?? "";
// `trang` (mặt trăng): CSS ẩn riêng ở nửa trái >= 1441px và ở 600-1023px nên phải nằm trong lớp inline
const LIVE_CLASSES = new Set([
  "lac",
  "sao",
  "quang",
  "than",
  "hoi",
  "lua-nhom",
  "canh-roi",
  "trang",
]);
/** Phần tử động: có animation CSS (tet.css) hoặc là mục tiêu của GSAP (swapScene: bánh, lửa, cành hoa). */
const isLive = (node) =>
  node.tag !== "defs" &&
  (classesOf(node).some((c) => LIVE_CLASSES.has(c)) || /(^|-)(banh|bep)$/.test(idOf(node)));
const holdsLive = (node) => isLive(node) || node.children.some(holdsLive);
/** Tách cây thành phần tĩnh và phần động (cùng chuỗi tổ tiên). */
function splitLive(node) {
  if (isLive(node)) return { still: null, live: node };
  if (!node.children.some(holdsLive)) return { still: node, live: null };
  const parts = node.children.map(splitLive);
  const still = { ...node, children: parts.map((p) => p.still).filter(Boolean) };
  const live = { ...node, children: parts.map((p) => p.live).filter(Boolean) };
  return { still, live };
}
const walk = (node, fn) => {
  fn(node);
  for (const child of node.children) walk(child, fn);
};
/** Bỏ các phần tử thoả `drop` (kể cả nhánh con) khỏi cây. */
function prune(node, drop) {
  return {
    ...node,
    children: node.children.filter((c) => !drop(c, node)).map((c) => prune(c, drop)),
  };
}
/** Giữ trong <defs> chỉ các định nghĩa được lớp động (trực tiếp hoặc gián tiếp) tham chiếu. */
function trimDefs(root, liveRoot) {
  const defs = new Map(); // id -> node (symbol / gradient / ...)
  walk(root, (n) => {
    if (n.tag !== "defs") return;
    for (const c of n.children) if (idOf(c)) defs.set(idOf(c), c);
  });
  const needed = new Set();
  const scan = (text) => {
    for (const m of text.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)) {
      const id = m[1] ?? m[2];
      if (defs.has(id) && !needed.has(id)) {
        needed.add(id);
        scan(emit(defs.get(id)));
      }
    }
  };
  scan(
    liveRoot.children
      .filter((c) => c.tag !== "defs")
      .map(emit)
      .join(""),
  );
  const body = liveRoot.children.filter((c) => c.tag !== "defs");
  // Định nghĩa đã nằm sẵn trong phần động (vd gradient trong nhóm bếp) không chép lại (trùng id)
  const inBody = new Set();
  for (const c of body) walk(c, (n) => idOf(n) && inBody.add(idOf(n)));
  const kept = [...defs].filter(([id]) => needed.has(id) && !inBody.has(id)).map(([, n]) => n);
  const wrapper = { tag: "defs", attrs: "", open: "<defs>", close: "</defs>", children: kept };
  return { ...liveRoot, children: kept.length ? [wrapper, ...body] : body };
}
const NEN_EXTRA = (node, parent) =>
  node.tag === "rect" &&
  classesOf(parent).includes("nen") &&
  parent.children.indexOf(node) > 0 &&
  parent.children.slice(0, parent.children.indexOf(node)).some((c) => c.tag === "rect");
const MID_HIDDEN = /(^|-)(cay-quat|mam|bep|cay-li-xi)$/;
/**
 * Các bản nền tĩnh theo khổ (CSS cũ ẩn bằng display:none nên nay bỏ hẳn khỏi hình):
 *  day: đủ; nua: >= 1441px, dùng cho CẢ HAI nửa trái / phải (bỏ rect thứ hai của .nen; mặt trăng nằm ở lớp inline nên
 *  CSS ẩn được ở nửa trái); ben: 600-1023px.
 */
const STILL_VARIANTS = {
  day: () => false,
  nua: (n, p) => NEN_EXTRA(n, p),
  ben: (n, p) => NEN_EXTRA(n, p) || classesOf(n).includes("trang") || MID_HIDDEN.test(idOf(n)),
};

// --- Dựng danh sách file đích ----------------------------------------------------------------------
const outputs = new Map(); // tên -> nội dung
const put = (name, svg) => outputs.set(name, `${svg}\n`);

// Hero: nền B của Sáng, bỏ A / C; Tối: bỏ mảng khuyết tối đè lên mặt trăng (B-13, trăng phải tròn đầy)
const CRESCENT =
  /<path d="M[^"]*A[^"]*" fill="#F2D78C" opacity="\.7" transform="rotate\([^"]*\)"\/>/;
// Nền tĩnh nạp bằng Image: viewBox mà thiếu width / height thì Firefox cho naturalWidth = 0, nên ghi kích thước vào gốc <svg>
const sized = (svg) =>
  svg.replace(
    /^<svg\b([^>]*?)\sviewBox="0 0 (\d+) (\d+)"/,
    '<svg$1 width="$2" height="$3" viewBox="0 0 $2 $3"',
  );
const hero = (src, name, light) => {
  let svg = read("scene", `${src}.svg`);
  if (light) svg = dropGroup(dropGroup(svg, "nen nen-a"), "nen nen-c");
  else {
    if (!CRESCENT.test(svg)) throw new Error(`${name}: không thấy mảng khuyết của mặt trăng`);
    svg = svg.replace(CRESCENT, "");
    // Quầng trăng bản rộng (tâm x 1074) thu bán kính 88,4 -> 64: mép trái ở x 1010, không còn bị cắt cụt bởi mép nửa
    // phải (cắt ở x 1009 khi >= 1441px); quầng vẫn mờ dần về 0 ở mép nên tròn mềm
    if (name === "hero-toi-rong") {
      const halo = /<circle cx="1074" cy="96" r="88\.4"/;
      if (!halo.test(svg)) throw new Error(`${name}: không thấy quầng trăng`);
      svg = svg.replace(halo, '<circle cx="1074" cy="96" r="64"');
    }
  }
  // Lớp động (inline) + nền tĩnh (<img>), xem splitLive
  const tree = parseTree(svg);
  const { still, live } = splitLive(tree);
  if (!live) throw new Error(`${name}: không có phần tử động`);
  // Giữ tiền tố id như cũ (CSS ẩn theo #hero-…-banh, GSAP tìm theo [id$=…]); nền tĩnh dùng tiền tố riêng
  put(`${name}-dong`, clean(emit(trimDefs(tree, live)), name));
  const variants = name.endsWith("rong") ? Object.keys(STILL_VARIANTS) : ["day"];
  for (const v of variants) {
    const cut = prune(still, STILL_VARIANTS[v]);
    put(`${name}-nen-${v}`, sized(clean(emit(cut), `${name}-nen-${v}`)));
  }
};
hero("hero-sang-1440", "hero-sang-rong", true);
hero("hero-toi-1440", "hero-toi-rong", false);
hero("hero-sang-375", "hero-sang-hep", true);
hero("hero-toi-375", "hero-toi-hep", false);

const plain = (dir, src, name = src) => put(name, clean(read(dir, `${src}.svg`), name));
for (const m of [
  "de-om-mai",
  "de-canh-bep",
  "lan-mua",
  "de-chap-tay",
  "de-ngo-ngac",
  "de-nho-64",
  "rai-ca-li-xi",
  "rai-ca-cau-doi",
  "rai-ca-canh-dao",
])
  plain("mascots", m);
for (const s of [
  "le-trai",
  "le-phai",
  "canh-mai-goc",
  "canh-dao-goc",
  "trien-de",
  "goc-may-cuon",
  // PR3 (dựng bằng preview-v3/tools/chu-dai.py): nhãn đỏ chữ vàng đầu trang, vòng mai quanh avatar
  "dai-xuan-dinh-mui",
  "dai-mung-xuan",
  "dai-chuc-mung-nam-moi",
  "vien-mai",
  "bong-mai",
  "goc-camera-tl",
  "goc-camera-tr",
  "goc-camera-bl",
  "goc-camera-br",
  "bao-li-xi-than",
  "bao-li-xi-nap",
  "phao-hoa-vang",
  "phao-hoa-hong",
  "phao-hoa-do",
])
  plain("scene", s);

// tet-nang-cao PR A + PR B (design 4.7): hình dùng trong public/themes/tet-plus.css. Hình thử (day-phao, phao-buoc*,
// den-long, banh-chung) và bản sao hình đã có (canh-mai-goc, canh-dao-goc, de-nho-64) KHÔNG sinh lại.
for (const name of [
  "nap-bao",
  "vien-may",
  "vien-othoi",
  "den-buoc",
  "den-buoc-tat",
  "chi-phi",
  "canh-mai-the",
  "goc-loc",
  // PR B (A, B, E, K, L): nhận sẵn để tet-plus.css của PR B dùng được; mồ côi nếu chưa ai tham chiếu thì vô hại
  "day-den",
  "canh-mai-chan",
  "dau-admin",
  "dau-staff",
  "dau-tasks",
  "dau-inbox",
  "dau-don",
])
  put(name, clean(readFileSync(join(previewPlus, `${name}.svg`), "utf8"), name));

// Triện "Xuân": tách vòng chữ + nền (xoay) và chữ "Xuân" (sáng mờ)
{
  const src = read("scene", "trien-xuan.svg");
  const open = src.match(/^<svg[^>]*>/)[0];
  const tamStart = src.indexOf('<g class="tam">');
  if (tamStart < 0) throw new Error("trien-xuan: không có lớp tam");
  put("trien-vong", clean(`${src.slice(0, tamStart)}</svg>`, "trien-vong"));
  put("trien-chu", clean(`${open}${src.slice(tamStart)}`, "trien-chu"));
}

// Cuộn câu đối: 12 câu theo font Charm Bold, mask đánh số lại m1…mN
{
  const sandbox = { window: {} };
  runInNewContext(read("scene", "chu-data.js"), sandbox);
  const CHU = sandbox.window.CHU;
  const holder = { exports: {} };
  runInNewContext(read("scene", "cau-doi.js"), { module: holder, Math, Number, Object }, {});
  const CauDoi = holder.exports.cuon ? holder.exports : sandbox.window.CauDoi;
  const slug = (text) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const words = (cau) => cau.split(" ").map((w) => CHU.w.charm[w[0].toUpperCase() + w.slice(1)]);
  if (!CHU.cau || CHU.cau.length !== 12) throw new Error("chu-data.js phải có đúng 12 câu");
  for (const cau of CHU.cau) {
    let svg = CauDoi.wrap(CauDoi.cuon(words(cau), { w: 58, cell: 60, extra: 1.2 }), "tet-cuon");
    let n = 0;
    const renamed = new Map();
    svg = svg.replace(/id="(m\d+[a-z0-9]{4})"/g, (_, id) => {
      renamed.set(id, `m${++n}`);
      return `id="${renamed.get(id)}"`;
    });
    for (const [from, to] of renamed) svg = svg.replaceAll(`url(#${from})`, `url(#${to})`);
    const name = `cuon-${slug(cau)}`;
    put(name, clean(svg, name));
  }
}

// --list: chỉ in tên các file đích (test dùng để bắt file mồ côi trong public/themes/tet)
if (listOnly) {
  console.log([...outputs.keys()].sort().join("\n"));
  process.exit(0);
}

// --- Ghi file, in dung lượng -----------------------------------------------------------------------
mkdirSync(target, { recursive: true });
let failed = false;
let total = 0;
const rows = [];
for (const [name, text] of [...outputs].sort(([a], [b]) => a.localeCompare(b))) {
  let latest = 0;
  while (existsSync(join(target, `${name}.v${latest + 1}.svg`))) latest += 1;
  const current = latest > 0 ? join(target, `${name}.v${latest}.svg`) : null;
  const same = current !== null && hash(readFileSync(current, "utf8")) === hash(text);
  let written = current ?? "";
  let note = "giống nguồn";
  if (!same) {
    if (latest > 0 && !bump) {
      console.error(
        `${name}.v${latest}.svg đã có và nội dung khác nguồn: không ghi đè (file được cache 1 năm). Chạy lại với --bump để tạo v${latest + 1}.`,
      );
      failed = true;
      continue;
    }
    written = join(target, `${name}.v${latest + 1}.svg`);
    writeFileSync(written, text);
    note = "đã ghi";
  }
  const size = gzipSync(text, { level: 9 }).length;
  total += size;
  rows.push(`${name.padEnd(40)} ${(size / 1024).toFixed(1).padStart(6)} KB gzip  ${note}`);
}
console.log(rows.join("\n"));
console.log(`Tổng ${(total / 1024).toFixed(1)} KB gzip, ${outputs.size} file`);
if (failed) process.exitCode = 1;
