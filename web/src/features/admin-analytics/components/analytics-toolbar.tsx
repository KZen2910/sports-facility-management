"use client";

import { useId, useState } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { SportItem, VenueListItem } from "@/features/venues/types";
import { formatVnDateInput, maskVnDateInput, parseVnDateInput } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { SPORT_LIST_ERROR, VENUE_LIST_ERROR } from "../errors";
import {
  PERIOD_LABELS,
  QUICK_PERIOD_KEYS,
  autoGroup,
  daysBetween,
  matchPeriodKey,
  quickPeriod,
  type PeriodKey,
} from "../periods";
import { isGroupAllowed } from "../search-params";
import { ANALYTICS_MESSAGES, validateAnalyticsRange } from "../validation";
import { ANALYTICS_GROUPS, type AnalyticsGroup, type AnalyticsParams } from "../types";
import { AnalyticsExportButton } from "./analytics-export";

// Thanh công cụ của /admin/analytics (design 4.2, AC-01.2, AC-01.5, AC-03.1): Kỳ, (Từ ngày – Đến ngày),
// Xem theo, Cụm sân, Môn, công tắc So với kỳ trước, "Cập nhật lúc", Làm mới, Xuất Excel. Dưới 1024px
// Cụm / Môn / So sánh nằm trong Sheet "Bộ lọc" (Kỳ và Xem theo luôn hiện). Kỳ không hợp lệ KHÔNG gửi
// request: lỗi hiện ngay dưới ô.

const SELECT_CLASS = cn(
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm lg:h-9",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
);

export const GROUP_LABELS: Record<AnalyticsGroup, string> = {
  day: "Ngày",
  week: "Tuần",
  month: "Tháng",
};
export const DAY_LOCKED_HINT = ANALYTICS_MESSAGES.dayTooLong;
export const ALL_VENUES = "Tất cả cụm sân";
export const ALL_SPORTS = "Tất cả môn";

type Props = {
  params: AnalyticsParams;
  today: string;
  venues: readonly VenueListItem[] | undefined;
  venuesLoading: boolean;
  venuesError: boolean;
  sports: readonly SportItem[] | undefined;
  sportsLoading: boolean;
  sportsError: boolean;
  updatedText: string | null;
  refreshing: boolean;
  onChange: (patch: Partial<AnalyticsParams>) => void;
  onRefresh: () => void;
};

