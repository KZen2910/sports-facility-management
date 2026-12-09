import type { Announcements, ScreenReaderInstructions } from "@dnd-kit/core";
import { formatBookingCode, formatShortDayDate } from "@/lib/format";
import { parseCellId, parseDraggableId } from "./move";

// Câu đọc màn hình khi kéo thả đơn trên bảng tuần (design 4.2, AC-02.4, TC-148). Thay toàn bộ câu
// tiếng Anh mặc định của dnd-kit. Kéo thả chỉ bằng chuột; câu hướng dẫn trỏ người dùng bàn phím sang
// nút "Dời đơn" (Q13).

export const MOVE_SR_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable: "Nhấn Enter để mở chi tiết, dùng nút Dời đơn để đổi sân hoặc giờ",
};

export const MOVE_ROLE_DESCRIPTION = "đơn kéo được";

type CourtNameOf = (courtId: number) => string | null;

const codeOf = (id: string | number) => {
  const bookingId = parseDraggableId(id);
  return bookingId === null ? "đơn" : `đơn ${formatBookingCode(bookingId)}`;
};

const placeOf = (overId: string | number, courtName: CourtNameOf): string | null => {
  const cell = parseCellId(overId);
  if (!cell) return null;
  return `${courtName(cell.courtId) ?? "sân"}, ${formatShortDayDate(cell.date)}`;
};

export function makeMoveAnnouncements(courtName: CourtNameOf): Announcements {
  return {
    onDragStart: ({ active }) => `Đã nhấc ${codeOf(active.id)}`,
    onDragOver: ({ active, over }) => {
      const place = over ? placeOf(over.id, courtName) : null;
      return place ? `${codeOf(active.id)} đang ở trên ${place}` : undefined;
    },
    onDragEnd: ({ active, over }) => {
      const place = over ? placeOf(over.id, courtName) : null;
      return place
        ? `Đã thả ${codeOf(active.id)} vào ${place}`
        : `Đã huỷ kéo, ${codeOf(active.id)} về chỗ cũ`;
    },
    onDragCancel: ({ active }) => `Đã huỷ kéo, ${codeOf(active.id)} về chỗ cũ`,
  };
}
