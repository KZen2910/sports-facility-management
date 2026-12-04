"use client";

import { PageHeader } from "@/components/layout/page-header";
import { useState } from "react";
import { Check, Plus, RefreshCw, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { ActiveFilterChips, type FilterChip } from "@/components/filters/active-filter-chips";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import { OPEN_LIMIT } from "@/lib/validation/tasks";
import {
  ALL,
  DUE_FILTERS,
  DUE_FILTER_LABELS,
  QUICK_FILTERS,
  activeFilterCount,
  filterValue,
  isQuickFilterOn,
  toggleQuickFilter,
  withFilter,
  type BoardFilters,
} from "../search-params";
import { PAGE_TITLE } from "../constants";
import type { Assignee } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Thanh công cụ của /admin/tasks (design 4.1, ui-design): h1 "Công việc", "Làm mới", "Thêm việc", bộ
// lọc (máy tính: 3 ô chọn; điện thoại: nút "Lọc · N" mở sheet), chip bộ lọc đang bật + "Xoá lọc",
// cảnh báo khi còn ít chỗ trước giới hạn 500 việc chưa Xong.

export const LIMIT_WARNING_FROM = 480;

export type VenueOption = { id: number; name: string; isActive: boolean };

type FilterProps = {
  filters: BoardFilters;
  venues: readonly VenueOption[];
  assignees: readonly Assignee[];
};

function venueOptions(venues: readonly VenueOption[]): SelectOption[] {
  return [
    { value: ALL, label: "Tất cả cụm sân" },
    { value: "none", label: "Không gắn sân" },
    ...venues.map((v) => ({
      value: String(v.id),
      label: v.isActive ? v.name : `${v.name} (ngừng hoạt động)`,
    })),
  ];
}

function assigneeOptions(assignees: readonly Assignee[], current: BoardFilters): SelectOption[] {
  const options: SelectOption[] = [
    { value: ALL, label: "Tất cả người làm" },
    { value: "unassigned", label: "Chưa giao" },
    { value: "inactive", label: "Người làm đã ngừng hoạt động" },
    ...assignees.map((a) => ({ value: String(a.id), label: a.name })),
  ];
  // Người đang lọc không còn trong danh sách (đã ngừng hoạt động): vẫn hiện để ô chọn có giá trị
  const id = current.assigneeId;
  if (typeof id === "number" && !assignees.some((a) => a.id === id)) {
    options.push({ value: String(id), label: `Nhân viên #${id}` });
  }
  return options;
}

const dueOptions: SelectOption[] = [
  { value: ALL, label: "Tất cả" },
  ...DUE_FILTERS.map((d) => ({ value: d, label: DUE_FILTER_LABELS[d] })),
];

function chipLabels({ filters, venues, assignees }: FilterProps) {
  const chips: FilterChip[] = [];
  if (filters.venueId !== undefined) {
    const name =
      filters.venueId === "none"
        ? "Không gắn sân"
        : (venues.find((v) => v.id === filters.venueId)?.name ?? `#${filters.venueId}`);
    chips.push({ key: "venueId", label: `Cụm: ${name}` });
  }
  if (filters.assigneeId !== undefined) {
    const id = filters.assigneeId;
    const name =
      id === "unassigned"
        ? "Chưa giao"
        : id === "inactive"
          ? "Đã ngừng hoạt động"
          : (assignees.find((a) => a.id === id)?.name ?? `Nhân viên #${id}`);
    chips.push({ key: "assigneeId", label: `Người làm: ${name}` });
  }
  if (filters.due !== undefined) {
    chips.push({ key: "due", label: `Hạn: ${DUE_FILTER_LABELS[filters.due]}` });
  }
  return chips;
}

function FilterFields({
  idPrefix,
  filters,
  venues,
  assignees,
  onChange,
  className,
  tour = false,
}: FilterProps & {
  idPrefix: string;
  onChange: (next: BoardFilters) => void;
  className?: string;
  /** Bản máy tính (bài hướng dẫn chỉ vào đây; bản trong sheet không gắn). */
  tour?: boolean;
}) {
  return (
    <div {...(tour ? tourAttr("kanban-filters") : {})} className={className}>
      <SelectField
        id={`${idPrefix}-venue`}
        label="Cụm sân"
        value={filterValue(filters.venueId)}
        options={venueOptions(venues)}
        onChange={(v) => onChange(withFilter(filters, "venueId", v))}
      />
      <SelectField
        id={`${idPrefix}-assignee`}
        label="Người làm"
        value={filterValue(filters.assigneeId)}
        options={assigneeOptions(assignees, filters)}
        onChange={(v) => onChange(withFilter(filters, "assigneeId", v))}
      />
      <SelectField
        id={`${idPrefix}-due`}
        label="Hạn"
        value={filterValue(filters.due)}
        options={dueOptions}
        onChange={(v) => onChange(withFilter(filters, "due", v))}
      />
    </div>
  );
}

type Props = FilterProps & {
  refreshing: boolean;
  openTotal: number | null;
  onRefresh: () => void;
  onAdd: () => void;
  onFiltersChange: (next: BoardFilters) => void;
  /** Sheet bộ lọc (điện thoại) mở / đóng – trang tạm dừng polling khi mở. */
  onFilterSheetChange: (open: boolean) => void;
};

export function BoardToolbar({
  filters,
  venues,
  assignees,
  refreshing,
  openTotal,
  onRefresh,
  onAdd,
  onFiltersChange,
  onFilterSheetChange,
}: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<BoardFilters>(filters);
  const count = activeFilterCount(filters);
  const chips = chipLabels({ filters, venues, assignees });

  const openSheet = (open: boolean) => {
    if (open) setDraft(filters);
    setSheetOpen(open);
    onFilterSheetChange(open);
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        size="lg"
        title={PAGE_TITLE}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11"
              aria-label="Làm mới"
              aria-busy={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw className={cn(refreshing && "animate-spin")} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              {...tourAttr("kanban-add")}
              className={cn(TOUCH_TARGET, "hidden lg:inline-flex")}
              onClick={onAdd}
            >
              <Plus aria-hidden="true" />
              Thêm việc
            </Button>
          </>
        }
      />

      <div role="group" aria-label="Lọc nhanh" className="flex flex-wrap gap-2">
        {QUICK_FILTERS.map((quick) => {
          const on = isQuickFilterOn(filters, quick.id);
          return (
            <Button
              key={quick.id}
              type="button"
              variant="outline"
              aria-pressed={on}
              className={cn(
                TOUCH_TARGET,
                "rounded-full",
                // Đang bật: nền màu chính + dấu tích (không chỉ dựa vào màu)
                on &&
                  "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
              )}
              onClick={() => onFiltersChange(toggleQuickFilter(filters, quick.id))}
            >
              {on && <Check aria-hidden="true" />}
              {quick.label}
            </Button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:hidden">
        <Button
          type="button"
          variant="outline"
          {...tourAttr("kanban-filter-button")}
          className="h-11"
          aria-haspopup="dialog"
          onClick={() => openSheet(true)}
        >
          <SlidersHorizontal aria-hidden="true" />
          {count > 0 ? `Lọc · ${count}` : "Lọc"}
        </Button>
        <Button type="button" {...tourAttr("kanban-add")} className="h-11" onClick={onAdd}>
          <Plus aria-hidden="true" />
          Thêm việc
        </Button>
      </div>

      <FilterFields
        tour
        idPrefix="filter"
        filters={filters}
        venues={venues}
        assignees={assignees}
        onChange={onFiltersChange}
        className="hidden gap-4 lg:grid lg:grid-cols-[repeat(3,minmax(0,15rem))] lg:items-end"
      />

      <ActiveFilterChips
        chips={chips}
        clearLabel="Xoá lọc"
        onRemove={(key) => onFiltersChange(withFilter(filters, key as keyof BoardFilters, ALL))}
        onClearAll={() => onFiltersChange({})}
      />

      {openTotal !== null && openTotal >= LIMIT_WARNING_FROM && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>Còn {Math.max(0, OPEN_LIMIT - openTotal)} chỗ trước giới hạn 500</p>
        </div>
      )}

      <Sheet open={sheetOpen} onOpenChange={openSheet}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader className="pr-14">
            <SheetTitle className="text-lg font-semibold">Bộ lọc</SheetTitle>
            <SheetDescription>Lọc bảng theo cụm sân, người làm và hạn.</SheetDescription>
          </SheetHeader>
          <FilterFields
            idPrefix="filter-sheet"
            filters={draft}
            venues={venues}
            assignees={assignees}
            onChange={setDraft}
            className="flex flex-col gap-4 px-4"
          />
          <SheetFooter className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                onFiltersChange({});
                openSheet(false);
              }}
            >
              Xoá lọc
            </Button>
            <Button
              type="button"
              className="h-11"
              onClick={() => {
                onFiltersChange(draft);
                openSheet(false);
              }}
            >
              Áp dụng
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
