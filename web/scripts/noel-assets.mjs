// Chép hình Noel từ docs/features/noel-nang-cao/assets/<tên>.svg (Antigravity vẽ, tên KHÔNG có .vN)
// sang public/themes/noel/<tên>.v1.svg (design noel-nang-cao mục 5, FE-1).
//
//   node scripts/noel-assets.mjs            chép mọi file nguồn có trong assets/
//   node scripts/noel-assets.mjs --bump     file đích đã có VÀ nội dung khác: ghi ra bản vN+1 (/themes/* cache
//                                           1 năm, immutable)
//
// Không ghi đè file .vN đã có (đã được cache 1 năm): nội dung giống thì bỏ qua; khác mà không có --bump thì
// báo lỗi và bỏ qua. Chỉ nhận tên nguồn khớp /^[a-z0-9-]+$/. svgo chạy bằng `node` (không qua shell).
//
// Chép xong: nếu máy có svgo thì chạy tối ưu, rồi in kích thước gzip để so với ngân sách (Hero ≤ 20 KB mỗi
// biến thể, file khác ≤ 8 KB). Sau khi --bump phải sửa url() trong public/themes/noel.css sang tên mới và xoá
// bản cũ; test noel-assets.test.ts bắt url() trỏ tới file không có.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "..", "docs", "features", "noel-nang-cao", "assets");
const target = join(root, "public", "themes", "noel");
const svgoBin = join(root, "node_modules", "svgo", "bin", "svgo.js");
const bump = process.argv.includes("--bump");
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

if (!existsSync(source)) {
  console.error(`Chưa có thư mục nguồn: ${source}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "noel-assets-"));
let failed = false;

try {
  for (const file of readdirSync(source).filter((f) => f.endsWith(".svg"))) {
    const name = file.replace(/\.svg$/, "");
    if (!/^[a-z0-9-]+$/.test(name)) {
      console.warn(`Bỏ qua ${file}: tên nguồn chỉ gồm a-z, 0-9, dấu gạch ngang (không có .vN)`);
      continue;
    }
    // Chép vào thư mục tạm, tối ưu ở đó, rồi so với bản đã có: không bao giờ ghi đè file đích
    const temp = join(work, `${name}.svg`);
    copyFileSync(join(source, file), temp);
    if (existsSync(svgoBin)) {
      try {
        execFileSync(process.execPath, [svgoBin, "--multipass", temp], { stdio: "ignore" });
      } catch {
        console.warn(`  (svgo lỗi với ${name}, giữ nguyên bản chép)`);
      }
    } else {
      console.warn(`  (chưa cài svgo, giữ nguyên bản chép của ${name})`);
    }
    let latest = 0;
    while (existsSync(join(target, `${name}.v${latest + 1}.svg`))) latest += 1;
    if (latest > 0 && hash(join(target, `${name}.v${latest}.svg`)) === hash(temp)) {
      console.log(`${name}.v${latest}.svg  giống nguồn, bỏ qua`);
      continue;
    }
    if (latest > 0 && !bump) {
      console.error(
        `${name}.v${latest}.svg đã có và nội dung khác nguồn: không ghi đè (file được cache 1 năm). Chạy lại với --bump để tạo v${latest + 1}.`,
      );
      failed = true;
      continue;
    }
    const version = latest + 1;
    const out = join(target, `${name}.v${version}.svg`);
    copyFileSync(temp, out);
    console.log(`${name}.v${version}.svg  gzip ${gzipSync(readFileSync(out)).length} byte`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
if (failed) process.exitCode = 1;
