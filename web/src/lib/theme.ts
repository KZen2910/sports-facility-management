// Giao diện Sáng / Tối / Theo hệ thống (ui-polish đợt 6, mục 2). Phần thuần (không React, không DOM)
// để test được; phần đọc / ghi trình duyệt nằm trong components/theme/use-theme.ts.

export const THEME_STORAGE_KEY = "sfc-theme";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
  { value: "system", label: "Theo hệ thống" },
];

/** Giá trị lạ / rỗng / null (localStorage hỏng hoặc bị sửa tay) → "system". */
export function parseThemePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return preference;
}

/**
 * Script nội tuyến đặt trong <head> (app/layout.tsx), chạy TRƯỚC khi trình duyệt vẽ để trang không
 * nháy trắng khi người dùng chọn tối. Phải tự đứng được (không import), try/catch vì localStorage có
 * thể ném lỗi (cửa sổ ẩn danh, chặn dữ liệu trang). Logic giống parseThemePreference + resolveTheme;
 * test chạy chuỗi này với document giả để giữ hai bên khớp nhau.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=null;try{p=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}var d=p==="dark"||(p!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light"}catch(e){}})();`;
