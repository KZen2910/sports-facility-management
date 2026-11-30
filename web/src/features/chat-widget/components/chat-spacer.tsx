/**
 * Khối đệm trong luồng, cao 72px (nút nổi 56px + lề): để chân trang, phân trang và nút ở cuối trang
 * cuộn lên được khỏi nút nổi, không bị che (cùng cách BottomNav làm). Trang trí: aria-hidden.
 */
export function ChatSpacer() {
  return <div aria-hidden="true" className="h-[72px] shrink-0" />;
}
