import type { StorybookConfig } from "@storybook/nextjs-vite";
import tailwindcss from "@tailwindcss/vite";

// Storybook cho component giao diện (docs/testing.md). Chạy tách biệt với app: không import vào
// `next build`, nên không đổi dung lượng JS của trang. Dùng framework nextjs-vite (next/image,
// next/link, next/navigation có bản giả sẵn). App build CSS bằng @tailwindcss/turbopack; Storybook
// chạy Vite nên dùng plugin tương ứng @tailwindcss/vite (cùng phiên bản Tailwind 4).
const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-a11y"],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["../public"],
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: [...(viteConfig.plugins ?? []), tailwindcss()],
  }),
};

export default config;
