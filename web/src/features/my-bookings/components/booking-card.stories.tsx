import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import type { MyBooking } from "../types";
import { BookingCard } from "./booking-card";

// Thẻ một đơn trong "Đơn của tôi". serverNow cố định để hạn huỷ và dòng "Quá hạn" không đổi theo giờ xem.
const meta = {
  title: "Đơn của tôi/Thẻ đơn",
  component: BookingCard,
  decorators: [
    (Story) => (
      <ul className="mx-auto w-full max-w-lg">
        <Story />
      </ul>
    ),
  ],
  args: {
    tab: "upcoming",
    // 10:00 VN Thứ Năm 03/12/2026
    serverNow: Date.parse("2026-12-03T03:00:00.000Z"),
    onCancel: fn(),
    onCancelSeries: fn(),
    onShowCode: fn(),
  },
} satisfies Meta<typeof BookingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const base: MyBooking = {
  id: 2984,
  // 18:00 – 19:30 VN Thứ Sáu 11/12/2026
  startAt: "2026-12-11T11:00:00.000Z",
  endAt: "2026-12-11T12:30:00.000Z",
  totalPrice: "270000",
  status: "CONFIRMED",
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  cancellable: true,
  cancelDeadline: "2026-12-10T11:00:00.000Z",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: {
    id: 1,
    slug: "clb-pickleball-sao-mai",
    name: "CLB Pickleball Sao Mai",
    address: "Số 2 Đường Mẫu, Phường Demo",
    isActive: true,
  },
  recurring: null,
};

export const DaXacNhan: Story = { args: { booking: base } };

export const ChoXacNhan: Story = { args: { booking: { ...base, id: 2985, status: "PENDING" } } };

/** Còn dưới 24 giờ tới giờ chơi: không huỷ online được. */
export const QuaHanHuy: Story = {
  args: {
    booking: {
      ...base,
      id: 3001,
      // 12:30 – 13:30 VN Thứ Sáu 04/12/2026, hạn huỷ đã qua
      startAt: "2026-12-04T05:30:00.000Z",
      endAt: "2026-12-04T06:30:00.000Z",
      cancellable: false,
      cancelDeadline: "2026-12-03T05:30:00.000Z",
    },
  },
};

/** Một buổi của chuỗi định kỳ: nhãn "Định kỳ", "Buổi 2/4" và nút "Huỷ cả chuỗi". */
export const DinhKy: Story = {
  args: {
    booking: {
      ...base,
      id: 3003,
      recurring: {
        id: 5,
        index: 2,
        weeks: 4,
        dayOfWeek: 5,
        startTime: "19:00",
        endTime: "20:30",
        cancellableCount: 3,
      },
    },
  },
};

export const DaNhanSan: Story = {
  args: {
    tab: "past",
    booking: {
      ...base,
      id: 2900,
      status: "CHECKED_IN",
      startAt: "2026-11-25T00:00:00.000Z",
      endAt: "2026-11-25T01:00:00.000Z",
      cancellable: false,
      cancelDeadline: null,
    },
  },
};

export const KhachDaHuy: Story = {
  args: {
    tab: "cancelled",
    booking: {
      ...base,
      id: 2950,
      status: "CANCELLED",
      cancelledAt: "2026-12-02T03:00:00.000Z",
      cancelledBy: "CUSTOMER",
      cancellable: false,
      cancelDeadline: null,
    },
  },
};

/** Sân huỷ hộ: hiện lý do. */
export const SanDaHuy: Story = {
  args: {
    tab: "cancelled",
    booking: {
      ...base,
      id: 2951,
      status: "CANCELLED",
      cancelledAt: "2026-12-02T03:00:00.000Z",
      cancelledBy: "ADMIN",
      cancelReason: "Sân bảo trì lưới",
      cancellable: false,
      cancelDeadline: null,
    },
  },
};

/** Điện thoại 375px. */
export const DienThoai: Story = {
  args: { booking: base },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
