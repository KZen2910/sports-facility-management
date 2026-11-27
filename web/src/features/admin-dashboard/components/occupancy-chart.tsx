"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BLOCK_ERROR_TITLES } from "../errors";
import {
  barPercent,
  hourTooltipText,
  isLowRate,
  nowMarker,
  occupancyCaption,
  peakHourIndex,
  rateText,
  type NowMarker,
} from "../format";
import type { DashboardOccupancy, OccupancyHour } from "../types";
import { BlockEmpty, BlockError, DashboardCard } from "./block-states";
import { OccupancyTable } from "./occupancy-table";

// Khối "Tỷ lệ lấp đầy" (design 4.2, AC-03.x; wave2 điểm 3, 8, 10). Biểu đồ tự vẽ bằng div + Tailwind,
// MỘT DOM cho cả hai hướng: dưới 1024px mỗi khung là một hàng thanh ngang (giờ · thanh width = % · chữ
// %), từ 1024px `<ul>` thành hàng cột dọc (chữ % trên, cột height = %, giờ dưới) – chỉ đổi bằng class
// `lg:`, không đo window nên không lệch hydrate. Mỗi khung có CHỮ thật "18:00" và "75%"; thanh màu
// aria-hidden; khung vắng (< 30% đã làm tròn): cột nhạt hơn, dưới 1024px thêm vòng rỗng cạnh %, chữ
// "Vắng" chỉ cho trình đọc màn hình; "Đóng cửa" không vẽ
// thanh. Từ 1024px thêm: đường kẻ mờ 25 / 50 / 75 / 100%, cột cao nhất đậm + nhãn "Cao điểm" (các cột
// khác nhạt hơn), tooltip khi rê chuột HOẶC focus bàn phím (mỗi khung là một điểm Tab), vạch "Bây
// giờ" theo giờ VN khi khoảng gồm hôm nay. Dưới 1024px dòng của khung đang diễn ra có chấm cờ góc.
// Bảng thay thế mở bằng nút "Xem dạng bảng". Cột mọc lên một lần bằng CSS (tắt khi giảm chuyển động).

type Props = {
  occupancy: DashboardOccupancy | undefined;
  loading: boolean;
  error: boolean;
  /** Đang tải khoảng mới, còn giữ biểu đồ khoảng cũ. */
  stale: boolean;
  onRetry: () => void;
};

const SKELETON_HEIGHTS = [60, 75, 55, 25, 20, 15, 12, 18, 24, 35, 52, 78, 92, 88, 71, 45];

export function OccupancyChart({ occupancy, loading, error, stale, onRetry }: Props) {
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
      className="lg:flex-1"
    >
      {body}
    </DashboardCard>
  );
}

/** Giờ hiện tại cho vạch "Bây giờ": chỉ có sau khi mount (null lúc render đầu) và tự cập nhật mỗi phút. */
function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Bốn đường kẻ mờ của biểu đồ cột (chỉ từ 1024px): vùng cột cao 160px, trùng `lg:h-40`. */
const GRID_LINES = [100, 75, 50, 25] as const;

/** Nhánh có dữ liệu: biểu đồ + chú thích, câu "chưa có đơn", chú giải, nút và bảng thay thế. */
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
  const now = useNow();
  const peak = peakHourIndex(occupancy.hours);
  const marker = now ? nowMarker(occupancy.hours, occupancy.to, now) : null;
  const count = occupancy.hours.length;
  return (
    <div className={cn("flex flex-col gap-4 transition-opacity", stale && "opacity-60")}>
      <figure className="flex flex-col gap-3">
        <div className="relative lg:pt-6 lg:pb-5 lg:pl-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-10 hidden h-40 lg:block"
            data-testid="occupancy-grid"
          >
            {GRID_LINES.map((percent) => (
              <div
                key={percent}
                className="absolute inset-x-0 border-t border-dashed border-border"
                style={{ bottom: `${percent}%` }}
              >
                <span className="absolute -top-2 left-0 w-8 text-right text-[10px] leading-4 text-muted-foreground tabular-nums">
                  {percent}%
                </span>
              </div>
            ))}
          </div>
          <ul
            className="relative flex flex-col gap-2 lg:flex-row lg:items-end lg:gap-2"
            data-testid="occupancy-chart"
          >
            {occupancy.hours.map((hour, i) => (
              <OccupancyBar
                key={hour.hour}
                hour={hour}
                index={i}
                count={count}
                peak={i === peak}
                now={marker?.index === i}
              />
            ))}
          </ul>
          {marker && <NowLine marker={marker} count={count} />}
        </div>
        <figcaption className="text-xs font-medium text-muted-foreground">
          {occupancyCaption(occupancy.range, occupancy.from, occupancy.to)}
        </figcaption>
      </figure>
      {!occupancy.hasBookings && (
        <p className="text-sm text-muted-foreground">Chưa có đơn nào trong khoảng này</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {peak !== null && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="size-3 rounded-xs bg-chart-1" aria-hidden="true" />
              Cao điểm
            </p>
          )}
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <span
              className="size-2 rounded-full border border-muted-foreground lg:size-3 lg:rounded-xs lg:border-0 lg:bg-chart-1/35"
              aria-hidden="true"
            />
            Vắng (dưới 30%)
          </p>
          {marker && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className="h-3 w-0.5 bg-flag" aria-hidden="true" />
              Bây giờ
            </p>
          )}
        </div>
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

/** Vạch dọc "Bây giờ" (từ 1024px). Mỗi khung chiếm (100% + 0,5rem) / n gồm cả khe giữa các cột. */
function NowLine({ marker, count }: { marker: NowMarker; count: number }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-6 right-0 bottom-5 left-9 hidden lg:block"
      data-testid="now-line"
    >
      <div
        className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-flag"
        style={{ left: `calc(${marker.position / count} * (100% + 0.5rem))` }}
      >
        <span className="absolute top-full left-1/2 mt-0.5 -translate-x-1/2 text-[11px] leading-4 font-medium whitespace-nowrap text-foreground">
          Bây giờ
        </span>
      </div>
    </div>
  );
}

