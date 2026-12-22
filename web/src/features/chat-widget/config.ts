// Hằng số của widget chat (design chat-widget 4.2). Nội dung câu trả lời nằm ở answers/script.ts.

/** Trang KHÔNG hiện widget (BR-02, Q1): camera quét QR chiếm màn hình; trang offline tĩnh. */
export const HIDDEN_PATHS = ["/staff/scan", "/offline"] as const;

/** Huỷ đơn được khi còn ít nhất bấy nhiêu giờ (khớp /chinh-sach-huy-don, quy tắc API). */
export const CANCEL_MIN_HOURS = 24;

/** Tối đa ký tự ô nhập (BR-08, đếm theo UTF-16). */
export const MAX_INPUT_LENGTH = 200;

/** Giữ tối đa bấy nhiêu tin trong sessionStorage (BR-09). */
export const MAX_HISTORY_MESSAGES = 50;

export const HISTORY_STORAGE_KEY = "sfc-chat:v1";
/** 2: thêm tin AI (kind "ai": chữ, liên kết có kiểu, thẻ xác nhận). Đọc được cả bản 1. */
export const HISTORY_VERSION = 2;
/** Cờ "máy không chạy nổi 3D", đặt khi 3D lỗi / chậm / mất context; sống trong tab. */
export const RENDER_STORAGE_KEY = "sfc-chat-render";

/**
 * Bật / tắt Rái Cá 3D cho mọi người dùng bằng NEXT_PUBLIC_MASCOT_3D (gắn vào bundle lúc build).
 * Mặc định TẮT (chủ dự án chốt 2026-12-22): chỉ "true" / "1" / "on" (không phân biệt hoa thường) mới bật.
 * Khi tắt luôn dùng 2.5D và không tải chunk Three.js (otter/index.ts bỏ load3D).
 */
export function isMascot3dEnabled(raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase();
  return value === "true" || value === "1" || value === "on";
}

/** Màn hình từ ngưỡng này (px) dùng khung nổi; nhỏ hơn thì toàn màn hình (BR-03). */
export const DESKTOP_QUERY = "(min-width: 640px)";

/** Thời gian "đang nghĩ" (BR-04). */
export const THINK_MIN_MS = 400;
export const THINK_MAX_MS = 800;
/** Chữ trả lời hiện dần ~40 ký tự / giây. */
export const TYPING_CHARS_PER_SECOND = 40;

/** Chiều cao nút dưới cùng của BottomNav (rem), cộng thêm vào vị trí nút nổi khi thanh đó hiện. */
export const BOTTOM_NAV_REM = 3.5;

/** Tên hiển thị của linh vật đang dùng (mascot/otter dùng cùng giá trị). */
export const MASCOT_NAME = "Rái Cá";
