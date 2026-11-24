"use client";

import type { ReactNode } from "react";
import { UsersRound } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/features/my-bookings/components/pagination";
import { TOUCH_TARGET } from "@/lib/touch";
import { pushUrl } from "@/lib/url-history";
import { cn } from "@/lib/utils";
import { readErrorMessage } from "../errors";
import type { PageMeta } from "../types";
import { PeopleListSkeleton } from "./staff-list";

// Phần thân danh sách dùng chung của /admin/staff và /admin/customers (people design 4.1, 4.2):
// 4 trạng thái skeleton / lỗi + Thử lại / rỗng (chưa có, không khớp bộ lọc, trang vượt) / danh sách
// + phân trang. Trang truyền chữ, đường dẫn và cách vẽ danh sách; logic trạng thái nằm một chỗ.

type Props<T> = {
  /** "nhân viên" / "khách hàng": ghép vào câu tải, câu rỗng. */
  noun: string;
  errorTitle: string;
  /** Rỗng khi chưa có ai (không lọc): câu hướng dẫn và nút (nếu có). */
  emptyDescription: string;
  emptyAction?: ReactNode;
  wide: boolean;
  loading: boolean;
  data: { data: T[]; meta: Pick<PageMeta, "total" | "totalPages"> } | undefined;
  error: unknown;
  isPlaceholderData: boolean;
  onRetry: () => void;
  page: number;
  /** Đang có bộ lọc → rỗng là "không phù hợp" kèm nút "Xoá bộ lọc". */
  filtered: boolean;
  hrefFor: (page: number) => string;
  /** URL khi bấm "Xoá bộ lọc". */
  clearHref: string;
  renderList: (items: T[]) => ReactNode;
};

export function PeopleListBody<T>({
  noun,
  errorTitle,
  emptyDescription,
  emptyAction,
  wide,
  loading,
  data,
  error,
  isPlaceholderData,
  onRetry,
  page,
  filtered,
  hrefFor,
  clearHref,
  renderList,
}: Props<T>) {
  if (loading) return <PeopleListSkeleton wide={wide} label={`Đang tải danh sách ${noun}`} />;
  if (!data) {
    return <SectionError title={errorTitle} message={readErrorMessage(error)} onRetry={onRetry} />;
  }
  if (data.data.length === 0) {
    const icon = <UsersRound aria-hidden="true" />;
    const outlineButton = (label: string, href: string) => (
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        onClick={() => pushUrl(href)}
      >
        {label}
      </Button>
    );
    if (data.meta.total > 0 && page > 1) {
      return (
        <EmptyState
          icon={icon}
          title={`Trang này không có ${noun}`}
          action={outlineButton("Về trang 1", hrefFor(1))}
        />
      );
    }
    if (filtered) {
      return (
        <EmptyState
          icon={icon}
          title={`Không có ${noun} nào phù hợp`}
          description="Thử bỏ bớt điều kiện lọc."
          action={outlineButton("Xoá bộ lọc", clearHref)}
        />
      );
    }
    return (
      <EmptyState
        icon={icon}
        title={`Chưa có ${noun} nào`}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }
  return (
    <div
      aria-busy={isPlaceholderData}
      className={cn("flex flex-col gap-6 transition-opacity", isPlaceholderData && "opacity-60")}
    >
      {renderList(data.data)}
      <Pagination page={page} totalPages={data.meta.totalPages} hrefFor={hrefFor} />
    </div>
  );
}
