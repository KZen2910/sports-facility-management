import { Info } from "lucide-react";
import { formatDateString } from "@/lib/format";
import type { VenueListResponse } from "../types";

// Dòng tóm tắt kết quả /venues (design venue-browse 4.3) và câu báo kết quả bị cắt khi API lọc giá /
// giờ trống vượt trần 500 ứng viên (`meta.truncated`, design 2.4, review TH-3).

export const TRUNCATED_NOTE =
  "Kết quả có thể chưa đầy đủ, hãy thu hẹp bộ lọc (thêm từ khoá hoặc chọn môn).";

export function TruncatedNote() {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {TRUNCATED_NOTE}
    </p>
  );
}

export function ResultsSummary({ meta }: { meta: VenueListResponse["meta"] }) {
  const slot = meta.availableSlot;
  return (
    <>
      <p className="text-sm text-muted-foreground" role="status">
        {slot && (
          <>
            <span className="font-medium text-foreground">
              Còn trống {slot.start} – {slot.end}, {formatDateString(slot.date)}
            </span>
            {" · "}
          </>
        )}
        {meta.total} cụm sân
        {meta.totalPages > 1 && ` · Trang ${meta.page}/${meta.totalPages}`}
      </p>
      {meta.truncated && <TruncatedNote />}
    </>
  );
}
