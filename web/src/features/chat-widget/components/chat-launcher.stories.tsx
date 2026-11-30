import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { ChatLauncher } from "./chat-launcher";

// Nút nổi Rái Cá (góc dưới phải, `fixed`). Trên điện thoại có thanh điều hướng đáy thì nút được nâng
// lên 3,5rem (navRem) để không đè lên thanh đó.
const meta = {
  title: "Chat/Nút nổi",
  component: ChatLauncher,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-80 bg-muted/40 p-4 text-sm text-muted-foreground">
        Nội dung trang phía sau. Nút nổi nằm ở góc dưới bên phải.
        <Story />
      </div>
    ),
  ],
  args: { open: false, navRem: 0, onToggle: fn(), onPreload: fn() },
} satisfies Meta<typeof ChatLauncher>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Dong: Story = {};
export const DangMo: Story = { args: { open: true } };

/** Điện thoại có BottomNav: nút nâng lên trên thanh điều hướng. */
export const TrenThanhDieuHuong: Story = {
  args: { navRem: 3.5 },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
