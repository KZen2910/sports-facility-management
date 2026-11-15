"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageItems } from "@/lib/pagination";
import { cn } from "@/lib/utils";
import { HistoryLink } from "./history-link";

// Phân trang danh sách đơn (design my-account 4.1). Link thật đổi URL bằng pushState (HistoryLink);
// trang hiện tại aria-current="page"; ẩn khi chỉ có 1 trang. Vùng bấm 44px trên điện thoại.

const itemClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-3 text-sm lg:min-h-9 lg:min-w-9";
const linkClass = cn(
  itemClass,
  "hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
);

type Props = {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
};

export function Pagination({ page, totalPages, hrefFor }: Props) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Phân trang" className="flex justify-center">
      <ul className="flex flex-wrap items-center justify-center gap-1">
        <li>
          {page > 1 ? (
            <HistoryLink href={hrefFor(page - 1)} className={linkClass} rel="prev">
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>Trang trước</span>
            </HistoryLink>
          ) : (
            <span className={cn(itemClass, "text-muted-foreground")} aria-disabled="true">
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>Trang trước</span>
            </span>
          )}
        </li>
        {pageItems(page, totalPages).map((item, i) =>
          item === "gap" ? (
            <li key={`gap-${i}`} aria-hidden="true" className={cn(itemClass, "px-1")}>
              …
            </li>
          ) : (
            <li key={item}>
              {item === page ? (
                <span
                  aria-current="page"
                  className={cn(itemClass, "bg-primary font-semibold text-primary-foreground")}
                >
                  <span className="sr-only">Trang </span>
                  {item}
                </span>
              ) : (
                <HistoryLink href={hrefFor(item)} className={linkClass}>
                  <span className="sr-only">Trang </span>
                  {item}
                </HistoryLink>
              )}
            </li>
          ),
        )}
        <li>
          {page < totalPages ? (
            <HistoryLink href={hrefFor(page + 1)} className={linkClass} rel="next">
              <span>Trang sau</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </HistoryLink>
          ) : (
            <span className={cn(itemClass, "text-muted-foreground")} aria-disabled="true">
              <span>Trang sau</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
