import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { venuesHref, type VenueSearch } from "../search-params";
import { SearchLink } from "./search-transition";

// Phân trang /venues bằng link thật (Google đọc được, Q11): giữ bộ lọc, trang hiện tại
// aria-current="page". Bấm thường thì chuyển trang trong transition (skeleton, BUG-02). Trang đầu / cuối: "Trang trước" / "Trang sau" là chữ không bấm được.

/** Các trang hiển thị: luôn có 1 và cuối, quanh trang hiện tại ±1; "…" khi bị ngắt quãng. */
export function pageItems(current: number, total: number): Array<number | "gap"> {
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items: Array<number | "gap"> = [];
  sorted.forEach((page, i) => {
    if (i > 0 && page - sorted[i - 1] > 1) items.push("gap");
    items.push(page);
  });
  return items;
}

const itemClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-3 text-sm lg:min-h-9 lg:min-w-9";
const linkClass = cn(
  itemClass,
  "hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
);

export function Pagination({
  search,
  page,
  totalPages,
}: {
  search: VenueSearch;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;
  const href = (p: number) => venuesHref({ ...search, page: p });

  return (
    <nav aria-label="Phân trang" className="flex justify-center">
      <ul className="flex flex-wrap items-center gap-1">
        <li>
          {page > 1 ? (
            <SearchLink href={href(page - 1)} className={linkClass} rel="prev">
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>Trang trước</span>
            </SearchLink>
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
                <SearchLink href={href(item)} className={linkClass}>
                  <span className="sr-only">Trang </span>
                  {item}
                </SearchLink>
              )}
            </li>
          ),
        )}
        <li>
          {page < totalPages ? (
            <SearchLink href={href(page + 1)} className={linkClass} rel="next">
              <span>Trang sau</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </SearchLink>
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
