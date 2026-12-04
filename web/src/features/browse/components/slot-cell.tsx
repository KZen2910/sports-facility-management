"use client";

import Link from "next/link";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Ban, Check, History, Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { bookingHref, CELL_LABEL, cellSrSuffix } from "../grid";
import type { Cell, CellStatus } from "../types";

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
    <ul aria-label="Chú giải" className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {ORDER.map((status) => {
        const { icon: Icon, className, iconClassName } = STATUS_STYLE[status];
        return (
          <li key={status} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none flex size-5 items-center justify-center rounded",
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
};

// Ô đang giữ focus mà đổi trạng thái thì phần tử bị thay (link ↔ span) và focus rơi về <body>. Giữ focus
// ở đúng ô và đọc MỘT lần (design realtime-slots 4.4, AC-01.7): ô mới là span role="group" tabIndex=-1
// (hoặc link) có aria-label "18:00, vừa được đặt"; hết focus thì về dạng thường.
type Announce = "booked" | "freed" | "closed" | "past";
const ANNOUNCE_TEXT: Record<Announce, string> = {
  booked: "vừa được đặt",
  freed: "vừa trống",
  closed: "không còn nhận đặt",
  past: "đã qua",
};
const ANNOUNCE_OF: Record<CellStatus, Announce> = {
  AVAILABLE: "freed",
  BOOKED: "booked",
  UNAVAILABLE: "closed",
  PAST: "past",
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
  const classes = cn(className, STATUS_STYLE[cell.status].className);

  const element = useRef<HTMLElement | null>(null);
  const setElement = useCallback((node: HTMLElement | null) => {
    element.current = node;
  }, []);
  const [focused, setFocused] = useState(false);
  const [announce, setAnnounce] = useState<Announce | null>(null);
  const [prevStatus, setPrevStatus] = useState(cell.status);
  // Đổi trạng thái khi đang giữ focus → báo; điều chỉnh state trong render (mẫu của React)
  if (prevStatus !== cell.status) {
    setPrevStatus(cell.status);
    setAnnounce(focused ? ANNOUNCE_OF[cell.status] : null);
  }
  useLayoutEffect(() => {
    if (announce !== null) element.current?.focus({ preventScroll: true });
  }, [announce]);

  const onBlur = (event: React.FocusEvent<HTMLElement>) => {
    // Chrome bắn blur NGAY KHI phần tử đang focus bị gỡ khỏi DOM: lúc đó vi nhiệm vụ chạy thì phần tử đã
    // rời DOM, ta giữ cờ để lớp layout effect chuyển focus sang phần tử mới. Blur thật thì còn trong DOM.
    const target = event.currentTarget;
    queueMicrotask(() => {
      if (!target.isConnected) return;
      setFocused(false);
      setAnnounce(null);
    });
  };
  const label = announce !== null ? `${cell.start}, ${ANNOUNCE_TEXT[announce]}` : undefined;
  const shared = {
    ref: setElement,
    className: classes,
    "data-slot-changed": changed ? "true" : undefined,
    onFocus: () => setFocused(true),
    onBlur,
  };

  if (cell.status === "AVAILABLE") {
    return (
      <Link
        {...shared}
        href={bookingHref(courtId, date, cell.start)}
        prefetch={false}
        aria-label={label}
      >
        {content}
      </Link>
    );
  }
  return (
    <span {...shared} {...(label ? { role: "group", tabIndex: -1, "aria-label": label } : {})}>
      {content}
    </span>
  );
}

/** Ô của lưới mobile: giờ + biểu tượng + nhãn, cao 52px (≥ 44px). */
export function SlotCell(props: CellProps) {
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
}

/** Ô của bảng desktop: không ghi giờ (giờ ở hàng tiêu đề), 76 × 44px. */
export function TableCell(props: CellProps) {
  return (
    <CellShell
      {...props}
      showsTime={false}
      className="flex h-11 w-[76px] items-center justify-center rounded-md px-1"
    >
      <StatusLabel status={props.cell.status} />
    </CellShell>
  );
}