/** Một khung giờ: hàng thanh ngang dưới 1024px, cột dọc từ 1024px. */
function OccupancyBar({
  hour,
  index,
  count,
  peak,
  now,
}: {
  hour: OccupancyHour;
  index: number;
  count: number;
  peak: boolean;
  now: boolean;
}) {
  const tooltipId = useId();
  const closed = hour.rate === null;
  const low = isLowRate(hour.rate);
  const style = { "--rate": `${barPercent(hour.rate)}%`, "--i": index } as CSSProperties;
  // Tooltip canh theo vị trí cột để không tràn khỏi khung: nửa đầu canh trái, nửa cuối canh phải
  const align =
    index < count / 3
      ? "left-0"
      : index >= (count * 2) / 3
        ? "right-0"
        : "left-1/2 -translate-x-1/2";
  return (
    <li
      tabIndex={0}
      aria-describedby={tooltipId}
      className="group relative flex min-h-6 items-center gap-2 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-50 lg:min-w-0 lg:flex-1 lg:flex-col lg:justify-end lg:gap-1"
      data-state={closed ? "closed" : low ? "low" : "normal"}
      data-peak={peak || undefined}
    >
      <span className="w-10 shrink-0 text-xs font-medium text-muted-foreground tabular-nums lg:order-3 lg:h-4 lg:w-auto lg:text-center">
        <HourLabel label={hour.label} />
        {now && (
          <>
            <span
              className="ml-1 inline-block size-1.5 rounded-full bg-flag lg:hidden"
              aria-hidden="true"
            />
            <span className="sr-only"> Bây giờ</span>
          </>
        )}
      </span>
      {closed ? (
        <span className="flex-1 text-xs text-muted-foreground lg:order-2 lg:flex-none lg:text-center">
          Đóng cửa
        </span>
      ) : (
        <span
          className="h-4 flex-1 overflow-hidden rounded-sm bg-muted lg:order-2 lg:flex lg:h-40 lg:w-6 lg:flex-none lg:items-end lg:self-center lg:overflow-visible lg:bg-transparent"
          aria-hidden="true"
        >
          <span
            data-testid="occupancy-bar"
            style={style}
            className={cn(
              "bar-grow-x lg:bar-grow-y block h-full w-(--rate) rounded-sm lg:h-(--rate) lg:w-full",
              // Chỉ cột cao điểm đậm; khung vắng nhạt hơn khung thường (đợt 2: bỏ cam để mắt dồn vào cao điểm)
              peak ? "bg-chart-1" : low ? "bg-chart-1/35" : "bg-chart-1/60",
            )}
          />
        </span>
      )}
      <span
        className={cn(
          "relative w-24 shrink-0 text-right text-xs tabular-nums lg:order-1 lg:w-auto lg:text-center lg:text-[11px] lg:tracking-tight",
          peak ? "font-semibold text-foreground" : "font-medium text-muted-foreground",
          closed && "lg:hidden",
        )}
      >
        {peak && (
          <>
            <span className="text-foreground lg:hidden">Cao điểm </span>
            <span className="sr-only hidden lg:inline">Cao điểm </span>
            <span
              aria-hidden="true"
              className="absolute bottom-full left-1/2 hidden -translate-x-1/2 pb-0.5 text-[11px] font-semibold whitespace-nowrap text-foreground lg:block"
            >
              Cao điểm
            </span>
          </>
        )}
        <span aria-hidden={closed || undefined}>{rateText(hour)}</span>
        {low && (
          <>
            {/* Dấu vắng: vòng rỗng (hình, không chỉ màu) + chữ cho trình đọc màn hình */}
            <span
              aria-hidden="true"
              data-testid="low-mark"
              className="ml-1 inline-block size-1.5 rounded-full border border-muted-foreground align-middle lg:hidden"
            />
            <span className="sr-only"> Vắng</span>
          </>
        )}
      </span>
      <span
        id={tooltipId}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute bottom-full z-20 mb-1 hidden rounded-md border bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background tabular-nums shadow-md",
          "lg:group-hover:block lg:group-focus-visible:block",
          align,
        )}
      >
        {hourTooltipText(hour)}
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
  // Cùng khung với biểu đồ thật (đệm, chiều cao cột, dòng chú thích, hàng chú giải + nút) để khi
  // dữ liệu về, các khối bên dưới không bị đẩy xuống (CLS)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="lg:pt-6 lg:pb-5 lg:pl-9">
          <ul
            className="flex flex-col gap-2 lg:h-50 lg:flex-row lg:items-end"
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
        </div>
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-11 w-36" />
      </div>
    </div>
  );
}