export function AnalyticsToolbar(props: Props) {
  const { params, today, onChange, updatedText, refreshing, onRefresh } = props;
  const periodId = useId();
  const hintId = useId();
  const days = daysBetween(params.from, params.to);
  const periodKey = matchPeriodKey(params.from, params.to, today);
  const [forceCustom, setForceCustom] = useState(false);
  const showCustom = forceCustom || periodKey === "custom";
  const selectValue: PeriodKey = showCustom ? "custom" : periodKey;
  const dayLocked = !isGroupAllowed("day", days);

  const selectPeriod = (key: PeriodKey) => {
    if (key === "custom") {
      setForceCustom(true);
      return;
    }
    setForceCustom(false);
    const range = quickPeriod(key, today);
    onChange({ ...range, group: autoGroup(daysBetween(range.from, range.to)) });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-[14rem_auto_minmax(0,1fr)] lg:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={periodId}>Kỳ</Label>
          <select
            id={periodId}
            className={SELECT_CLASS}
            value={selectValue}
            onChange={(e) => selectPeriod(e.target.value as PeriodKey)}
          >
            {[...QUICK_PERIOD_KEYS, "custom" as const].map((key) => (
              <option key={key} value={key}>
                {PERIOD_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        <GroupButtons
          group={params.group}
          dayLocked={dayLocked}
          hintId={hintId}
          onChange={(group) => onChange({ group })}
        />
        <div className="hidden min-w-0 lg:block">
          <FilterFields {...props} />
        </div>
      </div>
      {showCustom && (
        <CustomRange
          from={params.from}
          to={params.to}
          group={params.group}
          onApply={(from, to, group) => onChange({ from, to, group })}
        />
      )}
      {dayLocked && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {DAY_LOCKED_HINT}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Sheet>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className={cn(TOUCH_TARGET, "lg:hidden")}>
              <SlidersHorizontal aria-hidden="true" />
              Bộ lọc
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Bộ lọc</SheetTitle>
              <SheetDescription>Chọn cụm sân, môn và cách so sánh.</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">
              <FilterFields {...props} />
            </div>
          </SheetContent>
        </Sheet>
        <Button
          type="button"
          variant="outline"
          className="size-11 sm:w-auto sm:px-4 lg:h-9"
          aria-label="Làm mới số liệu"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RotateCcw aria-hidden="true" />
          <span className="hidden sm:inline">Làm mới</span>
        </Button>
        <AnalyticsExportButton params={params} />
        <div
          className="w-full text-sm text-muted-foreground sm:ml-auto sm:w-auto"
          aria-live="polite"
        >
          {updatedText ?? <Skeleton className="h-4 w-35" data-testid="updated-skeleton" />}
        </div>
      </div>
    </div>
  );
}

function GroupButtons({
  group,
  dayLocked,
  hintId,
  onChange,
}: {
  group: AnalyticsGroup;
  dayLocked: boolean;
  hintId: string;
  onChange: (group: AnalyticsGroup) => void;
}) {
  return (
    <div role="group" aria-label="Xem theo" className="flex flex-col gap-1.5">
      <span className="text-sm leading-none font-medium">Xem theo</span>
      <div className="inline-flex w-full overflow-hidden rounded-lg border lg:w-auto">
        {ANALYTICS_GROUPS.map((value) => {
          const disabled = value === "day" && dayLocked;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={group === value}
              disabled={disabled}
              aria-describedby={disabled ? hintId : undefined}
              onClick={() => onChange(value)}
              className={cn(
                "min-h-11 flex-1 px-4 text-sm font-medium focus-ring lg:min-h-9",
                "not-first:border-l disabled:cursor-not-allowed disabled:opacity-50",
                group === value
                  ? "bg-primary text-primary-foreground"
                  : "bg-background hover:bg-muted",
              )}
            >
              {GROUP_LABELS[value]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CustomRange({
  from,
  to,
  group,
  onApply,
}: {
  from: string;
  to: string;
  group: AnalyticsGroup;
  onApply: (from: string, to: string, group: AnalyticsGroup) => void;
}) {
  const fromId = useId();
  const toId = useId();
  const parsed = (text: string) => (text.length === 10 ? parseVnDateInput(text) : null);
  const [fromText, setFromText] = useState(formatVnDateInput(from));
  const [toText, setToText] = useState(formatVnDateInput(to));
  // Không dùng `key` để gắn lại cả khối khi URL đổi (mất focus về <body> ngay khi gõ xong ngày): chỉ chép
  // lại chữ khi from / to đổi từ BÊN NGOÀI (chọn kỳ khác, Back / Forward). Điều chỉnh state ngay lúc render
  // theo mẫu của React, không qua effect.
  const [synced, setSynced] = useState({ from, to });
  if (synced.from !== from || synced.to !== to) {
    setSynced({ from, to });
    if (synced.from !== from && parsed(fromText) !== from) setFromText(formatVnDateInput(from));
    if (synced.to !== to && parsed(toText) !== to) setToText(formatVnDateInput(to));
  }
  const iso = { from: parsed(fromText) ?? "", to: parsed(toText) ?? "" };
  const errors = {
    ...validateAnalyticsRange(iso.from, iso.to),
    ...(fromText.length === 10 && iso.from === "" ? { from: ANALYTICS_MESSAGES.dateInvalid } : {}),
    ...(toText.length === 10 && iso.to === "" ? { to: ANALYTICS_MESSAGES.dateInvalid } : {}),
  };

  const update = (nextFrom: string, nextTo: string) => {
    const a = nextFrom.length === 10 ? parseVnDateInput(nextFrom) : null;
    const b = nextTo.length === 10 ? parseVnDateInput(nextTo) : null;
    if (!a || !b) return;
    if (Object.keys(validateAnalyticsRange(a, b)).length > 0) return;
    if (a === from && b === to) return;
    const days = daysBetween(a, b);
    onApply(a, b, isGroupAllowed(group, days) ? group : autoGroup(days));
  };

  return (
    <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:max-w-xl">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={fromId}>Từ ngày</Label>
        <Input
          id={fromId}
          inputMode="numeric"
          placeholder="dd/MM/yyyy"
          autoComplete="off"
          className={cn(TOUCH_TARGET)}
          value={fromText}
          aria-invalid={errors.from ? true : undefined}
          aria-describedby={errors.from ? `${fromId}-error` : undefined}
          onChange={(e) => {
            const value = maskVnDateInput(e.target.value);
            setFromText(value);
            update(value, toText);
          }}
        />
        {errors.from && (
          <p id={`${fromId}-error`} className="text-sm text-red-700 dark:text-red-300">
            {errors.from}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={toId}>Đến ngày</Label>
        <Input
          id={toId}
          inputMode="numeric"
          placeholder="dd/MM/yyyy"
          autoComplete="off"
          className={cn(TOUCH_TARGET)}
          value={toText}
          aria-invalid={errors.to ? true : undefined}
          aria-describedby={errors.to ? `${toId}-error` : undefined}
          onChange={(e) => {
            const value = maskVnDateInput(e.target.value);
            setToText(value);
            update(fromText, value);
          }}
        />
        {errors.to && (
          <p id={`${toId}-error`} className="text-sm text-red-700 dark:text-red-300">
            {errors.to}
          </p>
        )}
      </div>
    </div>
  );
}

/** Mục của ô cụm: "Tất cả cụm sân", cụm đang hoạt động A→Z, rồi cụm ngừng (kèm nhãn); cụm trên URL ngoài 50 cụm đầu → "Cụm #id". */
export function venueChoices(
  venues: readonly Pick<VenueListItem, "id" | "name" | "isActive">[],
  venueId: number | null,
): { value: string; label: string }[] {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "vi");
  const active = venues.filter((v) => v.isActive).sort(byName);
  const inactive = venues.filter((v) => !v.isActive).sort(byName);
  const options = [
    { value: "", label: ALL_VENUES },
    ...active.map((v) => ({ value: String(v.id), label: v.name })),
    ...inactive.map((v) => ({ value: String(v.id), label: `${v.name} (Ngừng hoạt động)` })),
  ];
  if (venueId !== null && !venues.some((v) => v.id === venueId)) {
    options.push({ value: String(venueId), label: `Cụm #${venueId}` });
  }
  return options;
}

export function sportChoices(
  sports: readonly Pick<SportItem, "id" | "name" | "isActive">[],
  sportId: number | null,
): { value: string; label: string }[] {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "vi");
  const active = sports.filter((s) => s.isActive).sort(byName);
  const inactive = sports.filter((s) => !s.isActive).sort(byName);
  const options = [
    { value: "", label: ALL_SPORTS },
    ...active.map((s) => ({ value: String(s.id), label: s.name })),
    ...inactive.map((s) => ({ value: String(s.id), label: `${s.name} (Ngừng hoạt động)` })),
  ];
  if (sportId !== null && !sports.some((s) => s.id === sportId)) {
    options.push({ value: String(sportId), label: `Môn #${sportId}` });
  }
  return options;
}

function FilterFields({
  params,
  venues,
  venuesLoading,
  venuesError,
  sports,
  sportsLoading,
  sportsError,
  onChange,
}: Props) {
  const venueId = useId();
  const sportId = useId();
  const compareId = useId();
  const venueErr = useId();
  const sportErr = useId();
  const venueOptions = venueChoices(venues ?? [], params.venueId);
  const sportOptions = sportChoices(sports ?? [], params.sportId);
  return (
    <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={venueId}>Cụm sân</Label>
        {venuesLoading ? (
          <Skeleton className="h-11 w-full lg:h-9" />
        ) : (
          <select
            id={venueId}
            className={SELECT_CLASS}
            value={params.venueId === null ? "" : String(params.venueId)}
            aria-describedby={venuesError ? venueErr : undefined}
            onChange={(e) =>
              onChange({ venueId: e.target.value === "" ? null : Number(e.target.value) })
            }
          >
            {venueOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {venuesError && (
          <p id={venueErr} className="text-xs text-red-700 dark:text-red-300">
            {VENUE_LIST_ERROR}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={sportId}>Môn</Label>
        {sportsLoading ? (
          <Skeleton className="h-11 w-full lg:h-9" />
        ) : (
          <select
            id={sportId}
            className={SELECT_CLASS}
            value={params.sportId === null ? "" : String(params.sportId)}
            aria-describedby={sportsError ? sportErr : undefined}
            onChange={(e) =>
              onChange({ sportId: e.target.value === "" ? null : Number(e.target.value) })
            }
          >
            {sportOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {sportsError && (
          <p id={sportErr} className="text-xs text-red-700 dark:text-red-300">
            {SPORT_LIST_ERROR}
          </p>
        )}
      </div>
      <div className="flex min-h-11 items-center gap-2 lg:min-h-9">
        <Switch
          id={compareId}
          checked={params.compare}
          onCheckedChange={(checked) => onChange({ compare: checked })}
        />
        <Label htmlFor={compareId}>So với kỳ trước</Label>
      </div>
    </div>
  );
}
