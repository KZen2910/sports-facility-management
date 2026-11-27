"use client";

import { useId, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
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
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BLOCK_ERROR_TITLES } from "../errors";
import { barPercent, isLowRate, occupancyCaption, rangeLabel, rateText } from "../format";
import { DASHBOARD_RANGES } from "../search-params";
import type { DashboardOccupancy, DashboardRange, OccupancyHour } from "../types";
import { BlockEmpty, BlockError, DashboardCard } from "./block-states";
import { OccupancyTable } from "./occupancy-table";

// Khối "Tỷ lệ lấp đầy" (design 4.2, AC-03.x). Biểu đồ tự vẽ bằng div + Tailwind, MỘT DOM cho cả hai
// hướng: dưới 1024px mỗi khung là một hàng thanh ngang (giờ · thanh width = % · chữ %), từ 1024px
// `<ul>` thành hàng cột dọc (chữ % trên, cột height = %, giờ dưới) – chỉ đổi bằng class `lg:`, không
// đo window nên không lệch hydrate. Mỗi khung có CHỮ thật "18:00" và "75%"; thanh màu aria-hidden;
// khung vắng (< 30% đã làm tròn) thêm chữ "Vắng" (hiện ở thanh ngang, sr-only ở cột dọc) và màu
// --chart-4; "Đóng cửa" không vẽ thanh. Bảng thay thế mở bằng nút "Xem dạng bảng".

type Props = {
  occupancy: DashboardOccupancy | undefined;
  range: DashboardRange;
  loading: boolean;
  error: boolean;
  /** Đang tải khoảng mới, còn giữ biểu đồ khoảng cũ. */
  stale: boolean;
  onRetry: () => void;
  onRangeChange: (range: DashboardRange) => void;
};

const SKELETON_HEIGHTS = [60, 75, 55, 25, 20, 15, 12, 18, 24, 35, 52, 78, 92, 88, 71, 45];

export function OccupancyChart({
  occupancy,
  range,
  loading,
  error,
  stale,
  onRetry,
  onRangeChange,
}: Props) {
  // Bảng mở / đóng giữ ở đây để không đóng lại khi khối tải lại (skeleton) rồi có dữ liệu
  const [tableOpen, setTableOpen] = useState(false);

  const showAverage =
    !loading && !error && occupancy?.hasActiveCourts === true && occupancy.total.rate !== null;

  let body;
  if (loading) {
    body = <ChartSkeleton />;
  } else if (error || !occupancy) {
    body = <BlockError title={BLOCK_ERROR_TITLES.occupancy} onRetry={onRetry} />;
  } else if (!occupancy.hasActiveCourts) {
    body = (
      <BlockEmpty
        message="Chưa có sân con đang hoạt động"
        action={
          <Button asChild variant="outline" className="h-11">
            <Link href="/admin/venues">Quản lý cụm sân</Link>
          </Button>
        }
      />
    );
  } else {
    body = (
      <OccupancyBody
        occupancy={occupancy}
        stale={stale}
        tableOpen={tableOpen}
        onToggleTable={() => setTableOpen((open) => !open)}
      />
    );
  }

  return (
    <DashboardCard
      id="occupancy"
      title="Tỷ lệ lấp đầy"
      busy={stale}
      subtitle={
        showAverage ? (
          <p className="text-sm font-semibold">
            Lấp đầy trung bình {formatInteger(occupancy.total.rate ?? 0)}%
          </p>
        ) : undefined
      }
      action={<RangeSelect range={range} onRangeChange={onRangeChange} />}
    >
      {body}
    </DashboardCard>
  );
}

/** Ô "Khoảng" (7 / 30 ngày gần nhất) ở góc thẻ. */
function RangeSelect({ range, onRangeChange }: Pick<Props, "range" | "onRangeChange">) {
  const rangeId = useId();
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-50">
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
  );
}

