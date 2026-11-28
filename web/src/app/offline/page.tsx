import type { Metadata } from "next";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { StatusPage } from "@/components/brand/status-page";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

// Trang tĩnh service worker (public/sw.js) trả khi mất mạng lúc chuyển trang (ui-polish đợt 6, mục 3).
// Nút "Thử lại" là liên kết thường về trang chủ (không cần JavaScript để chạy: khi mở offline, file JS
// của trang này có thể chưa được lưu). Không đưa vào sitemap; noindex.

export const metadata: Metadata = {
  title: "Bạn đang ngoại tuyến",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <StatusPage
      title="Bạn đang ngoại tuyến"
      description="Không kết nối được tới máy chủ. Kiểm tra Wi-Fi hoặc 4G rồi thử lại; các đơn đặt sân của bạn vẫn an toàn."
      actions={
        <Button asChild className={TOUCH_TARGET}>
          <Link href="/" prefetch={false}>
            <RotateCw aria-hidden="true" />
            Thử lại
          </Link>
        </Button>
      }
    />
  );
}
