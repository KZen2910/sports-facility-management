import { z } from "zod";
import { isAuthError } from "@/features/my-bookings/errors";
import { isApiError } from "@/lib/api";
import type { ErrorMessages } from "@/lib/error-messages";
import { formatTime } from "@/lib/format";

// Thông báo của lịch sân nhân viên theo error.code (design staff-schedule 4.4). Không câu nào chứa mã
// HTTP hay tên mã. Mỗi mã kèm hành động: đóng hộp / đóng bảng chi tiết / tải lại lịch / tải lại danh
// sách cụm, hoặc giữ hộp mở báo lỗi (lỗi tạm thời).

export const VENUE_NOT_ASSIGNED_MESSAGE = "Bạn không được phân công ở cụm sân này";
export const SCHEDULE_LOAD_ERROR_TITLE = "Không tải được lịch sân";
export const CHECK_IN_FALLBACK_MESSAGE = "Không check-in được, vui lòng thử lại";
export const TOO_EARLY_FALLBACK_MESSAGE = "Chưa tới giờ check-in";
/**
 * people H-1 (design people 10.5 R-2): nhân viên demo check-in đơn của khách thật → 403
 * DEMO_ACCOUNT_READONLY. Khác FORBIDDEN (vai trò đổi): giữ hộp mở, báo câu trong hộp, không tải lại trang.
 */
export const DEMO_CHECK_IN_MESSAGE = "Tài khoản demo không được check-in đơn này";

/** Câu dưới "Không tải được lịch sân" (nút "Thử lại" đi kèm). */
export const SCHEDULE_ERROR_MESSAGES: ErrorMessages = {
  VENUE_NOT_FOUND: VENUE_NOT_ASSIGNED_MESSAGE,
};

export const isVenueNotFound = (error: unknown): boolean =>
  isApiError(error) && error.code === "VENUE_NOT_FOUND";

export const isForbidden = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

const tooEarlyDetails = z.object({ opensAt: z.iso.datetime() });

/** "Chỉ check-in được từ 17:30 (30 phút trước giờ chơi)" – giờ VN của details.opensAt; sai dạng → câu chung. */
export function tooEarlyMessage(details: unknown): string {
  const parsed = tooEarlyDetails.safeParse(details);
  if (!parsed.success) return TOO_EARLY_FALLBACK_MESSAGE;
  return `Chỉ check-in được từ ${formatTime(parsed.data.opensAt)} (30 phút trước giờ chơi)`;
}

export type CheckInOutcome =
  /** Phiên hết: chuyển /login?next=<trang đang mở>. */
  | { kind: "login" }
  /** Vai trò vừa đổi: router.refresh() để AreaGate hiện "Không có quyền". */
  | { kind: "forbidden" }
  /**
   * Giữ hộp xác nhận mở, câu lỗi trong hộp: lỗi tạm thời (mạng, 5xx, 503, 429, mã lạ) hoặc tài khoản
   * demo bị chặn (DEMO_ACCOUNT_READONLY).
   */
  | { kind: "inline"; message: string }
  /**
   * Đóng hộp xác nhận, toast lỗi. `closeSheet`: đóng luôn bảng chi tiết; `refetch`: tải lại lịch;
   * `refetchVenues`: tải lại danh sách cụm (bị gỡ cụm giữa chừng).
   */
  | {
      kind: "toast";
      message: string;
      closeSheet: boolean;
      refetch: boolean;
      refetchVenues: boolean;
    };

type ToastOutcome = Extract<CheckInOutcome, { kind: "toast" }>;

const toastOf = (
  message: string,
  options: Partial<Omit<ToastOutcome, "kind" | "message">> = {},
): ToastOutcome => ({
  kind: "toast",
  message,
  closeSheet: false,
  refetch: true,
  refetchVenues: false,
  ...options,
});

/** Kết quả check-in thất bại theo error.code (bảng 4.4). */
export function checkInErrorOutcome(error: unknown): CheckInOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: CHECK_IN_FALLBACK_MESSAGE };
  switch (error.code) {
    case "FORBIDDEN":
      return { kind: "forbidden" };
    case "DEMO_ACCOUNT_READONLY":
      return { kind: "inline", message: DEMO_CHECK_IN_MESSAGE };
    case "NOT_FOUND":
      return toastOf("Không tìm thấy đơn hoặc bạn không còn được phân công ở cụm sân này", {
        closeSheet: true,
        refetchVenues: true,
      });
    case "BOOKING_ALREADY_CHECKED_IN":
      return toastOf("Đơn này đã được check-in");
    case "BOOKING_ALREADY_CANCELLED":
      return toastOf("Đơn này đã bị huỷ", { closeSheet: true });
    case "BOOKING_NOT_CHECKINABLE":
      return toastOf("Đơn chưa xác nhận, chưa thể check-in");
    case "CHECK_IN_TOO_EARLY":
      return toastOf(tooEarlyMessage(error.details), { refetch: false });
    case "CHECK_IN_TOO_LATE":
      return toastOf("Đơn đã kết thúc, không thể check-in");
    default:
      return { kind: "inline", message: CHECK_IN_FALLBACK_MESSAGE };
  }
}
