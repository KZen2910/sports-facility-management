/**
 * Vùng đọc cho trình đọc màn hình (AC-05.2): chỉ đặt chữ KHI tin đã hiện đủ nên mỗi tin được đọc đúng
 * một lần (không đọc từng chữ khi chữ chạy dần). `key` đổi theo tin để tin mới luôn được đọc, kể cả
 * khi hai câu trả lời giống hệt nhau.
 */
export function LiveAnnouncer({
  announcement,
}: {
  announcement: { key: string; text: string } | null;
}) {
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {announcement ? <span key={announcement.key}>{announcement.text}</span> : null}
    </div>
  );
}
