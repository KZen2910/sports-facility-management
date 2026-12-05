import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// excel-export TC-L35 (AC-04.1, Q6): chỉ khu Quản lý dùng ExportButton / ExportDialog; không có ở khu
// nhân viên, tài khoản hay trang công khai. (Quyền thật do API chặn: 403; đây là kiểm phần giao diện.)

const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(here, "../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|stories)\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

const relative = (file: string) => path.relative(srcRoot, file).split(path.sep).join("/");

describe("TC-L35 nơi dùng ExportButton / ExportDialog", () => {
  const users = sourceFiles(srcRoot)
    .filter((file) => !relative(file).startsWith("features/excel-export/"))
    .filter((file) => /\b(ExportButton|ExportDialog)\b/.test(readFileSync(file, "utf8")))
    .map(relative);

  it("có đúng hai nơi dùng, đều thuộc khu Quản lý (admin-*)", () => {
    expect(users.sort()).toEqual([
      "features/admin-bookings/components/admin-bookings-page.tsx",
      "features/admin-dashboard/components/dashboard-header.tsx",
    ]);
    for (const file of users) expect(file).toMatch(/^(app\/admin\/|features\/admin-)/);
  });

  it("không có trong khu /staff, /account, trang công khai, đăng nhập", () => {
    const outside = users.filter((file) =>
      /^(app\/(staff|account|venues|login|register)|features\/(staff|my-bookings|browse|venues|auth|account))/.test(
        file,
      ),
    );
    expect(outside).toEqual([]);
  });
});
