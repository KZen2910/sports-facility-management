import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Khung chờ dùng chung của chat (đang tải danh sách / tin / chi tiết). `role="status"` + nhãn cho trình
// đọc màn hình; mỗi hàng là một thanh xám theo lớp chiều rộng / cao.
const VARIANTS = {
  /** Vài bong bóng tin (khung tin, cuộc trò chuyện). */
  bubbles: ["h-10 w-2/3", "ml-auto h-10 w-1/2", "h-14 w-3/4"],
  /** Tiêu đề + khối + ô nhập (bước bắt đầu, chi tiết cuộc). */
  form: ["h-6 w-2/3", "h-16 w-full", "h-10 w-full"],
  /** Danh sách các dòng (lịch sử, Hộp thư). */
  rows: ["h-14 w-full", "h-14 w-full", "h-14 w-full"],
  /** Thẻ khách + bong bóng (trang một cuộc ở Hộp thư). */
  card: ["h-14 w-full", "h-10 w-2/3", "ml-auto h-10 w-1/2"],
} as const;

export function ChatSkeleton({
  label,
  variant = "bubbles",
  className,
}: {
  label: string;
  variant?: keyof typeof VARIANTS;
  className?: string;
}) {
  return (
    <div role="status" aria-label={label} className={cn("flex flex-col gap-3 p-3", className)}>
      {VARIANTS[variant].map((shape, index) => (
        <Skeleton key={index} className={shape} />
      ))}
    </div>
  );
}
