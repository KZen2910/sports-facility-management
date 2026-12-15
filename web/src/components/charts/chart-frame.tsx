"use client";

import { useId, useState, type ReactNode } from "react";
import { Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { BlockEmpty, BlockError } from "./block-states";

// Khung chung của mọi biểu đồ (ADR-0033, AC-02.6, AC-02.8): <figure> + <figcaption> (tiêu đề h2, phụ
// đề), 4 trạng thái riêng (skeleton / lỗi + "Thử lại" / rỗng / có dữ liệu), chú giải bằng CHỮ, nút
// "Xem dạng bảng" (aria-expanded) mở <table> có <caption> và <th scope>. Một khối lỗi không ảnh hưởng
// khối khác vì mỗi khối tự giữ query của mình.

export type ChartTable = {
  caption: string;
  head: readonly string[];
  /** Ô đầu mỗi hàng là tiêu đề hàng (th scope="row"). */
  rows: readonly (readonly ReactNode[])[];
};

export type LegendSwatch = "bar" | "line" | "dash";
export type LegendItem = {
  label: string;
  /** Tên token màu: "chart-1".."chart-5" hoặc "foreground". */
  color: "chart-1" | "chart-2" | "chart-3" | "chart-4" | "chart-5" | "foreground";
  swatch?: LegendSwatch;
};

const SWATCH_BG: Record<LegendItem["color"], string> = {
  "chart-1": "bg-chart-1 border-chart-1",
  "chart-2": "bg-chart-2 border-chart-2",
  "chart-3": "bg-chart-3 border-chart-3",
  "chart-4": "bg-chart-4 border-chart-4",
  "chart-5": "bg-chart-5 border-chart-5",
  foreground: "bg-foreground border-foreground",
};

/** Chú giải: ô màu kèm CHỮ (màu không là cách duy nhất phân biệt). */
export function ChartLegend({ items }: { items: readonly LegendItem[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.swatch === "line" ? (
            <span
              aria-hidden="true"
              className={cn("h-0.5 w-4 rounded-full", SWATCH_BG[item.color])}
            />
          ) : item.swatch === "dash" ? (
            <span
              aria-hidden="true"
              className={cn(
                "h-0 w-4 border-t-2 border-dashed bg-transparent",
                SWATCH_BG[item.color],
              )}
            />
          ) : (
            <span aria-hidden="true" className={cn("size-2.5 rounded-sm", SWATCH_BG[item.color])} />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export type ChartFrameProps = {
  id: string;
  title: string;
  subtitle?: ReactNode;
  state: "loading" | "error" | "empty" | "ready";
  /** "Không tải được <tên khối>" */
  errorTitle: string;
  /** Thay câu "Kiểm tra kết nối mạng…" (vd. API đang bận). */
  errorDescription?: string;
  onRetry: () => void;
  emptyMessage: string;
  emptyAction?: ReactNode;
  skeleton?: ReactNode;
  legend?: readonly LegendItem[];
  table?: ChartTable;
  /** Đang tải dữ liệu mới nhưng còn giữ dữ liệu cũ: mờ + aria-busy (không nháy skeleton). */
  busy?: boolean;
  /** Chú thích dưới biểu đồ (định nghĩa, ghi chú). */
  note?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function ChartFrame({
  id,
  title,
  subtitle,
  state,
  errorTitle,
  errorDescription,
  onRetry,
  emptyMessage,
  emptyAction,
  skeleton,
  legend,
  table,
  busy,
  note,
  className,
  children,
}: ChartFrameProps) {
  const [tableOpen, setTableOpen] = useState(false);
  const tableId = useId();
  const titleId = `${id}-title`;
  const hasTable = state === "ready" && table !== undefined;

  return (
    <figure
      aria-labelledby={titleId}
      aria-busy={busy || state === "loading" || undefined}
      data-testid={id}
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-xl border bg-background p-4 lg:p-6",
        busy && "opacity-60 transition-opacity",
        className,
      )}
    >
      <figcaption className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={titleId} className="text-base leading-6 font-semibold">
            {title}
          </h2>
          {subtitle}
        </div>
        {hasTable && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 lg:min-h-8"
            aria-expanded={tableOpen}
            aria-controls={tableId}
            onClick={() => setTableOpen((open) => !open)}
          >
            <Table2 aria-hidden="true" />
            {tableOpen ? "Ẩn dạng bảng" : "Xem dạng bảng"}
          </Button>
        )}
      </figcaption>

      {state === "loading" && (
        <div data-testid={`${id}-skeleton`}>{skeleton ?? <Skeleton className="h-48 w-full" />}</div>
      )}
      {state === "error" && (
        <BlockError title={errorTitle} description={errorDescription} onRetry={onRetry} />
      )}
      {state === "empty" && <BlockEmpty message={emptyMessage} action={emptyAction} />}
      {state === "ready" && (
        <>
          {children}
          {legend && legend.length > 0 && <ChartLegend items={legend} />}
          {note && <div className="text-xs text-muted-foreground">{note}</div>}
          {table && <DataTable id={tableId} table={table} open={tableOpen} />}
        </>
      )}
    </figure>
  );
}

/** Bảng thay thế: luôn có trong DOM khi đã mở; ẩn bằng `hidden` khi đóng. */
function DataTable({ id, table, open }: { id: string; table: ChartTable; open: boolean }) {
  return (
    <div id={id} hidden={!open} className="overflow-x-auto rounded-lg border">
      {open && (
        <table className="w-full min-w-max text-sm">
          <caption className="px-3 py-2 text-left text-xs text-muted-foreground">
            {table.caption}
          </caption>
          <thead className="bg-muted/50">
            <tr>
              {table.head.map((cell) => (
                <th key={cell} scope="col" className="px-3 py-2 text-left font-medium">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i} className="border-t">
                {row.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row" className="px-3 py-2 text-left font-medium">
                      {cell}
                    </th>
                  ) : (
                    <td key={j} className="px-3 py-2 tabular-nums">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
