import { CalendarRange } from "lucide-react";
import { formatDateKey } from "@/lib/seasonal-theme";
import { vnDateKey } from "@/lib/tet-calendar";
import { accentGradient } from "../appearance";
import { MONTHS, buildLanes, overlapText, segmentBox, todayPercent, type Lane } from "../calendar";
import type { AdminSeasonalTheme } from "../schema";

// Dải "Lịch mùa" 12 tháng (thiết kế lại /admin/settings 2026-12): mỗi chủ đề một làn, thanh màu theo đúng
// khoảng ngày đang áp dụng. Phần vẽ ẩn với trình đọc màn hình (aria-hidden); chữ ghi khoảng ngày và chỗ
// trùng nằm ngay trên mỗi làn nên người dùng đọc màn hình vẫn có đủ thông tin. Vừa 375px, không cuộn ngang.

const HATCH =
  "repeating-linear-gradient(135deg, rgba(255,255,255,0.9) 0 3px, rgba(255,255,255,0) 3px 7px)";

function LaneTrack({ lane, today }: { lane: Lane; today: number }) {
  const solid = lane.mode !== "OFF";
  return (
    <div
      aria-hidden="true"
      className="relative h-9 overflow-hidden rounded-md border bg-card"
      data-lane={lane.id}
    >
      {MONTHS.map((month, index) => (
        <span
          key={month.label}
          className={`absolute inset-y-0 ${index % 2 === 0 ? "bg-muted/60" : ""}`}
          style={{ left: `${month.left}%`, width: `${month.width}%` }}
        />
      ))}
      {lane.segments.map((segment) => {
        const { left, width } = segmentBox(segment);
        const full = lane.mode === "ON";
        return (
          <span
            key={`${segment.from}-${segment.to}`}
            className={`absolute inset-y-1.5 rounded-sm ${solid ? "" : "border-2 border-dashed"}`}
            style={{
              left: `${left}%`,
              width: `${width}%`,
              backgroundImage: solid ? accentGradient(lane.id) : undefined,
              borderColor: solid ? undefined : "var(--muted-foreground)",
              opacity: full ? 0.3 : 1,
            }}
          />
        );
      })}
      {solid &&
        lane.overlaps.flatMap((overlap) =>
          overlap.segments.map((segment) => {
            const { left, width } = segmentBox(segment);
            return (
              <span
                key={`${overlap.withName}-${segment.from}`}
                title={overlapText(overlap)}
                className="absolute inset-y-1.5 min-w-1 rounded-sm ring-1 ring-foreground/50"
                style={{ left: `${left}%`, width: `${width}%`, backgroundImage: HATCH }}
              />
            );
          }),
        )}
      <span
        className="absolute inset-y-0 w-0.5 bg-foreground"
        style={{ left: `${today}%` }}
        data-today
      />
    </div>
  );
}

export function SeasonCalendar({
  themes,
  now,
}: {
  themes: readonly AdminSeasonalTheme[];
  now: Date;
}) {
  const lanes = buildLanes(themes, now);
  const today = todayPercent(now);
  return (
    <figure
      aria-labelledby="season-calendar-title"
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 lg:p-6"
    >
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id="season-calendar-title" className="flex items-center gap-2 font-heading text-lg">
          <CalendarRange className="size-5 text-primary" aria-hidden="true" />
          Lịch mùa trong năm
        </h3>
        <span className="text-sm text-foreground/75">Hôm nay {formatDateKey(vnDateKey(now))}</span>
      </figcaption>

      <div className="flex flex-col gap-3">
        <div aria-hidden="true" className="relative h-4 text-xs text-foreground/75">
          {MONTHS.map((month) => (
            <span
              key={month.label}
              className="absolute top-0 text-center"
              style={{ left: `${month.left}%`, width: `${month.width}%` }}
            >
              {month.label}
            </span>
          ))}
        </div>
        <ul className="flex flex-col gap-3">
          {lanes.map((lane) => (
            <li key={lane.id} className="flex flex-col gap-1">
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="flex items-center gap-2 font-medium">
                  <span
                    aria-hidden="true"
                    className="size-3 rounded-full"
                    style={{ backgroundImage: accentGradient(lane.id) }}
                  />
                  {lane.name}
                </span>
                <span className="text-foreground/75">{lane.rangeText}</span>
                {lane.overlaps.map((overlap) => (
                  <span key={overlap.withName} className="text-foreground/75">
                    · {overlapText(overlap)}
                  </span>
                ))}
              </p>
              <LaneTrack lane={lane} today={today} />
            </li>
          ))}
        </ul>
      </div>
      <p aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground/75">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-0.5 bg-foreground" /> Hôm nay
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-foreground/60" style={{ backgroundImage: HATCH }} />{" "}
          Trùng ngày
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm border-2 border-dashed border-muted-foreground" /> Đã
          tắt
        </span>
      </p>
    </figure>
  );
}
