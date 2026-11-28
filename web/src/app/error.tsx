"use client";

import Link from "next/link";
import { Home, RotateCcw, Search } from "lucide-react";
import { StatusPage } from "@/components/brand/status-page";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { useReportError } from "@/lib/report-error";

// Lỗi khi render trang ở server (ví dụ API không chạy khi layout hỏi /api/auth/me).
// Không hiện chi tiết kỹ thuật cho người dùng (BR-16). Ở production, lỗi từ Server Component tới đây
// chỉ còn message chung + digest, nên không đọc được error.code: lỗi "dự đoán được" như API báo
// quá nhiều request (429) được trả thành trạng thái riêng (getAreaAccess → "busy") thay vì ném lỗi.
// Giao diện theo thương hiệu (ui-polish đợt 1): Thử lại + đường đi tiếp.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  return (
    <StatusPage
      alert
      title="Không tải được trang"
      description="Máy chủ đang gặp sự cố hoặc mạng không ổn định. Vui lòng thử lại sau ít phút."
      actions={
        <>
          <Button className={TOUCH_TARGET} onClick={() => retry()}>
            <RotateCcw aria-hidden="true" />
            Thử lại
          </Button>
          <Button asChild variant="outline" className={TOUCH_TARGET}>
            <Link href="/venues">
              <Search aria-hidden="true" />
              Tìm sân
            </Link>
          </Button>
          <Button asChild variant="ghost" className={TOUCH_TARGET}>
            <Link href="/">
              <Home aria-hidden="true" />
              Về trang chủ
            </Link>
          </Button>
        </>
      }
    />
  );
}
