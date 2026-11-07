import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// TB-2: Next render layout và page song song (và khi chuyển trang phía client có thể chỉ render
// lại page), nên mọi page.tsx của khu vực cần đăng nhập phải tự gọi requireArea() ĐẦU TIÊN,
// không chỉ dựa vào AreaGate ở layout. Test đọc mã nguồn để page mới thêm sau này không quên.

const appDir = path.dirname(fileURLToPath(import.meta.url));
const PRIVATE_AREAS = ["account", "booking", "staff", "admin"];

const pagesIn = (area: string): string[] =>
  readdirSync(path.join(appDir, area), { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => path.join(area, file));

const privatePages = PRIVATE_AREAS.flatMap(pagesIn);

/** Câu lệnh đầu tiên trong thân `export default async function ...() {` là `await requireArea("...")`. */
const FIRST_STATEMENT =
  /export default async function \w*\([^)]*\)[^{]*\{\s*(?:const \w+ = )?await requireArea\("([^"]+)"\);/;

describe("Trang cần đăng nhập gọi requireArea đầu tiên (TB-2)", () => {
  it("tìm thấy page trong cả 4 khu vực", () => {
    for (const area of PRIVATE_AREAS) {
      expect(privatePages.some((page) => page.startsWith(area))).toBe(true);
    }
  });

  it.each(privatePages)("%s", (page) => {
    const source = readFileSync(path.join(appDir, page), "utf8");
    const match = FIRST_STATEMENT.exec(source);
    expect(match, "page phải bắt đầu bằng await requireArea(...)").not.toBeNull();
    // Đường dẫn truyền vào là đường dẫn của trang hoặc đoạn đầu tĩnh của nó
    // (ví dụ staff/tasks/page.tsx → "/staff/tasks"; trang [id] sau này có thể truyền "/admin/venues")
    const route = `/${path.dirname(page).split(path.sep).join("/")}`;
    const area = match?.[1] ?? "";
    expect(route === area || route.startsWith(`${area}/`)).toBe(true);
    expect(source).toMatch(/from "@\/features\/auth\/server"/);
  });
});
