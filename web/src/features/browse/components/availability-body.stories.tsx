import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { Availability, Cell, CellStatus, CourtCells } from "../types";
import { AvailabilityBody } from "./availability-body";

// Lưới giờ trống của một cụm sân trong một ngày: < 1024px là chọn sân con + lưới 4 cột, từ 1024px là
// bảng sân × giờ cuộn ngang. Đổi cỡ khung bằng thanh công cụ Viewport để xem cả hai.
const meta = {
  title: "Tìm sân/Lưới giờ trống",
  component: AvailabilityBody,
  parameters: { layout: "padded" },
  args: {
    date: "2026-12-09",
    isToday: false,
    showingOld: false,
    refreshError: null,
    selectedId: 1,
    sportName: (sportId: number) => (sportId === 1 ? "Cầu lông" : "Pickleball"),
    onSelect: () => undefined,
  },
} satisfies Meta<typeof AvailabilityBody>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ô từ 06:00 tới 21:30, mỗi 30 phút; `statusAt` quyết định trạng thái từng ô. */
const cellsOf = (statusAt: (index: number) => CellStatus): Cell[] =>
  Array.from({ length: 32 }, (_, index) => {
    const minutes = 6 * 60 + index * 30;
    const start = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 === 0 ? "00" : "30"}`;
    return { start, status: statusAt(index) };
  });

const court = (
  id: number,
  name: string,
  sportId: number,
  statusAt: (index: number) => CellStatus,
): CourtCells => ({ id, name, sportId, cells: cellsOf(statusAt) });

const availability = (courts: CourtCells[]): Availability => ({
  date: "2026-12-09",
  slotMinutes: 30,
  openTime: "06:00",
  closeTime: "22:00",
  generatedAt: "2026-12-08T03:00:00.000Z",
  courts,
});

// Buổi tối (17:00–21:00 = ô 22–29) đông, trưa nghỉ vệ sinh sàn, còn lại trống
const mixed = availability([
  court(1, "Sân cầu lông 1", 1, (i) => (i >= 24 && i < 28 ? "BOOKED" : "AVAILABLE")),
  court(2, "Sân cầu lông 2", 1, (i) => {
    if (i >= 10 && i < 14) return "UNAVAILABLE";
    return i >= 20 && i < 26 ? "BOOKED" : "AVAILABLE";
  }),
  court(3, "Sân pickleball 1", 2, (i) => (i % 5 === 0 ? "BOOKED" : "AVAILABLE")),
]);

export const CoDuLieu: Story = { args: { data: mixed } };

/** Hôm nay: các ô đã qua giờ hiện "Đã qua", không bấm được. */
export const HomNay: Story = {
  args: {
    isToday: true,
    data: availability([
      court(1, "Sân cầu lông 1", 1, (i) =>
        i < 12 ? "PAST" : i >= 24 && i < 28 ? "BOOKED" : "AVAILABLE",
      ),
      court(2, "Sân cầu lông 2", 1, (i) => (i < 12 ? "PAST" : "AVAILABLE")),
    ]),
  },
};

/** Kín: không còn ô trống nào. */
export const KinHet: Story = {
  args: { data: availability([court(1, "Sân cầu lông 1", 1, () => "BOOKED")]) },
};

/** Đang chờ lưới của ngày mới: hiện lưới cũ làm mờ. */
export const DangChuyenNgay: Story = { args: { data: mixed, showingOld: true } };

/** Làm mới thất bại nhưng vẫn còn lưới cũ để xem. */
export const LamMoiLoi: Story = {
  args: { data: mixed, refreshError: "Không cập nhật được lịch sân, đang hiện dữ liệu cũ." },
};

/** Cụm không còn sân nhận đặt. */
export const Rong: Story = { args: { data: availability([]) } };

/** Màn hình điện thoại 375px: chọn sân con + lưới 4 cột. */
export const DienThoai: Story = {
  args: { data: mixed },
  globals: { viewport: { value: "mobile", isRotated: false } },
};
