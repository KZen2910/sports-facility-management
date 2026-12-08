"use client";

import { useId, useState } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePricing } from "@/features/pricing/api";
import { DAY_ORDER } from "@/features/pricing/days";
import { formatPricePerHour } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  BADGE_LABEL,
  courtMeta,
  dayName,
  newDaySummary,
  rangeText,
  replaceDaySummary,
} from "../copy";
import type { CourtStatus, PlanWarning, PreviewCourt, PreviewDay } from "../types";

// Thẻ một sân của bản xem trước (AC-02.1, AC-02.2). Sân Mới / Thay bảng giá mở được "Xem 7 ngày"; mỗi
// ngày mở ra khung giá. Thay bảng giá có 2 cột Trước (đang dùng) / Sau (theo file): "Trước" lấy từ
// API bảng giá hiện có (xem trước chỉ trả khung SAU), nên chỉ tải khi mở thẻ.

const BADGE_CLASS: Record<CourtStatus, string> = {
  NEW: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  REPLACE: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  UNCHANGED: "bg-muted text-muted-foreground",
};

export function ImportBadge({ status }: { status: CourtStatus }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", BADGE_CLASS[status])}>
      {BADGE_LABEL[status]}
    </span>
  );
}

export function WarningLine({ message }: { message: string }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
      {message}
    </p>
  );
}

type Row = { key: string; start: string; end: string; price?: string; gap: boolean };

function RuleRow({ row }: { row: Row }) {
  return (
    <li
      className={cn(
        "flex min-h-9 items-center justify-between gap-2 rounded-md px-3 text-sm",
        row.gap ? "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200" : "bg-muted",
      )}
    >
      <span className="font-medium tabular-nums">{rangeText(row.start, row.end)}</span>
      <span className={cn("tabular-nums", row.gap ? "" : "font-medium")}>
        {row.gap ? "Chưa có giá" : formatPricePerHour(row.price ?? "")}
      </span>
    </li>
  );
}

const byStart = (a: Row, b: Row) => a.start.localeCompare(b.start);

const afterRows = (day: PreviewDay): Row[] =>
  [
    ...day.rules.map((r) => ({
      key: `r-${r.startTime}`,
      start: r.startTime,
      end: r.endTime,
      price: r.pricePerHour,
      gap: false,
    })),
    ...day.gaps.map((g) => ({
      key: `g-${g.startTime}`,
      start: g.startTime,
      end: g.endTime,
      gap: true,
    })),
  ].sort(byStart);

function Column({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">{title}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((row) => (
            <RuleRow key={row.key} row={row} />
          ))}
        </ul>
      )}
    </div>
  );
}

type BeforeDay = {
  rules: { id: number; startTime: string; endTime: string; pricePerHour: string }[];
};

function DayRow({
  day,
  status,
  before,
  beforeStatus,
  onRetryBefore,
}: {
  day: PreviewDay;
  status: CourtStatus;
  before: BeforeDay | null;
  beforeStatus: "loading" | "error" | "ready" | "missing";
  onRetryBefore: () => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const summary =
    status === "REPLACE"
      ? replaceDaySummary(before ? before.rules.length : null, day.rules.length)
      : newDaySummary(day);
  const beforeRows: Row[] = (before?.rules ?? []).map((r) => ({
    key: `b-${r.id}`,
    start: r.startTime,
    end: r.endTime,
    price: r.pricePerHour,
    gap: false,
  }));

  return (
    <li className="border-t">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="focus-ring flex min-h-11 w-full items-center gap-3 text-left text-sm"
      >
        <span className="w-18 shrink-0 font-medium">{dayName(day.dayOfWeek)}</span>
        <span className="flex-1 text-muted-foreground">{summary}</span>
        <ChevronDown
          className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id={panelId} className="grid gap-3 pb-3 lg:grid-cols-2">
          {status === "REPLACE" &&
            (beforeStatus === "loading" ? (
              <Skeleton className="h-16 w-full" />
            ) : beforeStatus === "ready" ? (
              <Column title="Trước (đang dùng)" rows={beforeRows} empty="Chưa có khung giá" />
            ) : (
              <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
                <span>
                  {beforeStatus === "error"
                    ? "Không tải được bảng giá đang dùng"
                    : "Không có dữ liệu đang dùng của sân này"}
                </span>
                {beforeStatus === "error" && (
                  <Button type="button" variant="outline" className="h-11" onClick={onRetryBefore}>
                    Thử lại
                  </Button>
                )}
              </div>
            ))}
          <Column
            title={status === "REPLACE" ? "Sau (theo file)" : "Theo file"}
            rows={afterRows(day)}
            empty="Chưa có khung giá"
          />
        </div>
      )}
    </li>
  );
}

type Props = {
  court: PreviewCourt;
  warnings: readonly PlanWarning[];
  /** Id sân hiện có cùng tên (để lấy bảng giá "Trước"); undefined khi không tìm thấy / sân mới. */
  currentCourtId?: number;
};

export function PreviewCourtCard({ court, warnings, currentCourtId }: Props) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const canExpand = court.status !== "UNCHANGED";
  const wantsBefore = expanded && court.status === "REPLACE";
  const pricing = usePricing(wantsBefore ? currentCourtId : undefined);
  const beforeStatus = !wantsBefore
    ? "missing"
    : currentCourtId === undefined
      ? "missing"
      : pricing.isError
        ? "error"
        : pricing.isSuccess
          ? "ready"
          : "loading";
  const days = [...court.days].sort(
    (a, b) =>
      DAY_ORDER.findIndex((d) => d === a.dayOfWeek) - DAY_ORDER.findIndex((d) => d === b.dayOfWeek),
  );

  return (
    <article className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold break-words">{court.name}</h3>
        <ImportBadge status={court.status} />
      </div>
      <p className="text-sm text-muted-foreground">{courtMeta(court)}</p>
      {warnings.map((w, i) => (
        <WarningLine key={`${w.code}-${w.dayOfWeek}-${i}`} message={w.message} />
      ))}
      {canExpand && (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full justify-between lg:w-fit"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "Thu gọn" : "Xem 7 ngày"}
            <ChevronDown className={cn(expanded && "rotate-180")} aria-hidden="true" />
          </Button>
          {expanded && (
            <ul id={panelId} className="flex flex-col">
              {days.map((day) => (
                <DayRow
                  key={day.dayOfWeek}
                  day={day}
                  status={court.status}
                  before={pricing.data?.days.find((d) => d.dayOfWeek === day.dayOfWeek) ?? null}
                  beforeStatus={beforeStatus}
                  onRetryBefore={() => void pricing.refetch()}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}
