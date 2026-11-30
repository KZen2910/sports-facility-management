import { useEffect, type ReactNode } from "react";
import type { Decorator, Preview } from "@storybook/nextjs-vite";
import { THEME_STORAGE_KEY } from "../src/lib/theme";
import "../src/app/globals.css";

// Giao diện Sáng / Tối: app đọc class "dark" trên <html> và khoá "sfc-theme" trong localStorage
// (components/theme/use-theme.ts); đặt cả hai để component dùng useResolvedTheme (linh vật) cũng đổi.
type StoryTheme = "light" | "dark";

function ThemeSync({ theme, children }: { theme: StoryTheme; children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      window.dispatchEvent(new Event("sfc-theme-change"));
    } catch {
      // localStorage bị chặn: chỉ mất đồng bộ với useResolvedTheme, class "dark" vẫn đủ cho CSS
    }
  }, [theme]);
  return <>{children}</>;
}

const withTheme: Decorator = (Story, context) => (
  <ThemeSync theme={context.globals["theme"] === "dark" ? "dark" : "light"}>
    <Story />
  </ThemeSync>
);

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: "Giao diện",
      toolbar: {
        title: "Giao diện",
        icon: "circlehollow",
        items: [
          { value: "light", title: "Sáng" },
          { value: "dark", title: "Tối" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light" },
  parameters: {
    layout: "padded",
    controls: { matchers: { date: /Date$/i } },
    // Nền story theo token của app (bg-background) thay vì nền trắng mặc định của Storybook
    backgrounds: { disabled: true },
    a11y: { test: "todo" },
    viewport: {
      options: {
        mobile: {
          name: "Điện thoại 375px",
          styles: { width: "375px", height: "667px" },
          type: "mobile",
        },
        tablet: {
          name: "Máy tính bảng 768px",
          styles: { width: "768px", height: "1024px" },
          type: "tablet",
        },
        desktop: {
          name: "Máy tính 1280px",
          styles: { width: "1280px", height: "800px" },
          type: "desktop",
        },
      },
    },
  },
};

export default preview;
