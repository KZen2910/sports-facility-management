// Chép hình Noel từ docs/features/noel-nang-cao/assets/<tên>.svg (Antigravity vẽ, tên KHÔNG có .vN)
// sang public/themes/noel/<tên>.v1.svg (design noel-nang-cao mục 5, FE-1).
//
//   node scripts/noel-assets.mjs            chép mọi file nguồn có trong assets/
//   node scripts/noel-assets.mjs --bump     file đích đã có: ghi ra bản vN+1 (/themes/* cache 1 năm, immutable)
//
// Chép xong: nếu máy có svgo thì chạy tối ưu, rồi in kích thước gzip để so với ngân sách (Hero ≤ 20 KB mỗi
// biến thể, file khác ≤ 8 KB). Sau khi --bump phải sửa url() trong public/themes/noel.css sang tên mới và xoá
// bản cũ; test noel-assets.test.ts bắt url() trỏ tới file không có.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "..", "docs", "features", "noel-nang-cao", "assets");
const target = join(root, "public", "themes", "noel");
const bump = process.argv.includes("--bump");

if (!existsSync(source)) {
  console.error(`Chưa có thư mục nguồn: ${source}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });

for (const file of readdirSync(source).filter((f) => f.endsWith(".svg"))) {
  const name = file.replace(/\.svg$/, "");
  if (/\.v\d+$/.test(name)) {
    console.warn(`Bỏ qua ${file}: tên nguồn không được có .vN`);
    continue;
  }
  let version = 1;
  if (bump) while (existsSync(join(target, `${name}.v${version}.svg`))) version += 1;
  const out = join(target, `${name}.v${version}.svg`);
  copyFileSync(join(source, file), out);
  try {
    execFileSync("npx", ["--no-install", "svgo", "--multipass", out], {
      stdio: "ignore",
      shell: true,
    });
  } catch {
    console.warn(`  (không chạy được svgo cho ${name}, giữ nguyên bản chép)`);
  }
  console.log(`${name}.v${version}.svg  gzip ${gzipSync(readFileSync(out)).length} byte`);
}
