import type { DragPlace } from "./announcements";
import { locate, moveTaskLocal } from "./board-order";
import type { TaskColumns } from "./types";

// Trạng thái kéo MỚI NHẤT ngoài vòng render (design 4.2). dnd-kit gọi onDragOver / onDragEnd của
// trang và câu đọc màn hình trong CÙNG một lượt, trước khi React render lại – nên câu đọc phải tính từ
// bản ghi này chứ không từ state. Một instance cho mỗi bảng (giữ bằng useState).

export type DragState = { id: number; columns: TaskColumns };

export class DragTracker {
  /** Dữ liệu bảng hiện tại (khi không kéo). */
  columns: TaskColumns | null = null;
  /** Đang kéo: thẻ + thứ tự cục bộ. */
  drag: DragState | null = null;
  /** Vừa thả: thứ tự cuối (câu "Đã thả…" không áp `over` lần nữa). */
  dropped: TaskColumns | null = null;
  /** Thứ tự dự kiến sau sự kiện onDragOver gần nhất (cho câu "đang ở cột …"). */
  overView: { overId: string | number; columns: TaskColumns } | null = null;

  setColumns(columns: TaskColumns): void {
    this.columns = columns;
  }

  setDrag(drag: DragState | null): void {
    this.drag = drag;
  }

  setDropped(dropped: TaskColumns | null): void {
    this.dropped = dropped;
  }

  setOverView(overView: { overId: string | number; columns: TaskColumns } | null): void {
    this.overView = overView;
  }

  /** Vị trí của thẻ đang kéo nếu thả vào `overId` (null = vị trí hiện tại). */
  place = (activeId: string | number, overId: string | number | null): DragPlace | null => {
    if (typeof activeId !== "number") return null;
    const dropped = this.dropped;
    let cols = dropped ?? this.drag?.columns ?? this.columns;
    if (!cols) return null;
    if (overId !== null && !dropped) {
      // onDragOver vừa tính xong (cùng lượt) → dùng đúng kết quả đó, không đoán lại
      const view = this.overView;
      cols = view && view.overId === overId ? view.columns : moveTaskLocal(cols, activeId, overId);
    }
    const at = locate(cols, activeId);
    if (!at) return null;
    return {
      title: cols[at.status][at.index].title,
      status: at.status,
      // Vào Xong luôn lên đầu (TL-1)
      position: at.status === "DONE" ? 1 : at.index + 1,
    };
  };
}
