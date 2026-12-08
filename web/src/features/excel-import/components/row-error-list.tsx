import { TriangleAlert } from "lucide-react";
import { errorBanner, groupErrors } from "../copy";
import type { RowError } from "../types";

// Lỗi từng dòng của file (AC-03.1): nhóm theo sheet, sắp theo dòng. 375px: mỗi lỗi là một thẻ
// "Bảng giá · Dòng 12 · Giá mỗi giờ" + câu lỗi; từ 1024px: bảng Sheet | Dòng | Cột | Lỗi (cùng một
// DOM, đổi bố cục bằng CSS). "và N lỗi khác" = số LỖI API không trả (QA-8).

export function ErrorBanner({ errorCount }: { errorCount: number }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{errorBanner(errorCount)}</p>
    </div>
  );
}

export function RowErrorList({
  errors,
  truncated,
}: {
  errors: readonly RowError[];
  truncated: number;
}) {
  const groups = groupErrors(errors);
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border">
        <div
          aria-hidden="true"
          className="hidden grid-cols-[6rem_4rem_7.5rem_1fr] gap-x-3 bg-muted px-3 py-2 text-xs font-medium text-muted-foreground lg:grid"
        >
          <span>Sheet</span>
          <span>Dòng</span>
          <span>Cột</span>
          <span>Lỗi</span>
        </div>
        {groups.map((group) => (
          <section key={group.sheet} aria-label={`Lỗi sheet ${group.sheet}`}>
            <h3 className="bg-muted px-3 py-2 text-sm font-medium lg:hidden">
              Sheet {group.sheet} · {group.rows} dòng
            </h3>
            <ul>
              {group.items.map((item, index) => (
                <li
                  key={`${item.row}-${item.column ?? ""}-${index}`}
                  className="border-b px-3 py-3 last:border-b-0 lg:grid lg:grid-cols-[6rem_4rem_7.5rem_1fr] lg:gap-x-3 lg:py-2"
                >
                  <p className="text-sm font-medium text-red-700 lg:contents lg:font-normal dark:text-red-300">
                    <span className="lg:text-muted-foreground">{item.sheet}</span>
                    <span className="lg:hidden"> · </span>
                    <span>
                      <span className="lg:hidden">Dòng </span>
                      {item.row}
                    </span>
                    {item.column ? (
                      <>
                        <span className="lg:hidden"> · </span>
                        <span>{item.column}</span>
                      </>
                    ) : (
                      <span aria-hidden="true" className="hidden lg:inline">
                        —
                      </span>
                    )}
                    <span className="sr-only">: </span>
                  </p>
                  <p className="text-sm">{item.message}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {truncated > 0 && <p className="text-xs text-muted-foreground">và {truncated} lỗi khác</p>}
    </div>
  );
}
