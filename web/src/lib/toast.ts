import { toast as sonnerToast, type ExternalToast } from "sonner";

// Toast chung (đợt 4, mục 4.3). Mọi component gọi `toast` từ đây, không import thẳng "sonner":
// thông báo lỗi hiện lâu hơn thành công để đọc kịp (sonner mặc định 4 giây cho mọi loại).
//
// Quy tắc câu chữ:
// - Động từ khớp nhãn nút: "Lưu" → "Đã lưu …", "Huỷ đơn" → "Đã huỷ đơn …", "Thêm" → "Đã thêm …".
// - Có đối tượng cụ thể khi biết (tên sân, mã đơn), không có dấu chấm cuối.
// - Lỗi: câu tiếng Việt theo `error.code` (getErrorMessage), không hiện mã kỹ thuật.

/** Thời gian hiện của toast thành công / thông tin (mili giây): bằng mặc định của sonner. */
export const TOAST_DURATION_MS = 4000;
/** Toast lỗi hiện lâu hơn để đọc kịp. */
export const TOAST_ERROR_DURATION_MS = 7000;

type Message = Parameters<typeof sonnerToast.success>[0];

export const toast = {
  success: (message: Message, options?: ExternalToast) =>
    options ? sonnerToast.success(message, options) : sonnerToast.success(message),
  info: (message: Message, options?: ExternalToast) =>
    options ? sonnerToast.info(message, options) : sonnerToast.info(message),
  error: (message: Message, options?: ExternalToast) =>
    sonnerToast.error(message, { duration: TOAST_ERROR_DURATION_MS, ...options }),
};

/** Rút gọn tên dài (tiêu đề việc, tên cụm sân) để toast không quá dài: "Dọn sân số 1 sau gi…". */
export function shortName(name: string, max = 40): string {
  const text = name.trim().replace(/\s+/g, " ");
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
