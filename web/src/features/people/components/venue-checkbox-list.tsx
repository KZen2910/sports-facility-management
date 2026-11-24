"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionError } from "@/components/feedback/section-error";
import { useVenueList } from "@/features/venues/api";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { VENUES_LOAD_ERROR_TITLE, readErrorMessage } from "../errors";
import type { VenueOption } from "./people-filter-form";

// Danh sách ô chọn cụm sân của hộp "Thêm nhân viên" và "Gán cụm sân" (people design 4.1, BR-05,
// Q5). Cả dòng là <label> cao 44px. Cụm ngừng hoạt động chỉ hiện khi đang được gán: có nhãn
// "Ngừng hoạt động", bỏ chọn được nhưng không chọn lại được.

/** Mọi cụm (đang hoạt động và ngừng), tối đa 50 (TL-3). */
export const useVenueOptions = () => useVenueList({ q: "", status: "all", page: 1, pageSize: 50 });

type Props = {
  idPrefix: string;
  legend: string;
  /** Cụm hiển thị theo thứ tự. */
  venues: readonly VenueOption[];
  selected: readonly number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
  describedBy?: string;
};

/** Cụm được chọn: đang hoạt động, hoặc đã gán sẵn (dù đang ngừng). */
export function selectableVenues(
  venues: readonly VenueOption[],
  assigned: readonly VenueOption[] = [],
): VenueOption[] {
  const assignedIds = new Set(assigned.map((v) => v.id));
  const shown = venues.filter((v) => v.isActive || assignedIds.has(v.id));
  // Cụm đang gán mà không có trong 50 cụm đầu tiên vẫn hiện để gỡ được
  for (const v of assigned) if (!shown.some((s) => s.id === v.id)) shown.push(v);
  return shown;
}

export function VenueCheckboxList({
  idPrefix,
  legend,
  venues,
  selected,
  onChange,
  disabled = false,
  describedBy,
}: Props) {
  const toggle = (id: number, checked: boolean) => {
    const next = checked ? [...selected, id] : selected.filter((v) => v !== id);
    // Giữ thứ tự của danh sách hiển thị
    onChange(venues.map((v) => v.id).filter((v) => next.includes(v)));
  };

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={describedBy}>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      {venues.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-4 text-center text-sm text-muted-foreground">
          Chưa có cụm sân nào đang hoạt động
        </p>
      ) : (
        <div className="flex max-h-64 flex-col divide-y overflow-y-auto rounded-lg border">
          {venues.map((v) => {
            const id = `${idPrefix}-${v.id}`;
            const checked = selected.includes(v.id);
            // Cụm ngừng: chỉ bỏ chọn được (Q5)
            const locked = disabled || (!v.isActive && !checked);
            return (
              <Label
                key={v.id}
                htmlFor={id}
                className={cn(
                  "items-center gap-3 px-3 py-2 leading-normal font-normal",
                  TOUCH_MIN,
                  locked ? "cursor-not-allowed" : "cursor-pointer hover:bg-muted/50",
                )}
              >
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={locked}
                  onCheckedChange={(value) => toggle(v.id, value === true)}
                />
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                  <span className="break-words">{v.name}</span>
                  {!v.isActive && (
                    <span className="text-xs text-muted-foreground">Ngừng hoạt động</span>
                  )}
                </span>
              </Label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

/** Đang tải / lỗi danh sách cụm trong hộp thoại. */
export function VenueOptionsState({
  query,
}: {
  query: Pick<ReturnType<typeof useVenueOptions>, "isError" | "error" | "refetch">;
}) {
  if (query.isError) {
    return (
      <SectionError
        title={VENUES_LOAD_ERROR_TITLE}
        message={readErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">Đang tải danh sách cụm sân</span>
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}
