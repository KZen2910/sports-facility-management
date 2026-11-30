// Nạp chunk tầng 1 (khung chat). Tách riêng để một chỗ gọi `import()`; test thay thế được. Thành công
// được trình duyệt nhớ; lỗi mạng thì lần gọi sau import lại từ đầu (nút "Thử lại").
export const loadPanel = () => import("./chat-panel");

/** Tải sớm khi rê chuột / focus / chạm nút nổi; lỗi bỏ qua (bấm mở sẽ thử lại và báo lỗi). */
export function preloadPanel(): void {
  loadPanel().catch(() => {});
}
