import type { Announcements, ScreenReaderInstructions } from "@dnd-kit/core";
import { COLUMN_LABELS, type TaskStatus } from "./types";

// Câu đọc màn hình khi kéo thả (design 4.2, AC-04.5, BR-14, TC-150). Thay toàn bộ câu tiếng Anh mặc
// định của dnd-kit. Hàm THUẦN; vị trí đếm từ 1.

export const SCREEN_READER_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    "Nhấn Space hoặc Enter để nhấc thẻ. Dùng phím mũi tên để di chuyển, Space hoặc Enter để thả, Esc để huỷ.",
};

export const pickUpText = (title: string) => `Đã nhấc ${title}`;
export const overText = (title: string, status: TaskStatus, position: number) =>
  `${title} đang ở cột ${COLUMN_LABELS[status]}, vị trí ${position}`;
export const dropText = (status: TaskStatus, position: number) =>
  `Đã thả vào cột ${COLUMN_LABELS[status]}, vị trí ${position}`;
export const cancelText = (title: string) => `Đã huỷ kéo, ${title} về chỗ cũ`;

export type DragPlace = { title: string; status: TaskStatus; position: number };

/**
 * @param place vị trí của thẻ đang kéo nếu thả vào `overId` (tính từ state hiện tại), null = không rõ
 */
export function makeAnnouncements(
  place: (activeId: string | number, overId: string | number | null) => DragPlace | null,
): Announcements {
  return {
    onDragStart: ({ active }) => {
      const at = place(active.id, null);
      return at ? pickUpText(at.title) : undefined;
    },
    onDragOver: ({ active, over }) => {
      // Ngay khi nhấc, dnd-kit báo "đang ở trên chính nó": bỏ qua để câu "Đã nhấc…" không bị đè
      if (!over || over.id === active.id) return undefined;
      const at = place(active.id, over.id);
      return at ? overText(at.title, at.status, at.position) : undefined;
    },
    onDragEnd: ({ active, over }) => {
      // Thả ra ngoài mọi vùng = huỷ, thẻ về chỗ cũ (gợi ý 1 review)
      if (!over) {
        const back = place(active.id, null);
        return back ? cancelText(back.title) : undefined;
      }
      const at = place(active.id, over.id);
      return at ? dropText(at.status, at.position) : undefined;
    },
    onDragCancel: ({ active }) => {
      const at = place(active.id, null);
      return at ? cancelText(at.title) : undefined;
    },
  };
}
