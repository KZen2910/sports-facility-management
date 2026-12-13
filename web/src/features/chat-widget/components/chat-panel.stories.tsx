import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { withMe } from "@/test/storybook-with-me";
import { HISTORY_STORAGE_KEY } from "../config";
import ChatPanel from "./chat-panel";

// Khung chat thật (tầng 1) với menu soạn sẵn theo vai trò. Không có API: người đăng nhập được nạp sẵn
// vào cache (xem src/test/storybook-with-me.tsx). Khung là Dialog Radix nên nằm trong portal ở <body>.
const meta = {
  title: "Chat/Khung chat",
  component: ChatPanel,
  parameters: { layout: "fullscreen" },
  args: { onClose: fn(), navRem: 0 },
  // Lịch sử hội thoại sống trong sessionStorage: xoá để mỗi story bắt đầu từ lời chào
  beforeEach: () => {
    try {
      sessionStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // sessionStorage bị chặn: không có lịch sử để xoá
    }
  },
} satisfies Meta<typeof ChatPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Khach: Story = { decorators: [withMe(null)] };

export const KhachHangDaDangNhap: Story = {
  decorators: [
    withMe({
      id: 1,
      name: "Khách hàng Demo",
      email: "customer@demo.local",
      phone: null,
      role: "CUSTOMER",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    }),
  ],
};

export const NhanVien: Story = {
  decorators: [
    withMe({
      id: 2,
      name: "Nhân viên Demo",
      email: "staff@demo.local",
      phone: null,
      role: "STAFF",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    }),
  ],
};

export const QuanLy: Story = {
  decorators: [
    withMe({
      id: 3,
      name: "Quản lý Demo",
      email: "admin@demo.local",
      phone: null,
      role: "ADMIN",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    }),
  ],
};

/** Bấm một mục menu: tin của khách hiện ngay, Rái Cá "nghĩ" rồi gõ câu trả lời từng chữ. */
export const DangTraLoi: Story = {
  decorators: [withMe(null)],
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByRole("button", { name: "Cách đặt sân" }));
    await expect(await body.findByText("Cách đặt sân", { selector: "p" })).toBeInTheDocument();
  },
};

/** Điện thoại 375px: khung toàn màn hình. */
export const DienThoai: Story = {
  decorators: [withMe(null)],
  globals: { viewport: { value: "mobile", isRotated: false } },
};
