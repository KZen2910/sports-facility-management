"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { summaryText } from "../schedule";

// Hàng tóm tắt (design 4.2, BR-11, Q-QA-02): "12 đơn · Đã nhận sân 5/12" (ẩn khi 0 đơn), "Cập nhật
// lúc HH:mm" (giờ máy chủ của lần tải gần nhất), nút "Làm mới" (44px, icon quay khi đang tải), dòng
// cảnh báo khi tự làm mới lỗi mà vẫn giữ lưới cũ.

type Props = {
  summary: { total: number; checkedIn: number };
  /** meta.serverTime của lần tải thành công gần nhất. */
  updatedAt: string;
  /** Thời điểm (ms, theo giờ máy chủ) lần làm mới gần nhất bị lỗi; null khi không lỗi. */
  refreshFailedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
};

export function ScheduleSummary({
  summary,
  updatedAt,
  refreshFailedAt,
  refreshing,
  onRefresh,
}: Props) {
  const text = summaryText(summary);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-0.5 text-sm">
          {/* Chỉ dòng tóm tắt là vùng live: đổi khi có người check-in (kể cả qua polling). "Cập nhật lúc"
              đổi mỗi 60 giây nên không đặt live, tránh trình đọc màn hình đọc lại mỗi phút. */}
          <p className="font-medium" aria-live="polite">
            {text ?? "Hôm nay chưa có đơn nào ở cụm này"}
          </p>
          <p className="text-muted-foreground">Cập nhật lúc {formatTime(updatedAt)}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          // Không disabled khi đang tải: giữ focus trên nút (bàn phím); bấm thêm lúc đang tải thì bỏ qua
          onClick={() => !refreshing && onRefresh()}
          aria-busy={refreshing}
        >
          <RefreshCw className={cn(refreshing && "animate-spin")} aria-hidden="true" />
          Làm mới
        </Button>
      </div>
      {refreshFailedAt !== null && (
        <p
          role="status"
          className="flex items-center gap-1.5 text-sm text-amber-800 dark:text-amber-200"
        >
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          Không cập nhật được lúc {formatTime(refreshFailedAt)}
        </p>
      )}
    </div>
  );
}
