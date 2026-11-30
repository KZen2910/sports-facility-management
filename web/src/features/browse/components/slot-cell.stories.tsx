import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { CellStatus } from "../types";
import { SlotCell, SlotLegend } from "./slot-cell";

// Ô giờ 4 trạng thái của lưới khung giờ (màu + chữ + biểu tượng, không chỉ dựa vào màu).
const meta = {
  title: "Tìm sân/Ô giờ",
  component: SlotCell,
  decorators: [
    (Story) => (
      <ul className="grid w-24 grid-cols-1">
        <li className="grid">
          <Story />
        </li>
      </ul>
    ),
  ],
  args: { courtId: 1, courtName: "Sân 1", date: "2026-12-09" },
} satisfies Meta<typeof SlotCell>;

export default meta;
type Story = StoryObj<typeof meta>;

const cell = (status: CellStatus) => ({ start: "18:00", status });

export const Trong: Story = { args: { cell: cell("AVAILABLE") } };
export const DaDat: Story = { args: { cell: cell("BOOKED") } };
export const Nghi: Story = { args: { cell: cell("UNAVAILABLE") } };
export const DaQua: Story = { args: { cell: cell("PAST") } };

/** Chú giải đi kèm lưới. */
export const ChuGiai: Story = {
  args: { cell: cell("AVAILABLE") },
  decorators: [
    () => (
      <div className="w-full max-w-md">
        <SlotLegend />
      </div>
    ),
  ],
};
