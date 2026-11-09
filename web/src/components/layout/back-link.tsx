import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";

/** Link quay lại trang trước (ví dụ "Danh sách cụm sân"); vùng bấm 44px trên điện thoại (TC-221). */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        TOUCH_MIN,
      )}
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  );
}
