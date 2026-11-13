import Link from "next/link";
import { Mail, Phone, UserRound } from "lucide-react";
import type { CurrentUser } from "@/features/auth/types";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";

// Thông tin liên hệ của khách đang đăng nhập (design booking 4.5, Q11). Thiếu số điện thoại → gợi ý
// thêm ở Hồ sơ (/account).

type Props = { user: Pick<CurrentUser, "name" | "email" | "phone"> };

export function CustomerInfo({ user }: Props) {
  return (
    <section
      aria-labelledby="customer-info-title"
      className="flex flex-col gap-3 rounded-xl border bg-background p-4 lg:p-5"
    >
      <h2 id="customer-info-title" className="text-base leading-6 font-semibold">
        Thông tin liên hệ
      </h2>
      <ul className="flex flex-col gap-2 text-sm">
        <li className="flex items-center gap-2">
          <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Họ tên: </span>
          {user.name}
        </li>
        <li className="flex min-w-0 items-center gap-2">
          <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Email: </span>
          <span className="truncate">{user.email}</span>
        </li>
        <li className="flex items-center gap-2">
          <Phone className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {user.phone ? (
            <>
              <span className="sr-only">Số điện thoại: </span>
              {user.phone}
            </>
          ) : (
            <Link
              href="/account"
              className={cn(
                "flex items-center rounded-sm underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                TOUCH_MIN,
              )}
            >
              Thêm số điện thoại ở Hồ sơ
            </Link>
          )}
        </li>
      </ul>
      <p className="text-xs leading-4 font-medium text-muted-foreground">
        Nhân viên sân dùng thông tin này để liên hệ khi cần.
      </p>
    </section>
  );
}
