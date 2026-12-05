"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DAY_ORDER, dayLabel, dayShortLabel, type DayOfWeek } from "../days";
import type { DayPricing } from "../types";
import { DayCard } from "./day-card";
import { tourAttr } from "@/features/guided-tours/tour-attr";

type WeekViewProps = {
  days: DayPricing[];
  /** Ngày đang xem ở màn hẹp (trên URL `day=`). */
  day: DayOfWeek;
  onDayChange: (day: DayOfWeek) => void;
  onEdit: (day: DayOfWeek) => void;
  onCopy: (day: DayOfWeek) => void;
};

const EMPTY_DAY = { rules: [], gaps: [] };

/**
 * 7 ngày Thứ 2 → Chủ nhật (design 4): màn < 1024px (ưu tiên 375px) dùng tab theo ngày, thanh tab
 * cuộn ngang bên trong, trang không cuộn ngang; màn ≥ 1024px là lưới 7 thẻ (4 + 3 cột).
 */
export function WeekView({ days, day, onDayChange, onEdit, onCopy }: WeekViewProps) {
  const ordered = DAY_ORDER.map((dayOfWeek) => ({
    ...EMPTY_DAY,
    ...days.find((d) => d.dayOfWeek === dayOfWeek),
    dayOfWeek,
  }));

  return (
    <>
      <Tabs
        value={String(day)}
        onValueChange={(value) => {
          const next = DAY_ORDER.find((d) => String(d) === value);
          if (next !== undefined) onDayChange(next);
        }}
        className="gap-3 lg:hidden"
      >
        <div {...tourAttr("pricing-days")} className="-mx-4 overflow-x-auto px-4">
          <TabsList
            aria-label="Ngày trong tuần"
            className="w-full min-w-max group-data-horizontal/tabs:h-auto"
          >
            {ordered.map((d) => (
              <TabsTrigger
                key={d.dayOfWeek}
                value={String(d.dayOfWeek)}
                className="h-11 min-w-11 flex-1 gap-1"
              >
                {/* Tên đọc bắt đầu bằng chữ hiển thị ("T2 (Thứ 2)") để người dùng điều khiển bằng
                    giọng nói gọi được "T2" (axe label-content-name-mismatch); không dùng aria-label */}
                {dayShortLabel(d.dayOfWeek)}
                <span className="sr-only"> ({dayLabel(d.dayOfWeek)})</span>
                {d.gaps.length > 0 && (
                  <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {ordered.map((d) => (
          <TabsContent key={d.dayOfWeek} value={String(d.dayOfWeek)}>
            <DayCard
              day={d}
              onEdit={() => onEdit(d.dayOfWeek)}
              onCopy={() => onCopy(d.dayOfWeek)}
            />
          </TabsContent>
        ))}
      </Tabs>

      <div {...tourAttr("pricing-days")} className="hidden gap-4 lg:grid lg:grid-cols-4">
        {ordered.map((d) => (
          <DayCard
            key={d.dayOfWeek}
            day={d}
            onEdit={() => onEdit(d.dayOfWeek)}
            onCopy={() => onCopy(d.dayOfWeek)}
          />
        ))}
      </div>
    </>
  );
}
