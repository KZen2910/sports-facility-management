"use client";

import { useEffect, useState } from "react";

// Vùng đọc cho trình đọc màn hình (ui-polish-2 4.4, AC-04.2): MỘT câu cho mỗi lần chuyển trạng thái.
// Thay cho aria-live bọc cả vùng kết quả (làm thẻ bị đọc lại mỗi lần đổi, lỗi bị đọc 2 lần). Đặt lại rỗng
// rồi gán câu ở frame sau để quét lại CÙNG một mã vẫn được đọc lại. `nonce` tăng mỗi lần có câu mới.

export type Announcement = { text: string; nonce: number };

export function ScanAnnouncer({ announcement }: { announcement: Announcement | null }) {
  const [spoken, setSpoken] = useState("");

  useEffect(() => {
    const frame = requestAnimationFrame(() => setSpoken(announcement?.text ?? ""));
    return () => cancelAnimationFrame(frame);
  }, [announcement]);

  // Câu mới (kể cả cùng nội dung) → xoá ngay, frame sau mới gán lại
  const [lastNonce, setLastNonce] = useState<number | null>(null);
  const nonce = announcement?.nonce ?? null;
  if (nonce !== lastNonce) {
    setLastNonce(nonce);
    if (spoken !== "") setSpoken("");
  }

  return (
    <div role="status" className="sr-only">
      {spoken}
    </div>
  );
}
