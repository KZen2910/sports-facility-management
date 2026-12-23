import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// ui-shell TC-607, TC-626, TC-648, TC-661, TC-672 (design 4.9): kiểm tĩnh trên mã nguồn.
// Ngăn kéo tài khoản, Tooltip, Sheet chỉ ở chunk lười / khu riêng tư; không lọt vào JS trang công khai.

const SRC = path.resolve(__dirname, "../..");
const read = (relative: string) => readFileSync(path.join(SRC, relative), "utf8");

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const isSource = (file: string) => /\.tsx?$/.test(file) && !/\.(test|stories)\.tsx?$/.test(file);
const rel = (file: string) => path.relative(SRC, file).replaceAll("\\", "/");
const importOf = (name: string) =>
  new RegExp(`(?:from\\s+|import\\(\\s*)["'][^"']*${name}[^"']*["']`);

// Tệp chạy ở trang công khai (và khung chung của mọi trang): không được kéo các phần chỉ dành cho khu riêng
const publicFiles = [
  path.join(SRC, "app/page.tsx"),
  path.join(SRC, "app/layout.tsx"),
  ...walk(path.join(SRC, "app/venues")),
  ...walk(path.join(SRC, "features/browse")),
  // header / footer / thanh tải / hiện dần; thư mục admin/ là khung khu riêng nên không tính
  ...readdirSync(path.join(SRC, "components/layout"))
    .map((name) => path.join(SRC, "components/layout", name))
    .filter((file) => statSync(file).isFile()),
  path.join(SRC, "features/auth/components/user-nav.tsx"),
].filter(isSource);

