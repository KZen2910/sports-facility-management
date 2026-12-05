import { MAX_DAYS_AHEAD } from "@/features/browse/dates";
import {
  ACTIVE_RECURRING_LIMIT,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  SLOT_MINUTES,
} from "@/features/booking/constants";
import { CANCEL_MIN_HOURS } from "@/features/chat-widget/config";
import { EXPORT_SHEET_COUNT, MAX_EXPORT_DAYS } from "@/features/excel-export/constants";
import type { Role } from "@/lib/roles";
import type { RoutePattern, TourHref } from "./routes";
import type { TourTarget } from "./targets";

// FILE CẤU HÌNH DUY NHẤT của bài hướng dẫn (BR-01, ADR-0018): thêm / sửa bài chỉ ở đây, không sửa bộ
// chạy. File này chỉ được nạp bằng import() (danh sách bài, bộ chạy), KHÔNG import từ tầng 0.
// Số trong chữ ghép từ hằng số đang chạy của đặt sân / huỷ đơn (config.test.ts so lại).

const hours = (minutes: number) => String(minutes / 60).replace(".", ",");

export type TourId =
  | "browse-guest"
  | "book-once"
  | "book-recurring"
  | "cancel-booking"
  | "checkin-qr"
  | "staff-checkin"
  | "staff-scan"
  | "staff-tasks"
  | "admin-pricing"
  | "admin-tasks"
  | "admin-export";

export type TourAudience = "guest" | Role;

export type TourStep = {
  /** Ổn định, dùng để lưu tiến độ ("pick-date"). */
  id: string;
  path: RoutePattern;
  /** null = bước giữa màn hình (không vùng sáng). */
  target: TourTarget | null;
  /** Dùng khi phần tử chính đang ẩn (theo cỡ màn hình, QT-3). */
  alt?: TourTarget;
  /** "show" = chỉ xem; "await-click" = chờ người dùng tự bấm (phần tử KHÔNG ghi dữ liệu). */
  kind: "show" | "await-click";
  /** ≤ 160 ký tự. */
  text: string;
  /** Không thấy → bỏ, không báo. */
  optional?: boolean;
  /** Không thấy → câu thay thế giữa màn hình. */
  missingText?: string;
  /** Nút kèm câu thay thế ("Xem bài Đặt sân"). */
  missingTour?: TourId;
  /** Phần tử nằm trong Dialog / Sheet của Radix. */
  inDialog?: boolean;
  /** "Tiếp" thì chuyển trang. */
  next?: { href: TourHref } | { hrefFrom: TourTarget };
  placement?: "auto" | "top" | "bottom";
  /** Mũi tên minh hoạ (Kanban). */
  arrow?: { from: TourTarget; to: TourTarget };
};

export type Tour = {
  id: TourId;
  title: string;
  audiences: readonly TourAudience[];
  /** Tăng khi đổi bước: "Đang dở" về "Chưa xem" (BR-06). */
  version: number;
  /** Thời lượng ước tính hiển thị ở danh sách. */
  minutes: number;
  startHref: TourHref;
  /** Mốc xuất hiện = người dùng tự hoàn tất (AC-05.4). */
  doneWhen?: TourTarget;
  /** 3–8 bước (config.test.ts). */
  steps: readonly TourStep[];
};

const GENERIC_MISSING =
  "Rái Cá chưa tìm thấy phần này trên trang. Bạn thử tải lại hoặc xem bước tiếp nhé";
export const MISSING_TEXT_DEFAULT = GENERIC_MISSING;
export const DONE_TEXT = "Bạn làm được rồi!";

const PICK_VENUE: TourStep = {
  id: "pick-venue",
  path: "/venues",
  target: "venue-card",
  kind: "await-click",
  text: "Bấm vào một cụm sân bạn thích để xem lịch sân.",
};

const PICK_DATE: TourStep = {
  id: "pick-date",
  path: "/venues/[slug]",
  target: "date-strip",
  kind: "show",
  text: `Chọn ngày bạn muốn chơi, từ hôm nay đến ${MAX_DAYS_AHEAD} ngày tới.`,
};

