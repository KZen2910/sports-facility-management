import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { lostMessage, type LostSelection } from "../detect-lost-selection";

// Thông báo "giờ đang chọn không còn" khi lưới tự đổi (design realtime-slots 4.3, 4.4, BR-07, AC-02.1).
// Vùng `role="alert"` LUÔN có trong DOM, chỉ nội dung đổi: trình đọc màn hình đọc đúng một lần khi có
// câu mới (vùng mới thêm vào DOM đôi khi không được đọc). Rỗng thì không chiếm chỗ (bù khoảng cách).

export function LostNotice({
  lost,
  /** Không còn gợi ý nào: kèm link "Xem lịch sân" như khi 409 (AC-02.2). */
  scheduleLink,
}: {
  lost: LostSelection | null;
  scheduleLink: string | null;
}) {
  return (
    <div role="alert" className="-mt-3 has-[*]:mt-0" data-testid="lost-notice">
      {lost && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900",
            "dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
          )}
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p>{lostMessage(lost)}</p>
            {scheduleLink !== null && (
              <Link
                href={scheduleLink}
                className={cn(
                  "flex w-fit items-center font-medium underline underline-offset-2",
                  TOUCH_MIN,
                )}
              >
                Xem lịch sân →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