describe("trang công khai không nạp phần của khu riêng (TC-672)", () => {
  it.each(["account-drawer", "components/ui/tooltip", "components/ui/sheet"])(
    "không file công khai nào import %s",
    (name) => {
      const offenders = publicFiles.filter((file) =>
        importOf(name).test(readFileSync(file, "utf8")),
      );
      // Ngoại lệ có sẵn từ trước ui-shell: bộ lọc mobile của /venues đã dùng Sheet (không phải ngăn kéo tài khoản)
      const allowed =
        name === "components/ui/sheet" ? ["features/browse/components/venue-filters.tsx"] : [];
      expect(offenders.map(rel)).toEqual(allowed);
    },
  );

  it("user-nav chỉ nạp user-menu bằng dynamic(() => import(...)), không import tĩnh", () => {
    const text = read("features/auth/components/user-nav.tsx");
    expect(text).toMatch(/dynamic\(\(\) => import\("\.\/user-menu"\)/);
    expect(text).not.toMatch(/from\s+["']\.\/(user-menu|account-drawer|account-dropdown)["']/);
  });

  it("Tooltip chỉ được dùng trong khung quản trị", () => {
    const users = walk(SRC)
      .filter(isSource)
      .filter((file) => importOf("components/ui/tooltip").test(readFileSync(file, "utf8")))
      .map(rel);
    expect(users).toEqual(["components/layout/admin/admin-nav.tsx"]);
  });
});

// notification-center TC-1826 (BR-12, ADR-0016): chuông nạp lười, trang công khai không kéo danh sách / popover.
describe("chuông thông báo nạp lười (TC-1826)", () => {
  it.each([
    "features/notifications/bell-root",
    "features/notifications/notification-panel",
    "features/notifications/notification-item",
    "components/ui/popover",
  ])("không file công khai nào import %s", (name) => {
    const offenders = publicFiles.filter((file) => importOf(name).test(readFileSync(file, "utf8")));
    expect(offenders.map(rel)).toEqual([]);
  });

  it("user-nav chỉ import phần nhỏ notification-bell; bell-root chỉ nạp bằng dynamic(() => import(...))", () => {
    const nav = read("features/auth/components/user-nav.tsx");
    expect(nav).toMatch(/from\s+["']@\/features\/notifications\/notification-bell["']/);
    expect(nav).not.toMatch(/notifications\/(bell-root|notification-panel)/);
    const bell = read("features/notifications/notification-bell.tsx");
    expect(bell).toMatch(/dynamic\(\(\) => import\("\.\/bell-root"\)/);
    expect(bell).not.toMatch(/from\s+["']\.\/(bell-root|notification-panel)["']/);
  });

  it("chuông chỉ render sau khi useMe có người dùng (không render khi chưa đăng nhập)", () => {
    const nav = read("features/auth/components/user-nav.tsx");
    const loggedOutBranch = nav.slice(
      nav.indexOf("if (!me.data)"),
      nav.indexOf("<NotificationBell"),
    );
    expect(loggedOutBranch).toContain("return (");
    expect(loggedOutBranch).not.toContain("NotificationBell");
  });
});

describe("thanh tải chuyển trang (TC-648)", () => {
  it("không có app/loading.tsx ở gốc (làm mất redirect 307)", () => {
    expect(existsSync(path.join(SRC, "app/loading.tsx"))).toBe(false);
  });

  it("instrumentation-client export onRouterTransitionStart và vẫn gọi initSentry", () => {
    const text = read("instrumentation-client.ts");
    expect(text).toMatch(/export function onRouterTransitionStart\(/);
    expect(text).toContain("initSentry(");
  });

  it("NavProgress nằm trong Suspense riêng ở layout gốc", () => {
    const text = read("app/layout.tsx");
    expect(text).toMatch(/<Suspense fallback=\{null\}>\s*<NavProgress \/>\s*<\/Suspense>/);
  });
});

describe("hiện dần chỉ ở trang công khai (TC-661)", () => {
  const privateFiles = [
    ...walk(path.join(SRC, "app/admin")),
    ...walk(path.join(SRC, "app/staff")),
    ...walk(path.join(SRC, "app/account")),
    ...walk(path.join(SRC, "features/admin-bookings")),
    ...walk(path.join(SRC, "features/admin-dashboard")),
    ...walk(path.join(SRC, "features/staff-schedule")),
    ...walk(path.join(SRC, "features/my-bookings")),
    ...walk(path.join(SRC, "features/tasks")),
    ...walk(path.join(SRC, "features/people")),
    ...walk(path.join(SRC, "components/layout/admin")),
  ].filter(isSource);

  it("không có data-reveal và không mount RevealObserver", () => {
    const offenders = privateFiles.filter((file) => {
      const text = readFileSync(file, "utf8");
      return text.includes("data-reveal") || text.includes("RevealObserver");
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it("RevealObserver chỉ mount ở 3 trang công khai và không gắn lên Hero / h1 / lưới giờ", () => {
    const users = walk(SRC)
      .filter(isSource)
      .filter((file) => /<RevealObserver\s*\/>/.test(readFileSync(file, "utf8")))
      .map(rel)
      .sort();
    expect(users).toEqual([
      "app/page.tsx",
      "app/venues/(list)/page.tsx",
      "app/venues/[slug]/page.tsx",
    ]);
    const home = read("app/page.tsx");
    const heroPart = home.slice(
      home.indexOf('data-season-slot="hero"'),
      home.indexOf("<SearchForm"),
    );
    expect(heroPart).not.toContain("data-reveal");
    expect(read("features/browse/components/availability-section.tsx")).not.toContain(
      "data-reveal",
    );
  });

  it("thẻ ưu tiên (ảnh LCP) không gắn data-reveal", () => {
    expect(read("features/browse/components/venue-card.tsx")).toContain(
      'data-reveal={priority ? undefined : ""}',
    );
  });
});

describe("nút Sáng / Tối và dropdown dùng chung (TC-607, TC-626)", () => {
  it("header dùng HeaderThemeToggle; ThemeToggle chỉ dùng ở header-theme-toggle và ngăn kéo", () => {
    expect(read("components/layout/site-header.tsx")).toContain("HeaderThemeToggle");
    const users = walk(SRC)
      .filter(isSource)
      .filter((file) => importOf("components/theme/theme-toggle").test(readFileSync(file, "utf8")))
      .map(rel)
      .sort();
    expect(users).toEqual([
      "components/layout/header-theme-toggle.tsx",
      "features/auth/components/account-drawer.tsx",
    ]);
  });

  it("menu tài khoản, staff-list, task-actions-menu cùng import ui/dropdown-menu", () => {
    for (const file of [
      "features/auth/components/account-dropdown.tsx",
      "features/people/components/staff-list.tsx",
      "features/tasks/components/task-actions-menu.tsx",
    ]) {
      expect(read(file)).toContain('"@/components/ui/dropdown-menu"');
      expect(read(file)).not.toMatch(/DropdownMenu as \w+Primitive|radix-ui/);
    }
  });
});
