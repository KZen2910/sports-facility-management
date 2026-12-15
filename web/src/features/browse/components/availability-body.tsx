"use client";

import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { cn } from "@/lib/utils";
import { hasNoAvailable } from "../grid";
import type { RealtimeMode } from "../slots-stream";
import type { Availability } from "../types";
import { CourtGrid, CourtPicker } from "./court-grid";
import { DESKTOP_QUERY, useMediaQuery } from "../use-media-query";
import { CourtTable } from "./court-table";
import { GridFreshness } from "./grid-freshness";
import { SlotLegend } from "./slot-cell";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Phần dưới dải ngày của "Lịch sân" khi đã có dữ liệu (design venue-browse 4.4): rỗng (cụm không
// còn sân nhận đặt) hoặc lưới mobile / bảng desktop. Đang tải và lỗi do AvailabilitySection xử lý.

type Props = {
  data: Availability;
  date: string;
  isToday: boolean;
  /** Đang hiện lưới của ngày cũ chờ ngày mới (placeholder): làm mờ, chưa tự cuộn. */
  showingOld: boolean;
  /** Câu lỗi khi làm mới thất bại nhưng vẫn còn lưới cũ để xem. */
  refreshError: string | null;
  sportName: (sportId: number) => string;
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Real-time đang ở chế độ nào (dòng dưới lưới). */
  mode?: RealtimeMode;
  /** Ô vừa đổi trạng thái sau làm mới ngầm. */
  changed?: ReadonlySet<string>;
};

export function AvailabilityBody({
  data,
  date,
  isToday,
  showingOld,
  refreshError,
  sportName,
  selectedId,
  onSelect,
  mode = "pending",
  changed,
}: Props) {
  // Chỉ dựng MỘT trong hai bố cục (trước đây dựng cả hai và ẩn bằng CSS: gấp đôi số ô). Phần này chỉ vẽ
  // sau khi có dữ liệu từ API nên không có trong HTML server; skeleton vẫn có đủ hai dạng nên đổi sang
  // thật không làm nhảy bố cục.
  const desktop = useMediaQuery(DESKTOP_QUERY);
  if (data.courts.length === 0) {
    return (
      <EmptyState
        illustration="calendar"
        title="Cụm sân tạm thời chưa có sân nhận đặt"
        description="Hãy quay lại sau hoặc xem các cụm sân khác."
        action={
          <Link href="/venues" className="text-sm font-medium underline underline-offset-4">
            Xem các cụm sân khác
          </Link>
        }
      />
    );
  }

  const current = data.courts.find((c) => c.id === selectedId) ?? data.courts[0];
  return (
    <div className={cn("flex flex-col gap-4 transition-opacity", showingOld && "opacity-50")}>
      {refreshError && (
        <p role="alert" className="text-sm text-destructive">
          {refreshError}
        </p>
      )}
      {/* Bài hướng dẫn chỉ vào cả khối lưới; data-tour-href là đường dẫn đặt sân của sân + ngày đang chọn
          (bài chỉ dùng khi khớp isSafeBookingHref) */}
      <div
        {...tourAttr("venue-slot-grid")}
        data-tour-href={`/booking/new?courtId=${current.id}&date=${date}`}
        className="flex flex-col gap-4"
      >
        {desktop ? (
          // Desktop: bảng sân × giờ
          <div className="flex flex-col gap-3">
            <SlotLegend />
            <CourtTable
              courts={data.courts}
              sportName={sportName}
              date={date}
              isToday={isToday}
              ready={!showingOld}
              selectedId={current.id}
              onSelect={onSelect}
              changed={changed}
            />
          </div>
        ) : (
          // Mobile: chọn sân con + lưới 4 cột
          <div className="flex flex-col gap-4">
            <CourtPicker
              items={data.courts.map((court) => ({
                id: court.id,
                label: `${court.name} · ${sportName(court.sportId)}`,
              }))}
              selectedId={current.id}
              onSelect={onSelect}
            />
            <SlotLegend />
            <CourtGrid court={current} date={date} changed={changed} />
          </div>
        )}
      </div>
      {hasNoAvailable(data.courts) && (
        <p data-tour-state="empty" className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">
          Ngày này đã hết giờ trống, hãy chọn ngày khác
        </p>
      )}
      <GridFreshness mode={mode} generatedAt={data.generatedAt} />
    </div>
  );
}
