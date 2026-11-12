import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

// 404 cụm sân (AC-03.3, Q13): slug không có, cụm ngừng hoạt động, slug cũ / sai định dạng.
// Next tự trả HTTP 404 và thêm meta robots noindex.
export default function VenueNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <SearchX className="size-12 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-2xl leading-8 font-bold">Không tìm thấy cụm sân</h1>
      <p className="text-sm text-muted-foreground">
        Cụm sân này không tồn tại hoặc đã ngừng nhận đặt online.
      </p>
      <Button asChild className={TOUCH_TARGET}>
        <Link href="/venues">Xem các cụm sân khác</Link>
      </Button>
    </div>
  );
}
