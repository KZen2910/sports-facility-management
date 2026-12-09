import { toast as sonner } from "sonner";
import { toast } from "@/lib/toast";

// Toast có nút "Hoàn tác" dùng chung (design admin-calendar-dnd 4.1, TL-7). Bước 22 (dời đơn) dùng
// trước; bước 23 (huỷ, check-in) dùng lại – mỗi thao tác tự có API hoàn tác riêng, đây chỉ là phần
// giao diện.
//
// Thời gian hiện = `undoUntil − serverTime` (cả hai do API trả), KHÔNG theo đồng hồ máy: máy chạy
// lệch vài phút vẫn hiện đúng ~15 giây. Hết thời gian sonner tự ẩn toast, nút biến mất theo. Bấm
// "Hoàn tác" khoá nút (đổi chữ "Đang hoàn tác…", bỏ qua mọi lần bấm tiếp) tới khi `onUndo` xong, rồi
// ẩn toast; kết quả (thành công / lỗi) do `onUndo` tự toast.

export const UNDO_LABEL = "Hoàn tác";
export const UNDO_PENDING_LABEL = "Đang hoàn tác…";
/** Toast không hoàn tác được thì hiện như toast thường; quá dài cũng vô nghĩa (hạn máy chủ 30 giây). */
export const UNDO_MAX_MS = 30_000;
/** Thời gian chờ tối đa của toast khi đang gửi hoàn tác (transaction tối đa 12 giây). */
const PENDING_TOAST_MS = 15_000;

/** Thời gian còn lại (ms) theo đồng hồ máy chủ; thiếu / sai định dạng / đã hết → 0. */
export function undoDurationMs(undoUntil: string, serverTime: string): number {
  const remaining = Date.parse(undoUntil) - Date.parse(serverTime);
  if (!Number.isFinite(remaining) || remaining <= 0) return 0;
  return Math.min(remaining, UNDO_MAX_MS);
}

export type UndoToastOptions = {
  message: string;
  /** ISO UTC: hạn hoàn tác trên giao diện (API trả `undoUntil`). */
  undoUntil: string;
  /** ISO UTC: giờ máy chủ lúc trả `undoUntil` (`meta.serverTime`). */
  serverTime: string;
  /** Gọi API hoàn tác; tự toast kết quả. Reject cũng không làm hỏng toast. */
  onUndo: () => Promise<unknown> | void;
};

/** Hiện toast thành công kèm nút "Hoàn tác"; trả id toast. Hết hạn sẵn → toast thường, không nút. */
export function showUndoToast({ message, undoUntil, serverTime, onUndo }: UndoToastOptions) {
  const duration = undoDurationMs(undoUntil, serverTime);
  if (duration === 0) return toast.success(message);

  let busy = false;
  const id = toast.success(message, {
    duration,
    action: {
      label: UNDO_LABEL,
      onClick: (event) => {
        // Giữ toast mở (sonner đóng toast khi bấm nút, trừ khi sự kiện bị chặn mặc định)
        event.preventDefault();
        if (busy) return;
        busy = true;
        toast.success(message, {
          id,
          duration: PENDING_TOAST_MS,
          action: { label: UNDO_PENDING_LABEL, onClick: (e) => e.preventDefault() },
          actionButtonStyle: { pointerEvents: "none", opacity: 0.6 },
        });
        void Promise.resolve()
          .then(onUndo)
          .catch(() => undefined)
          .finally(() => sonner.dismiss(id));
      },
    },
  });
  return id;
}

/**
 * Cho `onInteractOutside` / `onPointerDownOutside` của hộp thoại Radix (Sheet, Dialog): bấm vào toast
 * (nút "Hoàn tác") KHÔNG đóng bảng chi tiết đang mở. Toast nằm ngoài hộp nên Radix coi là "bấm ra
 * ngoài"; bảng chi tiết phải còn mở để người dùng thấy đơn đổi trạng thái (huỷ / check-in rồi hoàn tác).
 */
export function keepOpenOnToastClick(event: Event) {
  const target = event.target;
  if (target instanceof Element && target.closest("[data-sonner-toaster]")) event.preventDefault();
}
