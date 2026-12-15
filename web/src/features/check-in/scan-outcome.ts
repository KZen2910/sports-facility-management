import {
  BadgeCheck,
  CalendarX2,
  CircleCheck,
  CircleX,
  Clock,
  Info,
  ShieldX,
  TriangleAlert,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { isAuthError } from "@/features/my-bookings/errors";
import type { BookingStatus } from "@/features/my-bookings/types";
import { isApiError } from "@/lib/api";
import { formatTime } from "@/lib/format";
import type { VerifiedBooking } from "./types";

// Phân loại kết quả quét mã ở WEB (ui-polish-2 mục 2.1, ADR-0034): không thêm mã lỗi API. Hàm thuần,
// không phụ thuộc React. Mỗi loại có tiêu đề, biểu tượng, tông màu và kiểu phản hồi (rung / tiếng) riêng.

export type ScanKind =
  | "valid"
  | "used"
  | "cancelled"
  | "pending"
  | "invalid"
  | "wrong-venue"
  | "not-today"
  | "expired"
  | "forbidden"
  | "temporary"
  | "success";

/** Loại hiện ở thẻ lỗi (verify thất bại). */
export type ScanErrorKind = Extract<
  ScanKind,
  "used" | "invalid" | "wrong-venue" | "not-today" | "expired" | "forbidden" | "temporary"
>;

export type ScanTone = "info" | "neutral" | "warning" | "danger" | "success";

/** Phản hồi rung / tiếng khi vào trạng thái này; `null` = không phản hồi. */
export type ScanFeedbackKind = "valid" | "success" | "error";

export type ScanOutcomeView = {
  title: string;
  tone: ScanTone;
  Icon: LucideIcon;
  /** Viền đứt (lỗi tạm thời, chưa phải kết luận về mã). */
  dashed: boolean;
  /** Có nút "Thử lại" (chỉ lỗi tạm thời). */
  retry: boolean;
  feedback: ScanFeedbackKind | null;
};

export type ScanOutcome = ScanOutcomeView & { kind: ScanKind };

const view = (
  title: string,
  tone: ScanTone,
  Icon: LucideIcon,
  feedback: ScanFeedbackKind | null = "error",
  extra: { dashed?: boolean; retry?: boolean } = {},
): ScanOutcomeView => ({
  title,
  tone,
  Icon,
  dashed: extra.dashed ?? false,
  retry: extra.retry ?? false,
  feedback,
});

export const SCAN_OUTCOME_VIEW: Record<ScanKind, ScanOutcomeView> = {
  // ScanCheck (design) chưa có trong lucide-react đang cài: dùng BadgeCheck
  valid: view("Mã hợp lệ", "info", BadgeCheck, "valid"),
  used: view("Mã đã dùng", "neutral", Info),
  cancelled: view("Đơn đã huỷ", "neutral", Info),
  pending: view("Đơn chưa xác nhận", "warning", Clock),
  invalid: view("Mã không hợp lệ", "danger", CircleX),
  "wrong-venue": view("Đơn không thuộc cụm sân của bạn", "warning", TriangleAlert),
  "not-today": view("Không đúng ngày chơi", "warning", CalendarX2),
  expired: view("Mã đã hết hạn", "warning", Clock),
  forbidden: view("Không có quyền quét mã", "neutral", ShieldX, null),
  temporary: view("Chưa kiểm tra được mã", "neutral", WifiOff, "error", {
    dashed: true,
    retry: true,
  }),
  success: view("Đã check-in", "success", CircleCheck, "success"),
};

const of = (kind: ScanKind, title?: string): ScanOutcome => ({
  ...SCAN_OUTCOME_VIEW[kind],
  ...(title ? { title } : {}),
  kind,
});

/**
 * Lỗi verify → loại hiển thị. `null` khi phiên hết (401): không hiện thẻ, `useAuthRedirect` chuyển
 * `/login`. Đầu vào lạ (mạng, 5xx, 429, mã lạ, không phải ApiError) → `temporary`.
 * `NOT_FOUND` sau khi chữ ký hợp lệ nghĩa là đơn nằm ngoài cụm của nhân viên (QB-1, ADR-0034).
 */
export function scanOutcomeOfError(error: unknown): ScanOutcome | null {
  if (isAuthError(error)) return null;
  if (!isApiError(error)) return of("temporary");
  switch (error.code) {
    case "INVALID_CHECK_IN_CODE":
    case "BAD_REQUEST":
      return of("invalid");
    // Phòng hờ: API hiện không ném mã này ở verify (đơn huỷ / đã nhận sân trả 200 kèm status)
    case "CHECK_IN_CODE_UNAVAILABLE":
      return of("used", "Mã đã dùng hoặc đơn đã huỷ");
    case "NOT_FOUND":
      return of("wrong-venue");
    case "CHECK_IN_CODE_NOT_TODAY":
      return of("not-today");
    case "CHECK_IN_CODE_EXPIRED":
      return of("expired");
    case "FORBIDDEN":
      return of("forbidden");
    default:
      return of("temporary");
  }
}

/** Trạng thái đơn trong verify 200 → loại hiển thị (CONFIRMED kể cả chưa tới giờ / đã kết thúc: AC-05.4). */
export function scanOutcomeOfBooking(status: BookingStatus): ScanOutcome {
  switch (status) {
    case "CHECKED_IN":
      return of("used");
    case "CANCELLED":
      return of("cancelled");
    case "PENDING":
      return of("pending");
    default:
      return of("valid");
  }
}

export type ToneClass = {
  /** Dải đầu thẻ: viền trái 4px + nền nhạt. */
  banner: string;
  title: string;
  icon: string;
};

/**
 * Lớp tông màu (ui-polish-2 4.4). Dùng bảng màu Tailwind cố định, KHÔNG dùng biến mùa, nên giống nhau ở
 * mọi tổ hợp Sáng / Tối × mặc định / Noel (AC-04.8). Có test tương phản AA (scan-tones.contrast.test.ts).
 */
export const SCAN_TONE_CLASS: Record<ScanTone, ToneClass> = {
  info: {
    banner: "border-sky-600 bg-sky-50 dark:border-sky-400 dark:bg-sky-950/60",
    title: "text-sky-900 dark:text-sky-100",
    icon: "text-sky-700 dark:text-sky-300",
  },
  neutral: {
    banner: "border-muted-foreground/60 bg-muted",
    title: "text-foreground",
    icon: "text-muted-foreground",
  },
  warning: {
    banner: "border-amber-600 bg-amber-50 dark:border-amber-400 dark:bg-amber-950/50",
    title: "text-amber-900 dark:text-amber-100",
    icon: "text-amber-700 dark:text-amber-300",
  },
  danger: {
    banner: "border-red-600 bg-red-50 dark:border-red-400 dark:bg-red-950/50",
    title: "text-red-800 dark:text-red-100",
    icon: "text-red-700 dark:text-red-300",
  },
  success: {
    banner: "border-primary bg-secondary",
    title: "text-secondary-foreground",
    icon: "text-primary",
  },
};

/** Dòng phụ của dải "Mã đã dùng": "Đơn này đã check-in lúc 17:46". */
export function usedDetail(booking: Pick<VerifiedBooking, "checkedInAt">): string {
  return booking.checkedInAt
    ? `Đơn này đã check-in lúc ${formatTime(booking.checkedInAt)}`
    : "Đơn này đã check-in";
}
