import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PanelShell } from "./panel-shell";

// Khung chờ của widget chat: hiện ngay khi bấm nút nổi lúc chunk khung chat đang tải, và khi tải lỗi.
const meta = {
  title: "Chat/Khung chờ",
  component: PanelShell,
  parameters: { layout: "fullscreen" },
  args: { navRem: 0, onClose: fn(), onRetry: fn() },
} satisfies Meta<typeof PanelShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DangTai: Story = { args: { variant: "loading" } };
export const Loi: Story = { args: { variant: "error" } };

export const DangTaiDienThoai: Story = {
  args: { variant: "loading" },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
