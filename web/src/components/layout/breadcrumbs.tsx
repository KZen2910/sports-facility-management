import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { breadcrumbParent, type Crumb } from "./breadcrumb-items";

/**
 * Đường dẫn trang (đợt 4, mục 4.2). Máy tính (từ 640px): đủ các cấp, mục cuối là chữ thường có
 * `aria-current="page"`. Điện thoại: chỉ mục cha gần nhất dạng "‹ Tên" để không xuống dòng (thay
 * liên kết quay lại cũ, vùng bấm 44px). Mục cuối không phải link; `href` của nó chỉ dùng cho JSON-LD.
 */
export function Breadcrumbs({ items, className }: { items: readonly Crumb[]; className?: string }) {
  const parent = breadcrumbParent(items);
  return (
    <nav aria-label="Breadcrumb" className={className}>
      {parent && (
        <Link
          href={parent.href}
          className="focus-ring flex min-h-11 w-fit max-w-full items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground sm:hidden"
        >
          <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{parent.label}</span>
        </Link>
      )}
      <ol
        className={cn(
          "min-w-0 items-center gap-1 text-sm text-muted-foreground",
          parent ? "hidden sm:flex" : "flex",
        )}
      >
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li
              key={`${index}-${item.label}`}
              className={cn("flex items-center gap-1", isLast ? "min-w-0" : "shrink-0")}
            >
              {isLast || !item.href ? (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={cn("truncate", isLast && "font-medium text-foreground")}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="focus-ring rounded-sm hover:text-foreground hover:underline"
                >
                  {item.label}
                </Link>
              )}
              {!isLast && <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
