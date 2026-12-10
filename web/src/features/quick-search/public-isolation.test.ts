import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// ux-power TC-182 (BR-19): trang công khai không import khung Tìm nhanh; QuickSearchRoot chỉ nằm trong
// layout /admin, /staff, /account và nằm BÊN TRONG AreaGate. Đọc mã nguồn (kiểm tĩnh).

const SRC = path.resolve(__dirname, "../..");
const read = (relative: string) => readFileSync(path.join(SRC, relative), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const IMPORT_QUICK = /from\s+["'][^"']*(quick-search|route-transition)[^"']*["']/;

describe("khung Tìm nhanh không chạm trang công khai", () => {
  const publicFiles = [
    path.join(SRC, "app/page.tsx"),
    path.join(SRC, "app/layout.tsx"),
    ...walk(path.join(SRC, "app/venues")),
    ...walk(path.join(SRC, "app/login")),
    ...walk(path.join(SRC, "app/register")),
    // components/layout/admin là khung khu riêng (AdminShell) nên được phép dùng RouteTransition
    ...walk(path.join(SRC, "components/layout")).filter(
      (file) => !file.includes(`${path.sep}admin${path.sep}`),
    ),
    ...walk(path.join(SRC, "features/browse")),
  ].filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));

  it("không file công khai nào import quick-search", () => {
    const offenders = publicFiles.filter((file) => IMPORT_QUICK.test(readFileSync(file, "utf8")));
    expect(offenders.map((f) => path.relative(SRC, f))).toEqual([]);
  });

  // ux-power TC-194 (BR-19, AC-06.5): RouteTransition chỉ nằm ở khu riêng tư
  it("RouteTransition chỉ được import bởi AdminShell, layout /staff và /account", () => {
    const users = walk(SRC)
      .filter((file) => /\.tsx?$/.test(file) && !/\.(test|stories)\.tsx?$/.test(file))
      .filter((file) => /from\s+["'][^"']*route-transition["']/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(SRC, file).replaceAll("\\", "/"))
      .sort();
    expect(users).toEqual([
      "app/account/layout.tsx",
      "app/staff/layout.tsx",
      "components/layout/admin/admin-shell.tsx",
    ]);
  });

  it("JS ban đầu của header chung (auth/hooks) không import khung tìm", () => {
    const hooks = read("features/auth/hooks.ts");
    expect(hooks).not.toMatch(IMPORT_QUICK);
  });

  it.each(["app/admin/layout.tsx", "app/staff/layout.tsx", "app/account/layout.tsx"])(
    "%s có QuickSearchRoot bên trong AreaGate",
    (file) => {
      const source = read(file);
      const open = source.indexOf("<AreaGate");
      const close = source.indexOf("</AreaGate>");
      const root = source.indexOf("<QuickSearchRoot");
      expect(open).toBeGreaterThanOrEqual(0);
      expect(root).toBeGreaterThan(open);
      expect(root).toBeLessThan(close);
    },
  );

  it("QuickSearchRoot chỉ xuất hiện trong 3 layout riêng tư", () => {
    const users = walk(SRC)
      .filter((file) => /\.tsx?$/.test(file) && !/\.(test|stories)\.tsx?$/.test(file))
      .filter((file) => /<QuickSearchRoot/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(SRC, file).replaceAll("\\", "/"))
      .sort();
    expect(users).toEqual([
      "app/account/layout.tsx",
      "app/admin/layout.tsx",
      "app/staff/layout.tsx",
    ]);
  });

  it("khung (cmdk, dialog) chỉ được nạp bằng import() lười từ quick-search-root", () => {
    const root = read("features/quick-search/quick-search-root.tsx");
    expect(root).toMatch(/import\("\.\/quick-search-dialog"\)/);
    expect(root).not.toMatch(/^import .* from "\.\/quick-search-dialog"/m);
    expect(root).not.toMatch(/from "cmdk"|components\/ui\/command/);
  });

  it("ô #header-actions có trong SiteHeader và để trống (empty:hidden)", () => {
    const header = read("components/layout/site-header.tsx");
    expect(header).toContain('id="header-actions"');
    expect(header).toContain("empty:hidden");
  });
});
