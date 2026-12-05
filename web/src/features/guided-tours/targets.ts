// Danh sách tên phần tử đích của bài hướng dẫn (ADR-0018). Chỉ dữ liệu: phần tử trong trang gắn
// `data-tour="<tên>"` bằng tourAttr(); cấu hình bài (config.ts) chỉ được dùng tên trong danh sách này, nên
// gõ sai tên không biên dịch được. targets.scan.test.ts kiểm mỗi tên có mặt trong web/src.

export const TOUR_TARGETS = [
  // /venues và /venues/[slug]
  "venue-card",
  "date-strip",
  "venue-slot-grid",
  "venue-slot-available",
  "venue-price-table",
  // /booking/new
  "booking-start-time",
  "booking-duration",
  "booking-mode-recurring",
  "booking-weeks",
  "booking-recurring-preview",
  "booking-price-summary",
  "booking-confirm",
  "booking-success",
  // /account/bookings
  "my-bookings-tabs",
  "my-booking-card",
  "my-booking-code",
  "my-booking-cancel",
  "my-booking-cancel-series",
  "checkin-qr-image",
  "checkin-text-code",
  "checkin-code-expiry",
  // /staff
  "staff-scan-link",
  "staff-venue-picker",
  "staff-schedule-grid",
  "staff-booking-block",
  "staff-checkin-button",
  "staff-customer-search",
  // /staff/scan
  "scan-camera-start",
  "scan-manual-code",
  // /staff/tasks
  "my-task-group",
  "my-task-start",
  "my-task-done",
  "my-task-undo",
  // /admin/pricing
  "pricing-venue-select",
  "pricing-court-select",
  "pricing-days",
  "pricing-day-edit",
  "pricing-day-copy",
  // /admin/tasks
  "kanban-add",
  "kanban-filters",
  "kanban-filter-button",
  "kanban-columns",
  "kanban-col-assigned",
  "kanban-col-in-progress",
  // /admin/bookings (xuất Excel)
  "bookings-date-range",
  "bookings-filters",
  "bookings-filter-button",
  "bookings-export",
  "bookings-export-done",
] as const;

export type TourTarget = (typeof TOUR_TARGETS)[number];

/**
 * Phần tử GHI dữ liệu, bật camera hoặc gửi request nặng (xuất Excel): chỉ được chỉ (kind "show"), không bao giờ là "await-click"
 * (BR-02; config.test.ts canh). `pricing-day-edit`, `my-booking-code`, `staff-booking-block` chỉ mở hộp
 * thoại nên không nằm ở đây.
 */
export const WRITE_TARGETS: readonly TourTarget[] = [
  "booking-confirm",
  "my-booking-cancel",
  "my-booking-cancel-series",
  "staff-checkin-button",
  "pricing-day-copy",
  "my-task-start",
  "my-task-done",
  "my-task-undo",
  "scan-camera-start",
  "bookings-export",
];