/** Nhánh có dữ liệu: biểu đồ + chú thích, câu "chưa có đơn", chú giải Vắng, nút và bảng thay thế. */
function OccupancyBody({
  occupancy,
  stale,
  tableOpen,
  onToggleTable,
}: {
  occupancy: DashboardOccupancy;
  stale: boolean;
  tableOpen: boolean;
  onToggleTable: () => void;
}) {
  const tableId = useId();
  return (
    <div className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-60")}>
      <figure className="flex flex-col gap-3">
        <ul
          className="flex flex-col gap-2 lg:flex-row lg:items-end lg:gap-2"
          data-testid="occupancy-chart"
        >
          {occupancy.hours.map((hour) => (
            <OccupancyBar key={hour.hour} hour={hour} />
          ))}
        </ul>
        <figcaption className="text-xs font-medium text-muted-foreground">
          {occupancyCaption(occupancy.range, occupancy.from, occupancy.to)}
        </figcaption>
      </figure>
      {!occupancy.hasBookings && (
        <p className="text-sm text-muted-foreground">Chưa có đơn nào trong khoảng này</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span className="size-3 rounded-xs bg-chart-4" aria-hidden="true" />
          Vắng (dưới 30%)
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          aria-expanded={tableOpen}
          aria-controls={tableId}
          onClick={onToggleTable}
        >
          {tableOpen ? "Ẩn bảng" : "Xem dạng bảng"}
          {tableOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </Button>
      </div>
      {tableOpen && <OccupancyTable id={tableId} occupancy={occupancy} />}
    </div>
  );
}

/** Một khung giờ: hàng thanh ngang dưới 1024px, cột dọc từ 1024px. */
function OccupancyBar({ hour }: { hour: OccupancyHour }) {
  const closed = hour.rate === null;
  const low = isLowRate(hour.rate);
  const style = { "--rate": `${barPercent(hour.rate)}%` } as CSSProperties;
  return (
    <li
      className="flex min-h-6 items-center gap-2 lg:h-56 lg:min-w-0 lg:flex-1 lg:flex-col lg:justify-end lg:gap-1"
      data-state={closed ? "closed" : low ? "low" : "normal"}
    >
      <span className="w-10 shrink-0 text-xs font-medium text-muted-foreground tabular-nums lg:order-3 lg:w-auto">
        <HourLabel label={hour.label} />
      </span>
      {closed ? (
        <span className="flex-1 text-xs text-muted-foreground lg:order-2 lg:flex-none lg:text-center">
          Đóng cửa
        </span>
      ) : (
        <span
          className="h-4 flex-1 overflow-hidden rounded-sm bg-muted lg:order-2 lg:flex lg:h-45 lg:w-6 lg:flex-none lg:items-end lg:bg-transparent"
          aria-hidden="true"
        >
          <span
            data-testid="occupancy-bar"
            style={style}
            className={cn(
              "block h-full w-(--rate) rounded-sm lg:h-(--rate) lg:w-full",
              low ? "bg-chart-4" : "bg-chart-1",
            )}
          />
        </span>
      )}
      <span
        className={cn(
          "w-16 shrink-0 text-right text-xs font-medium tabular-nums lg:order-1 lg:w-auto lg:text-center lg:text-[11px] lg:tracking-tight",
          low ? "text-chart-4-foreground" : "text-foreground",
          closed && "lg:hidden",
        )}
      >
        <span aria-hidden={closed || undefined}>{rateText(hour)}</span>
        {low && <span className="lg:sr-only"> Vắng</span>}
      </span>
    </li>
  );
}

/**
 * Nhãn giờ: thanh ngang ghi đủ "18:00"; cột dọc (từ 1024px) LUÔN chỉ hiện "18", phần ":00" vẫn có cho
 * trình đọc màn hình (sr-only). Không mở lại ":00" theo khổ màn hình: bề rộng mỗi cột phụ thuộc số
 * khung (tới 19) và khung trang, nên "05:0006:00…" từng dính nhau ở 1920px (fix/admin-full-width).
 */
function HourLabel({ label }: { label: string }) {
  const [hh, rest] = [label.slice(0, 2), label.slice(2)];
  if (!/^\d\d$/.test(hh) || rest !== ":00") return <>{label}</>;
  return (
    <>
      {hh}
      <span className="lg:sr-only" data-testid="hour-suffix">
        {rest}
      </span>
    </>
  );
}

function ChartSkeleton() {
  return (
    <ul
      className="flex flex-col gap-2 lg:h-56 lg:flex-row lg:items-end"
      data-testid="occupancy-skeleton"
      aria-hidden="true"
    >
      {SKELETON_HEIGHTS.map((height, i) => (
        <li
          key={i}
          className="flex items-center gap-2 lg:h-full lg:flex-1 lg:items-end lg:justify-center"
        >
          <Skeleton className="h-4 w-full lg:hidden" />
          <Skeleton className="hidden w-6 lg:block" style={{ height: `${height}%` }} />
        </li>
      ))}
    </ul>
  );
}
