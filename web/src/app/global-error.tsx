"use client";

import { StatusPage } from "@/components/brand/status-page";
import { useReportError } from "@/lib/report-error";
import "./globals.css";

// Lỗi ở chính layout gốc (header, provider…): thay cả layout nên tự có <html>, <body>. Không dùng
// next/link, Button: chỉ thẻ <a> và <button> thường để trang này không phụ thuộc thêm gì có thể lỗi.
// Font tiêu đề không có (biến font gắn ở layout) → chữ dự phòng hệ thống.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  const button =
    "inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:h-9";
  return (
    <html lang="vi">
      <body className="flex min-h-screen flex-col bg-background text-foreground">
        <main className="flex flex-1 flex-col">
          <StatusPage
            alert
            title="Trang đang gặp sự cố"
            description="Đã có lỗi ngoài ý muốn. Vui lòng thử lại, hoặc quay về trang chủ."
            actions={
              <>
                <button
                  type="button"
                  onClick={() => retry()}
                  className={`${button} bg-primary text-primary-foreground hover:bg-turf-strong`}
                >
                  Thử lại
                </button>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- layout gốc đang lỗi: tải lại hẳn trang chủ */}
                <a href="/" className={`${button} border border-border hover:bg-muted`}>
                  Về trang chủ
                </a>
              </>
            }
          />
        </main>
      </body>
    </html>
  );
}
