// Đo kích thước (gzip -9) các chunk của widget chat theo ADR-0016 / ADR-0017 (docs/lighthouse.md).
// Cách dùng: `next build`, `next start -p <cổng>` rồi `node scripts/chunk-sizes.mjs http://localhost:<cổng>`.
// - JS ban đầu của một trang: các <script src> trong HTML trả về (khách chưa đăng nhập).
// - Tầng 1 / 1b / watcher / luồng SSE / hướng dẫn: tìm trong .next/static/chunks theo chuỗi chữ đặc trưng
//   (chuỗi literal không bị minify đổi tên). Chỉ tính các chunk CHỨA chuỗi đó, KHÔNG cộng chunk dùng chung
//   mà nó import; ngược lại Turbopack nhân bản module nhỏ (config, SVG linh vật…) vào từng chunk động nên
//   mỗi con số đã "tính cả phần lặp" và tổng các chunk lười lớn hơn số byte thật chỉ tải một lần.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const base = process.argv[2] ?? "http://localhost:5602";
const chunksDir = path.resolve(".next/static/chunks");
const gz = (buffer) => gzipSync(buffer, { level: 9 }).length;
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

async function initialJs(pathname) {
  const html = await (await fetch(base + pathname)).text();
  const urls = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]))];
  let total = 0;
  for (const url of urls) {
    const body = Buffer.from(await (await fetch(new URL(url, base))).arrayBuffer());
    total += gz(body);
  }
  return { files: urls.length, bytes: total };
}

const files = readdirSync(chunksDir)
  .filter((name) => name.endsWith(".js"))
  .map((name) => ({ name, text: readFileSync(path.join(chunksDir, name), "utf8") }));

const find = (marker) => files.filter((file) => file.text.includes(marker));

const markers = {
  "Tầng 1 (khung chat, kịch bản bot, linh vật 2.5D)": ["Rái Cá chưa hiểu câu này"],
  "Tầng 1b (chế độ nhân viên: bước bắt đầu, thread, composer, lịch sử)": [
    "Gửi kèm câu bạn đã hỏi Rái Cá",
  ],
  "Watcher tin chưa đọc (tầng 0, tải sau khi biết là CUSTOMER)": ["/api/chat/unread"],
  "Luồng SSE dùng chung": ["/api/chat/stream"],
  "Luồng lưới giờ công khai (realtime-slots, nạp bằng import() sau khi trang rảnh)": [
    "/availability/stream",
  ],
  "Hộp thư: danh sách": ["Chưa có tin nhắn nào từ khách"],
  "Hộp thư: một cuộc": ["Lịch sân hôm nay"],
  StaffRealtimeProvider: ["/api/staff/inbox/unread"],
  // Hướng dẫn từng bước (ADR-0018, guided-tours): tầng 0 (TourRoot + tour-store + hint-policy) nằm trong JS
  // ban đầu nên đo bằng hiệu "JS ban đầu" trước / sau (≤ 1,5 KB); các mốc dưới đây là chunk lười.
  "Hướng dẫn: danh sách bài + cấu hình + tiến độ (nạp khi mở 'Hướng dẫn sử dụng')": [
    "Đăng nhập để xem thêm hướng dẫn",
  ],
  "Hướng dẫn: bộ chạy + bong bóng + floating-ui (nạp khi bấm mở bài)": [
    "Rái Cá đang tìm phần này",
    "Hướng dẫn: ",
  ],
  "Hướng dẫn: gợi ý lần đầu (nạp sau 1,5 giây, chỉ người đã đăng nhập đủ điều kiện)": [
    "Lần đầu dùng?",
  ],
  "Hướng dẫn: cấu hình bài (tên bài đầu tiên)": ["Tìm sân và chọn giờ"],
  // Tìm nhanh Ctrl+K (ux-power TL-7, BR-19): khung + cmdk là chunk lười (0 byte ở lần tải trang đầu);
  // QuickSearchRoot (nút + phím tắt, vài trăm byte) nằm trong chunk layout /admin, /staff, /account.
  "Tìm nhanh: khung + cmdk + hàng kết quả (nạp lười khi bấm Ctrl+K / nút)": [
    "Tìm đơn, khách, cụm sân, trang",
  ],
  "Tìm nhanh: riêng thư viện cmdk (marker nội bộ của cmdk)": ["cmdk-list-sizer"],
  // ui-polish-2 (BR-03): /staff/scan là trang riêng tư (cần đăng nhập) nên đo theo chunk chứa chuỗi đặc trưng:
  // trang quét (có sẵn từ trước) và hai công tắc phản hồi mới (chỉ tải ở /staff/scan).
  "Quét mã check-in: trang (mốc trước ui-polish-2)": ["Quét mã QR trên điện thoại của khách"],
  "Quét mã check-in: công tắc phản hồi + rung + tiếng (ui-polish-2)": ["Phản hồi quét check-in"],
  "Hướng dẫn: TourRoot (tầng 0, chung chunk với layout)": ["Không mở được hướng dẫn, thử lại sau"],
  // venue-lightbox (ADR-0035, BR-02): tầng 0 (VenuePhotoViewer + PhotoButton) nằm trong JS ban đầu nên đo bằng
  // hiệu "JS ban đầu /venues/[slug]" trước / sau (≤ 3 KB); hai mốc dưới là chunk lười (nạp khi rê / chạm / bấm ảnh).
  "Khung xem ảnh cụm sân: phần riêng (nạp khi rê / chạm / bấm ảnh)": ["Ảnh trước"],
  "Radix Dialog (chunk dùng chung với khung chat)": ["focusScope.autoFocusOnMount"],
};

for (const pathname of ["/", "/venues", "/venues/nha-thi-dau-binh-minh"]) {
  const result = await initialJs(pathname);
  console.log(
    `JS ban đầu ${pathname}: ${result.bytes} B (${kb(result.bytes)}, ${result.files} tệp)`,
  );
}
console.log("");
for (const [label, list] of Object.entries(markers)) {
  const hits = list.flatMap(find);
  const unique = [...new Map(hits.map((h) => [h.name, h])).values()];
  const rows = unique.map((h) => `${h.name} ${kb(gz(Buffer.from(h.text)))}`);
  console.log(`${label}:\n  ${rows.length ? rows.join("\n  ") : "(không thấy chunk)"}`);
}

// CSS chủ đề (tet-theme TQ-4: tet.css ≤ 7 KB; tet-nang-cao ADR-0038: tet-plus.css ≤ 6 KB, tổng ≤ 13 KB)
console.log("\nCSS chủ đề (public/themes):");
let themeTotal = 0;
for (const name of ["tet.css", "tet-plus.css", "noel.css"]) {
  const bytes = gz(readFileSync(path.resolve("public/themes", name)));
  if (name.startsWith("tet")) themeTotal += bytes;
  console.log(`  ${name} ${kb(bytes)} gzip`);
}
console.log(`  Tổng CSS Tết (tet.css + tet-plus.css) ${kb(themeTotal)} gzip`);
