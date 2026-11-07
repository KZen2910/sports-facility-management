// Vùng bấm tối thiểu 44px trên điện thoại (TC-221, docs/plan.md 6.2 – ưu tiên mobile); từ 1024px
// (chuột) gọn lại 36px. Không có "use client" để trang Server Component cũng import được.

/** Chiều cao cho nút, ô nhập, link dạng nút. */
export const TOUCH_TARGET = "h-11 lg:h-9";

/** Ô chọn (SelectTrigger) đặt chiều cao qua `data-[size=default]:h-8`, phải ghi đè cùng biến thể. */
export const TOUCH_SELECT = "data-[size=default]:h-11 lg:data-[size=default]:h-9";

/** Phần tử không cố định chiều cao (link chữ, mục menu): chỉ đặt chiều cao tối thiểu. */
export const TOUCH_MIN = "min-h-11 lg:min-h-9";
