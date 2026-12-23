/**
 * Kích thước của nút chuông: 44px trên điện thoại, 36px từ 1024px (cùng quy ước TOUCH_TARGET). Placeholder
 * và nút thật dùng CHUNG hằng số này nên chuông nạp xong không làm header xê dịch (CLS = 0, AC-01.4).
 */
export const BELL_BOX = "size-11 shrink-0 lg:size-9";

/** Chỗ giữ cho chuông trong lúc chunk chuông đang tải. Không tương tác, ẩn khỏi trình đọc màn hình. */
export function BellPlaceholder() {
  return <span aria-hidden="true" data-testid="bell-placeholder" className={`${BELL_BOX} block`} />;
}
