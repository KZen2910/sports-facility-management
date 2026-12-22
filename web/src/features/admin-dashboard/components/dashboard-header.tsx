"use client";

import { useId } from "react";
import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportDialog } from "@/features/excel-export/export-dialog";
import type { VenueListItem } from "@/features/venues/types";
import { VENUE_LIST_ERROR } from "../errors";
import { rangeLabel } from "../format";
import { DASHBOARD_RANGES } from "../search-params";
import type { DashboardRange } from "../types";
import { DashboardTitle } from "./dashboard-title";

// Đầu trang /admin (design 4.1; wave2 điểm 2): h1 "Tổng quan" rồi MỘT thanh công cụ: ô "Cụm sân", ô
// "Khoảng" (7 / 30 ngày, chuyển ra từ thẻ biểu đồ), "Cập nhật lúc HH:mm" (serverTime mới nhất) và nút
// "Làm mới" (icon + chữ từ 640px, dưới 640px chỉ icon; luôn aria-label; khoá khi đang tải). Một DOM,
// đổi vị trí bằng lưới: điện thoại cụm rộng hết hàng, hàng 2 khoảng + nút, hàng 3 dòng cập nhật; từ
// 1024px cả bốn nằm một hàng (cụm | khoảng | cập nhật dồn phải | làm mới), không cuộn ngang.

const ALL = "all";

type VenueOption = { value: string; label: string; inactive: boolean };

/**
 * Mục của ô cụm (AC-04.1): "Tất cả cụm sân", cụm đang hoạt động A→Z, rồi cụm ngừng A→Z (kèm nhãn
 * "Ngừng hoạt động"). Cụm trên URL không nằm trong 50 cụm đầu → thêm mục "Cụm #id" (TL-8).
 */
export function venueOptions(
  venues: readonly Pick<VenueListItem, "id" | "name" | "isActive">[],
  venueId: number | null,
): VenueOption[] {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "vi");
  const active = venues.filter((v) => v.isActive).sort(byName);
  const inactive = venues.filter((v) => !v.isActive).sort(byName);
  const options: VenueOption[] = [
    { value: ALL, label: "Tất cả cụm sân", inactive: false },
    ...[...active, ...inactive].map((v) => ({
      value: String(v.id),
      label: v.name,
      inactive: !v.isActive,
    })),
  ];
  if (venueId !== null && !venues.some((v) => v.id === venueId)) {
    options.push({ value: String(venueId), label: `Cụm #${venueId}`, inactive: false });
  }
  return options;
}

type Props = {
  venues: readonly VenueListItem[] | undefined;
  venuesLoading: boolean;
  venuesError: boolean;
  venueId: number | null;
  onSelectVenue: (venueId: number | null) => void;
  range: DashboardRange;
  onRangeChange: (range: DashboardRange) => void;
  updatedText: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  /** meta.serverTime của khối doanh thu: "hôm nay" cho hộp xuất Excel. */
  serverTime?: string;
};

export function DashboardHeader({
  venues,
  venuesLoading,
  venuesError,
  venueId,
  onSelectVenue,
  range,
  onRangeChange,
  updatedText,
  refreshing,
  onRefresh,
  serverTime,
}: Props) {
  const selectId = useId();
  const rangeId = useId();
  const errorId = useId();
  // Danh sách cụm lỗi → chỉ còn "Tất cả cụm sân" (+ cụm đang xem) và chữ nhỏ báo lỗi
  const options = venueOptions(venues ?? [], venueId);

  return (
    <div
      data-season-slot="page-head"
      data-season-frame="head-admin"
      className="relative flex flex-col gap-3 lg:gap-4"
    >
      <DashboardTitle />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-3 xl:grid-cols-[17.5rem_12.5rem_minmax(0,1fr)_auto]">
        <div className="col-span-2 flex flex-col gap-1.5 xl:col-span-1">
          <Label htmlFor={selectId}>Cụm sân</Label>
          {venuesLoading ? (
            <Skeleton className="h-11 w-full" data-testid="venue-select-skeleton" />
          ) : (
            <Select
              value={venueId === null ? ALL : String(venueId)}
              onValueChange={(value) => onSelectVenue(value === ALL ? null : Number(value))}
            >
              <SelectTrigger
                id={selectId}
                className="w-full data-[size=default]:h-11"
                aria-describedby={venuesError ? errorId : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-80">
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value} className="min-h-11">
                    {option.label}
                    {option.inactive && (
                      <Badge variant="secondary" className="ml-1 font-normal">
                        Ngừng hoạt động
                      </Badge>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {venuesError && (
            <p id={errorId} className="text-xs text-red-700 dark:text-red-300">
              {VENUE_LIST_ERROR}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={rangeId}>Khoảng</Label>
          <Select
            value={String(range)}
            onValueChange={(value) => onRangeChange(value === "30" ? 30 : 7)}
          >
            <SelectTrigger id={rangeId} className="w-full data-[size=default]:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {DASHBOARD_RANGES.map((value) => (
                <SelectItem key={value} value={String(value)} className="min-h-11">
                  {rangeLabel(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div
          className="order-last col-span-2 text-sm text-muted-foreground xl:order-none xl:col-span-1 xl:pb-3 xl:text-right"
          aria-live="polite"
        >
          {updatedText ?? (
            <Skeleton className="h-4 w-35 xl:ml-auto" data-testid="updated-skeleton" />
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="size-11 sm:w-auto sm:px-4"
            aria-label="Làm mới số liệu"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RotateCcw aria-hidden="true" />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
          <ExportDialog venues={venues} venueId={venueId} serverTime={serverTime} />
        </div>
      </div>
    </div>
  );
}
