"use client";

import Link from "next/link";
import { memo } from "react";
import { Ban, Check, History, Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { bookingHref, CELL_LABEL, cellSrSuffix } from "../grid";
import type { Cell, CellStatus } from "../types";
import { cellKey } from "../use-changed-cells";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Ô giờ 4 trạng thái (design venue-browse 4.4, ui-design.md "Bốn trạng thái ô giờ"): màu + chữ +
// biểu tượng, không chỉ dựa vào màu. Chỉ ô Trống là link (nhận focus); ô khác là span thường (không
// nhận focus, không cần aria-disabled vì span không phải phần tử điều khiển).

type StatusStyle = { label: string; icon: LucideIcon; className: string; iconClassName?: string };

export const STATUS_STYLE: Record<CellStatus, StatusStyle> = {
  AVAILABLE: {
    label: CELL_LABEL.AVAILABLE,
    icon: Check,
    className:
      "border-[1.5px] border-primary bg-accent text-turf-strong hover:bg-primary/15 focus-ring",
    iconClassName: "text-primary",
  },
  BOOKED: {
    label: CELL_LABEL.BOOKED,
    icon: Lock,
    className:
      "border border-neutral-700 bg-neutral-700 text-white dark:border-neutral-500 dark:bg-neutral-600",
  },
  UNAVAILABLE: {
    label: CELL_LABEL.UNAVAILABLE,
    icon: Ban,
    className:
      "border border-border bg-muted bg-[repeating-linear-gradient(135deg,var(--color-neutral-300)_0_1.5px,transparent_1.5px_7px)] text-muted-foreground dark:bg-[repeating-linear-gradient(135deg,var(--color-neutral-700)_0_1.5px,transparent_1.5px_7px)]",
  },
  PAST: {
    label: CELL_LABEL.PAST,
    icon: History,
    className: "border border-border bg-card text-muted-foreground",
  },
};

/** Chú giải cạnh lưới; "Nghỉ" ghi rõ "không nhận đặt" (Q-QA-01). */
const LEGEND_LABEL: Record<CellStatus, string> = {
  AVAILABLE: "Trống",
  BOOKED: "Đã đặt",
  UNAVAILABLE: "Nghỉ – không nhận đặt",
  PAST: "Đã qua",
};

const ORDER: CellStatus[] = ["AVAILABLE", "BOOKED", "UNAVAILABLE", "PAST"];

export function SlotLegend() {
  return (
    <ul
      aria-label="Chú giải"
      data-season-slot="gift-grid"
      className="flex flex-wrap gap-x-4 gap-y-2 text-xs"
    >
      {ORDER.map((status) => {
        const { icon: Icon, className, iconClassName } = STATUS_STYLE[status];
        return (
          <li key={status} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              data-slot-status={status.toLowerCase()}
              data-slot-legend=""
              className={cn(
                "pointer-events-none relative flex size-5 items-center justify-center rounded",
                className,
              )}
            >
              <Icon className={cn("size-3", iconClassName)} />
            </span>
            {LEGEND_LABEL[status]}
          </li>
        );
      })}
    </ul>
  );
}

type CellProps = {
  cell: Cell;
  courtId: number;
  courtName: string;
  date: string;
  /** Ô vừa đổi trạng thái sau làm mới ngầm: nhấn 2 giây (CSS, tắt khi giảm chuyển động). */
  changed?: boolean;
  /** Ô vừa bị thay phần tử khi đang giữ focus: nhãn đọc một lần (use-cell-focus.ts). */
  announce?: string;
};

function StatusLabel({ status }: { status: CellStatus }) {
  const { label, icon: Icon, iconClassName } = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "flex items-center gap-1 leading-4",
        status === "UNAVAILABLE" ? "text-[11px]" : "text-xs",
      )}
    >
      <Icon className={cn("size-3.5 shrink-0", iconClassName)} aria-hidden="true" />
      {label}
    </span>
  );
}

function CellShell({
  cell,
  courtId,
  courtName,
  date,
  className,
  showsTime,
  changed = false,
  announce,
  children,
}: CellProps & { className: string; showsTime: boolean; children: React.ReactNode }) {
  // Tên đọc = chữ hiển thị + phần sr-only (", Sân 1" …), không dùng aria-label: tên phải bắt đầu
  // bằng chữ đang thấy (WCAG 2.5.3 Label in Name, axe label-content-name-mismatch – AC-04.1).
  const content = (
    <>
      {children}
      <span className="sr-only">{cellSrSuffix(courtName, cell, showsTime)}</span>
    </>
  );
  const shared = {
    // relative + data-slot-status: chỗ bám cho dải ruy băng / nơ của ô giờ hộp quà (mùa Noel, chỉ CSS)
    className: cn("relative", className, STATUS_STYLE[cell.status].className),
    "data-slot-status": cell.status.toLowerCase(),
    "data-key": cellKey(courtId, cell.start),
    "data-slot-changed": changed ? "true" : undefined,
  };

  if (cell.status === "AVAILABLE") {
    return (
      <Link
        {...shared}
        {...tourAttr("venue-slot-available")}
        href={bookingHref(courtId, date, cell.start)}
        prefetch={false}
        aria-label={announce}
      >
        {content}
      </Link>
    );
  }
  return (
    <span
      {...shared}
      {...(announce ? { role: "group", tabIndex: -1, "aria-label": announce } : {})}
    >
      {content}
    </span>
  );
}

// Ô là component thuần: chỉ vẽ lại khi trạng thái, giờ, nhấn hoặc nhãn đọc đổi. Làm mới ngầm trả lưới mới
// nhưng TanStack giữ nguyên tham chiếu `cell` chưa đổi, nên phần lớn ô bỏ qua việc vẽ lại.
const sameCell = (a: CellProps, b: CellProps) =>
  a.cell.status === b.cell.status &&
  a.cell.start === b.cell.start &&
  a.changed === b.changed &&
  a.announce === b.announce &&
  a.date === b.date &&
  a.courtId === b.courtId &&
  a.courtName === b.courtName;

/** Ô của lưới mobile: giờ + biểu tượng + nhãn, cao 52px (≥ 44px). */
export const SlotCell = memo(function SlotCell(props: CellProps) {
  return (
    <CellShell
      {...props}
      showsTime
      className="flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5"
    >
      <span className="text-sm leading-5 font-semibold">{props.cell.start}</span>
      {/* Khoảng trắng giữa giờ và trạng thái trong tên đọc ("18:00 Trống") */}
      <span className="sr-only"> </span>
      <StatusLabel status={props.cell.status} />
    </CellShell>
  );
}, sameCell);

/** Ô của bảng desktop: không ghi giờ (giờ ở hàng tiêu đề), 76 × 44px. */
export const TableCell = memo(function TableCell(props: CellProps) {
  return (
    <CellShell
      {...props}
      showsTime={false}
      className="flex h-11 w-[76px] items-center justify-center rounded-md px-1"
    >
      <StatusLabel status={props.cell.status} />
    </CellShell>
  );
}, sameCell);
