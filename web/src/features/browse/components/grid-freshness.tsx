import { formatTime } from "@/lib/format";
import type { RealtimeMode } from "../slots-stream";

// Dòng nhỏ dưới lưới giờ, dùng ở cả trang chi tiết cụm và trang đặt sân (design realtime-slots 4.2, Q4).
// KHÔNG phải vùng live: đổi chữ không được đọc to. `pending` chỉ ghi giờ cập nhật (tránh nháy câu
// "tự làm mới" trước khi biết luồng có mở được không); câu "mỗi phút" chỉ sau khi đã vào `poll`.

const PREFIX: Record<RealtimeMode, string> = {
  live: "Lịch tự cập nhật. ",
  poll: "Lịch tự làm mới mỗi phút. ",
  pending: "",
};

export function GridFreshness({
  mode,
  generatedAt,
  className = "text-xs text-muted-foreground",
}: {
  mode: RealtimeMode;
  generatedAt: string;
  className?: string;
}) {
  return (
    <p className={className} data-testid="grid-freshness">
      {PREFIX[mode]}Cập nhật lúc {formatTime(generatedAt)}
    </p>
  );
}
