import type { Metadata } from "next";
import Link from "next/link";
import { Home, Search } from "lucide-react";
import { StatusPage } from "@/components/brand/status-page";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

// 404 chung của cả trang web (ui-polish đợt 1). Next tự trả HTTP 404 và thêm meta robots noindex.
// Cụm sân không tồn tại có trang riêng (app/venues/[slug]/not-found.tsx).

export const metadata: Metadata = {
  title: "Không tìm thấy trang",
};

export default function NotFound() {
  return (
    <StatusPage
      notFound
      title="Không tìm thấy trang này"
      description="Đường dẫn có thể đã sai hoặc trang đã được chuyển. Thử tìm một sân trống cho tối nay nhé."
      actions={
        <>
          <Button asChild className={TOUCH_TARGET}>
            <Link href="/venues">
              <Search aria-hidden="true" />
              Tìm sân
            </Link>
          </Button>
          <Button asChild variant="outline" className={TOUCH_TARGET}>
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