const PICK_SLOT: TourStep = {
  id: "pick-slot",
  path: "/venues/[slug]",
  target: "venue-slot-available",
  kind: "await-click",
  text: "Bấm một ô Trống trên lưới giờ để sang trang đặt sân.",
  next: { hrefFrom: "venue-slot-grid" },
  missingText: "Ngày này đã kín hoặc đã qua giờ. Bạn thử chọn ngày khác nhé",
};

const CONFIRM_BUTTON: TourStep = {
  id: "confirm",
  path: "/booking/new",
  target: "booking-confirm",
  kind: "show",
  text: "Kiểm tra lại giờ và giá, rồi bấm nút này để đặt. Rái Cá không bấm thay bạn.",
};

export const TOURS = [
  {
    id: "browse-guest",
    title: "Tìm sân và chọn giờ",
    audiences: ["guest"],
    version: 1,
    minutes: 1,
    startHref: "/venues",
    steps: [
      PICK_VENUE,
      { ...PICK_DATE, id: "pick-date" },
      {
        id: "slot-grid",
        path: "/venues/[slug]",
        target: "venue-slot-grid",
        kind: "show",
        text: "Lưới giờ cho biết khung nào còn trống, đã đặt hay đã qua.",
      },
      {
        id: "free-slot",
        path: "/venues/[slug]",
        target: "venue-slot-available",
        kind: "show",
        text: "Ô Trống bấm được. Để đặt sân, bạn cần đăng nhập.",
        optional: true,
        missingText: "Ngày này đã kín, thử ngày khác",
      },
      {
        id: "price-table",
        path: "/venues/[slug]",
        target: "venue-price-table",
        kind: "show",
        text: "Bảng giá theo khung giờ. Đăng nhập để đặt sân và thanh toán tại sân.",
      },
    ],
  },
  {
    id: "book-once",
    title: "Đặt sân một lần",
    audiences: ["CUSTOMER"],
    version: 1,
    minutes: 2,
    startHref: "/venues",
    doneWhen: "booking-success",
    steps: [
      PICK_VENUE,
      PICK_DATE,
      PICK_SLOT,
      {
        id: "start-time",
        path: "/booking/new",
        target: "booking-start-time",
        kind: "show",
        text: `Chọn giờ bắt đầu, theo mốc ${SLOT_MINUTES} phút.`,
      },
      {
        id: "duration",
        path: "/booking/new",
        target: "booking-duration",
        kind: "show",
        text: `Chọn thời lượng từ ${hours(MIN_DURATION_MINUTES)} đến ${hours(MAX_DURATION_MINUTES)} giờ.`,
      },
      {
        id: "price",
        path: "/booking/new",
        target: "booking-price-summary",
        kind: "show",
        text: "Giá tính theo khung giờ bạn chọn. Bạn thanh toán tại sân.",
      },
      CONFIRM_BUTTON,
    ],
  },
  {
    id: "book-recurring",
    title: "Đặt định kỳ hằng tuần",
    audiences: ["CUSTOMER"],
    version: 1,
    minutes: 2,
    startHref: "/venues",
    doneWhen: "booking-success",
    steps: [
      PICK_VENUE,
      { ...PICK_SLOT, id: "pick-slot" },
      {
        id: "mode",
        path: "/booking/new",
        target: "booking-mode-recurring",
        kind: "await-click",
        text: 'Chọn "Định kỳ hằng tuần" để giữ cùng một khung giờ mỗi tuần.',
      },
      {
        id: "weeks",
        path: "/booking/new",
        target: "booking-weeks",
        kind: "show",
        text: `Chọn từ ${RECURRING_MIN_WEEKS} đến ${RECURRING_MAX_WEEKS} tuần.`,
        missingText: "Chọn Định kỳ hằng tuần ở trên để thấy số tuần",
      },
      {
        id: "preview",
        path: "/booking/new",
        target: "booking-recurring-preview",
        kind: "show",
        text: "Xem trước từng buổi. Có buổi trùng giờ thì hệ thống không tạo buổi nào.",
        missingText: "Chọn Định kỳ hằng tuần ở trên để xem trước từng buổi",
      },
      {
        ...CONFIRM_BUTTON,
        text: `Bấm nút này để đặt (tối đa ${ACTIVE_RECURRING_LIMIT} chuỗi đang hoạt động). Rái Cá không bấm thay bạn.`,
      },
    ],
  },
  {
    id: "cancel-booking",
    title: "Huỷ đơn",
    audiences: ["CUSTOMER"],
    version: 1,
    minutes: 1,
    startHref: "/account/bookings",
    steps: [
      {
        id: "tabs",
        path: "/account/bookings",
        target: "my-bookings-tabs",
        kind: "show",
        text: "Chuyển giữa đơn Sắp tới, Đã qua và Đã huỷ.",
        optional: true,
      },
      {
        id: "card",
        path: "/account/bookings",
        target: "my-booking-card",
        kind: "show",
        text: "Mỗi thẻ là một đơn đặt sân, kèm giờ chơi theo giờ Việt Nam.",
        missingText: "Bạn chưa có đơn sắp tới. Khi có đơn, nút Huỷ nằm ở đây",
        missingTour: "book-once",
      },
      {
        id: "cancel",
        path: "/account/bookings",
        target: "my-booking-cancel",
        kind: "show",
        text: `Bạn huỷ được khi còn ít nhất ${CANCEL_MIN_HOURS} giờ trước giờ chơi. Rái Cá không huỷ thay bạn.`,
        missingText: "Bạn chưa có đơn sắp tới. Khi có đơn, nút Huỷ nằm ở đây",
      },
      {
        id: "cancel-series",
        path: "/account/bookings",
        target: "my-booking-cancel-series",
        kind: "show",
        text: "Đơn định kỳ có thêm nút huỷ cả chuỗi các buổi còn lại.",
        optional: true,
      },
      {
        id: "after-cancel",
        path: "/account/bookings",
        target: null,
        kind: "show",
        text: 'Đơn đã huỷ sẽ chuyển sang mục "Đã huỷ".',
      },
    ],
  },
  {
    id: "checkin-qr",
    title: "Mã QR check-in",
    audiences: ["CUSTOMER"],
    version: 1,
    minutes: 1,
    startHref: "/account/bookings",
    steps: [
      {
        id: "code-button",
        path: "/account/bookings",
        target: "my-booking-code",
        kind: "await-click",
        text: 'Bấm "Mã check-in" trên đơn đã xác nhận để mở mã QR.',
        missingText: "Bạn chưa có đơn đã xác nhận. Khi có đơn, nút Mã check-in nằm ở đây",
        missingTour: "book-once",
      },
      {
        id: "qr",
        path: "/account/bookings",
        target: "checkin-qr-image",
        kind: "show",
        inDialog: true,
        text: "Đưa mã QR này cho nhân viên quét khi tới sân. Ảnh QR cũng có trong email xác nhận.",
        missingText: "Bấm Mã check-in trên một đơn để thấy mã QR. Nhân viên sẽ quét mã này",
      },
      {
        id: "text-code",
        path: "/account/bookings",
        target: "checkin-text-code",
        kind: "show",
        inDialog: true,
        optional: true,
        text: "Máy quét lỗi thì đọc mã chữ này cho nhân viên nhập tay.",
      },
      {
        id: "expiry",
        path: "/account/bookings",
        target: "checkin-code-expiry",
        kind: "show",
        inDialog: true,
        optional: true,
        text: "Mã hết hạn sau giờ kết thúc của đơn.",
      },
    ],
  },
  {
    id: "staff-checkin",
    title: "Check-in khách",
    audiences: ["STAFF"],
    version: 1,
    minutes: 2,
    startHref: "/staff",
    steps: [
      {
        id: "venue",
        path: "/staff",
        target: "staff-venue-picker",
        kind: "show",
        text: "Chọn cụm sân bạn đang trực.",
      },
      {
        id: "grid",
        path: "/staff",
        target: "staff-schedule-grid",
        kind: "show",
        text: "Lưới sân theo giờ của hôm nay: mỗi khối là một đơn đặt.",
      },
      {
        id: "search",
        path: "/staff",
        target: "staff-customer-search",
        kind: "show",
        text: "Tìm khách theo tên hoặc số điện thoại.",
      },
      {
        id: "block",
        path: "/staff",
        target: "staff-booking-block",
        kind: "await-click",
        text: "Bấm một khối đơn để mở chi tiết.",
        missingText: "Hôm nay chưa có đơn. Khi có đơn, bạn bấm khối đơn để xem chi tiết",
      },
      {
        id: "checkin",
        path: "/staff",
        target: "staff-checkin-button",
        kind: "show",
        inDialog: true,
        text: "Nút Check-in chỉ bật khi tới giờ chơi. Rái Cá không bấm thay bạn.",
        missingText: "Mở một đơn để thấy nút Check-in; nút chỉ bật khi tới giờ",
      },
    ],
  },
  {
    id: "staff-scan",
    title: "Quét mã QR",
    audiences: ["STAFF"],
    version: 1,
    minutes: 1,
    startHref: "/staff",
    steps: [
      {
        id: "scan-link",
        path: "/staff",
        target: "staff-scan-link",
        kind: "await-click",
        next: { href: "/staff/scan" },
        text: 'Bấm "Quét mã" để mở trang quét mã QR của khách.',
      },
      {
        id: "camera",
        path: "/staff/scan",
        target: "scan-camera-start",
        kind: "show",
        optional: true,
        placement: "bottom",
        text: "Bấm Bật camera rồi hướng vào mã QR của khách. Rái Cá không bật camera thay bạn.",
      },
      {
        id: "manual",
        path: "/staff/scan",
        target: "scan-manual-code",
        kind: "show",
        text: "Camera hỏng hoặc thiếu sáng thì nhập mã chữ của khách vào ô này.",
      },
      {
        id: "result",
        path: "/staff/scan",
        target: null,
        kind: "show",
        text: "Đọc kết quả quét rồi bấm Check-in. Rái Cá không check-in thay bạn.",
      },
    ],
  },
  {
    id: "staff-tasks",
    title: "Việc của tôi",
    audiences: ["STAFF"],
    version: 1,
    minutes: 1,
    startHref: "/staff/tasks",
    steps: [
      {
        id: "groups",
        path: "/staff/tasks",
        target: "my-task-group",
        kind: "show",
        text: "Việc được giao cho bạn xếp theo trạng thái.",
        missingText: "Bạn chưa có việc nào được giao. Khi có, nút Bắt đầu nằm ở đây",
      },
      {
        id: "start",
        path: "/staff/tasks",
        target: "my-task-start",
        kind: "show",
        optional: true,
        text: "Bắt đầu làm một việc thì bấm Bắt đầu.",
      },
      {
        id: "done",
        path: "/staff/tasks",
        target: "my-task-done",
        kind: "show",
        optional: true,
        text: "Làm xong thì bấm Hoàn thành.",
      },
      {
        id: "undo",
        path: "/staff/tasks",
        target: "my-task-undo",
        kind: "show",
        optional: true,
        text: "Bấm nhầm thì bấm Hoàn tác để lùi việc về một bước trước.",
      },
    ],
  },
  {
    id: "admin-pricing",
    title: "Sửa bảng giá",
    audiences: ["ADMIN"],
    version: 1,
    minutes: 2,
    startHref: "/admin/pricing",
    steps: [
      {
        id: "venue",
        path: "/admin/pricing",
        target: "pricing-venue-select",
        kind: "show",
        text: "Chọn cụm sân cần sửa giá.",
      },
      {
        id: "court",
        path: "/admin/pricing",
        target: "pricing-court-select",
        kind: "show",
        text: "Chọn sân con của cụm.",
      },
      {
        id: "days",
        path: "/admin/pricing",
        target: "pricing-days",
        kind: "show",
        text: "Mỗi thẻ là một ngày trong tuần, hiện các khung giờ và giá.",
        missingText: "Chọn cụm sân và sân con để thấy giá theo ngày trong tuần",
      },
      {
        id: "edit",
        path: "/admin/pricing",
        target: "pricing-day-edit",
        kind: "show",
        text: "Bấm Sửa để mở hộp sửa giá của ngày đó. Bạn tự bấm, Rái Cá không lưu giá thay bạn.",
        missingText: "Chọn sân con để thấy nút Sửa của từng ngày",
      },
      {
        id: "copy",
        path: "/admin/pricing",
        target: "pricing-day-copy",
        kind: "show",
        text: "Áp dụng cho ngày khác để chép bảng giá của ngày này sang các ngày bạn chọn.",
        optional: true,
      },
      {
        id: "kinds",
        path: "/admin/pricing",
        target: null,
        kind: "show",
        text: "Mỗi ngày có thể có giá giờ thường, giờ cao điểm và giá cuối tuần theo từng khung giờ.",
      },
    ],
  },
  {
    id: "admin-tasks",
    title: "Giao việc trên Kanban",
    audiences: ["ADMIN"],
    version: 1,
    minutes: 2,
    startHref: "/admin/tasks",
    steps: [
      {
        id: "add",
        path: "/admin/tasks",
        target: "kanban-add",
        kind: "show",
        text: "Bấm Thêm việc để tạo việc mới và giao cho nhân viên.",
      },
      {
        id: "columns",
        path: "/admin/tasks",
        target: "kanban-columns",
        kind: "show",
        text: "Bảng có 4 cột: Mới, Đã giao, Đang làm, Xong.",
      },
      {
        id: "drag",
        path: "/admin/tasks",
        target: "kanban-col-in-progress",
        kind: "show",
        arrow: { from: "kanban-col-assigned", to: "kanban-col-in-progress" },
        text: "Kéo thẻ sang cột kế để đổi trạng thái. Rái Cá không kéo thay bạn.",
      },
      {
        id: "filters",
        path: "/admin/tasks",
        target: "kanban-filters",
        alt: "kanban-filter-button",
        kind: "show",
        text: "Lọc việc theo cụm sân, người làm hoặc hạn.",
      },
    ],
  },
  {
    id: "admin-export",
    title: "Xuất báo cáo Excel",
    audiences: ["ADMIN"],
    version: 1,
    minutes: 2,
    startHref: "/admin/bookings",
    doneWhen: "bookings-export-done",
    steps: [
      {
        id: "range",
        path: "/admin/bookings",
        target: "bookings-date-range",
        alt: "bookings-filter-button",
        kind: "show",
        text: `Chọn Từ ngày – Đến ngày. File gồm đúng các đơn trong khoảng này, tối đa ${MAX_EXPORT_DAYS} ngày.`,
      },
      {
        id: "filters",
        path: "/admin/bookings",
        target: "bookings-filters",
        alt: "bookings-filter-button",
        kind: "show",
        text: "Lọc thêm cụm sân, trạng thái hoặc tên khách nếu cần.",
      },
      {
        id: "export",
        path: "/admin/bookings",
        target: "bookings-export",
        kind: "show",
        text: "Bấm để tải file theo bộ lọc này. Rái Cá không bấm thay bạn.",
      },
      {
        id: "sheets",
        path: "/admin/bookings",
        target: null,
        kind: "show",
        text: `File có ${EXPORT_SHEET_COUNT} sheet: thông tin, doanh thu theo ngày / cụm / môn, lấp đầy và danh sách đơn. Số khớp trang Tổng quan.`,
      },
    ],
  },
] as const satisfies readonly Tour[];

export { PRIMARY_TOUR } from "./primary-tours";

export const getTour = (id: string): Tour | undefined =>
  (TOURS as readonly Tour[]).find((tour) => tour.id === id);

/** Bài hiện cho người này: khách chưa đăng nhập = "guest" (BR-03, BR-04). */
export function toursFor(role: Role | null | undefined): readonly Tour[] {
  const audience: TourAudience = role ?? "guest";
  return (TOURS as readonly Tour[]).filter((tour) => tour.audiences.includes(audience));
}
