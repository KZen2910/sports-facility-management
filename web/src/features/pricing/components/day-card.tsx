"use client";

import { useId } from "react";
import { CopyPlus, Pencil, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPricePerHour } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { gapWarning } from "../coverage";
import { dayLabel, type DayOfWeek } from "../days";
import { PRICE_SOURCE_EMPTY_MESSAGES } from "../errors";
import type { DayPricing } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

type DayCardProps = {
  day: DayPricing & { dayOfWeek: DayOfWeek };
  onEdit: () => void;
  onCopy: () => void;
  className?: string;
};

/**
 * Thẻ một ngày (design 4, AC-01.1..AC-01.3): các khung `17:00 – 21:00 · 300.000 ₫/giờ` theo giờ bắt
 * đầu, nhãn "Ngoài giờ mở cửa", cảnh báo "Chưa có giá: …"; nút "Sửa" và "Áp dụng cho ngày khác".
 */
export function DayCard({ day, onEdit, onCopy, className }: DayCardProps) {
  const hintId = useId();
  const label = dayLabel(day.dayOfWeek);
  const empty = day.rules.length === 0;
  const warning = gapWarning(day.gaps.map((g) => `${g.startTime} – ${g.endTime}`));

  return (
    <article className={cn("flex flex-col gap-3 rounded-lg border bg-card p-4", className)}>
      <h3 className="font-semibold">{label}</h3>

      {empty ? (
        <p className="text-sm text-muted-foreground">Chưa có khung giá</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {day.rules.map((rule) => (
            <li
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"
            >
              <span className="font-medium tabular-nums">
                {rule.startTime} – {rule.endTime}
                <span className="sr-only"> ·</span>
              </span>
              <span className="tabular-nums">{formatPricePerHour(rule.pricePerHour)}</span>
              {rule.outsideOpeningHours && (
                <Badge
                  variant="outline"
                  className="border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-200"
                >
                  Ngoài giờ mở cửa
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}

      {warning && (
        <p className="flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{warning}</span>
        </p>
      )}

      <div className="mt-auto flex flex-col gap-2 pt-1">
        <Button
          variant="outline"
          {...tourAttr("pricing-day-edit")}
          className={cn(TOUCH_TARGET, "w-full")}
          onClick={onEdit}
        >
          <Pencil aria-hidden="true" />
          Sửa<span className="sr-only"> {label}</span>
        </Button>
        <Button
          variant="ghost"
          {...tourAttr("pricing-day-copy")}
          className={cn(TOUCH_TARGET, "w-full")}
          onClick={onCopy}
          disabled={empty}
          aria-describedby={empty ? hintId : undefined}
        >
          <CopyPlus aria-hidden="true" />
          Áp dụng cho ngày khác
        </Button>
        {empty && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {PRICE_SOURCE_EMPTY_MESSAGES.day}
          </p>
        )}
      </div>
    </article>
  );
}
