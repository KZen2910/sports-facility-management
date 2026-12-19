import Link from "next/link";
import { Home, Search } from "lucide-react";
import { StatusPage } from "@/components/brand/status-page";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

// 404 cụm sân (AC-03.3, Q13): slug không có, cụm ngừng hoạt động, slug cũ / sai định dạng.
// Next tự trả HTTP 404 và thêm meta robots noindex. Giao diện chung StatusPage (ui-polish đợt 1).
export default function VenueNotFound() {
  return (
    <StatusPage
      notFound
      title="Không tìm thấy cụm sân"
      description="Cụm sân này không tồn tại hoặc đã ngừng nhận đặt online."
      actions={
        <>
          <Button asChild className={TOUCH_TARGET}>
            <Link href="/venues">
              <Search aria-hidden="true" />
              Xem các cụm sân khác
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
