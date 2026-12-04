import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TourBubble } from "./tour-bubble";

// Bong bóng bài hướng dẫn (design 4.7): bước giữa, bước đầu (không có "Quay lại"), bước cuối ("Xong"),
// câu thay thế, đang tìm, đích khuất; sáng / tối (thanh công cụ của Storybook) và 375px (điện thoại).
// Bong bóng là `fixed`; khung bao có transform để nó nằm trong khung truyện chứ không dính góc cửa sổ.
const meta = {
  title: "Hướng dẫn/Bong bóng",
  component: TourBubble,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div style={{ transform: "translateZ(0)", minHeight: 260, padding: 16 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    titleId: "tour-title",
    descId: "tour-desc",
    tourTitle: "Đặt sân một lần",
    stepId: "pick-date",
    k: 2,
    n: 6,
    text: "Chọn ngày bạn muốn chơi, từ hôm nay đến 13 ngày tới.",
    resolution: "target",
    canBack: true,
    canNext: true,
    isLast: false,
    edge: null,
    onBack: fn(),
    onNext: fn(),
    onExit: fn(),
    style: { transform: "translate(16px, 16px)" },
  },
} satisfies Meta<typeof TourBubble>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BuocGiua: Story = {};
export const BuocDau: Story = { args: { k: 1, canBack: false } };
export const BuocCuoi: Story = {
  args: {
    k: 6,
    isLast: true,
    stepId: "confirm",
    text: "Kiểm tra lại giờ và giá, rồi bấm nút này để đặt. Rái Cá không bấm thay bạn.",
  },
};
export const CauThayThe: Story = {
  args: {
    resolution: "missing",
    text: "Bạn chưa có đơn sắp tới. Khi có đơn, nút Huỷ nằm ở đây",
    missingTourLabel: "Xem bài Đặt sân một lần",
    onMissingTour: fn(),
  },
};
export const DangTim: Story = {
  args: { resolution: "thinking", text: "Rái Cá đang tìm phần này…" },
};
export const DichKhuatPhiaDuoi: Story = { args: { edge: "below" } };
export const LoiKet: Story = { args: { final: true, text: "Bạn làm được rồi!" } };
export const DienThoai375: Story = {
  globals: { viewport: { value: "mobile", isRotated: false } },
};
