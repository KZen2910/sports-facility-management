import type { ZodType } from "zod";
import {
  idParamSchema as commonIdParam,
  courtIdParamSchema,
  statusSchema,
} from "../lib/commonSchemas";
import {
  adminBookingsQuerySchema,
  calendarQuerySchema,
  cancelBodySchema,
} from "../modules/admin-bookings/adminBookings.schema";
import {
  occupancyQuerySchema,
  venueQuerySchema,
} from "../modules/admin-dashboard/dashboard.schema";
import { loginSchema, registerSchema } from "../modules/auth/auth.schema";
import { createBookingSchema, quoteQuerySchema } from "../modules/bookings/booking.schema";
import {
  availabilityQuery,
  listVenuesQuery,
  slugParamSchema,
} from "../modules/browse/browse.schema";
import { verifyCheckInCodeSchema } from "../modules/check-in-codes/checkInCode.schema";
import { courtSchema } from "../modules/courts/court.schema";
import {
  changePasswordSchema,
  myBookingsQuerySchema,
  updateProfileSchema,
} from "../modules/me/me.schema";
import {
  assignVenuesBodySchema,
  createStaffBodySchema,
  customerListQuerySchema,
  customerStatusBodySchema,
  resetPasswordBodySchema,
  staffListQuerySchema,
  staffStatusBodySchema,
} from "../modules/people/people.schema";
import {
  copyCourtsSchema,
  copyDaysSchema,
  dayParamSchema,
  saveDaySchema,
} from "../modules/pricing/pricing.schema";
import {
  createRecurringSchema,
  recurringPreviewQuerySchema,
} from "../modules/recurring/recurring.schema";
import { sportSchema } from "../modules/sports/sport.schema";
import {
  assigneeQuerySchema,
  boardQuerySchema,
  createBodySchema,
  deleteQuerySchema,
  moveBodySchema,
  transitionBodySchema,
  updateBodySchema,
} from "../modules/tasks/tasks.schema";
import {
  createVenueSchema,
  listVenuesQuery as adminVenuesQuery,
  updateVenueSchema,
} from "../modules/venues/venue.schema";

// Danh sách route cho tài liệu OpenAPI (docs/api/openapi.json, GET /api/docs). Schema request lấy
// THẲNG từ schema Zod mà validate() dùng, nên đổi schema là tài liệu đổi theo. Phần còn lại (đường
// dẫn, quyền, mã lỗi chính) khai báo tay ở đây: thêm route mới thì thêm một dòng (test
// openapi.test.ts so danh sách này với các router đã gắn trong app).
//
// Mã lỗi chung tự thêm khi dựng tài liệu (openapi.ts): 400 BAD_REQUEST khi có params / query / body,
// 401 UNAUTHORIZED / SESSION_EXPIRED khi cần đăng nhập, 403 FORBIDDEN khi giới hạn vai trò,
// 429 TOO_MANY_REQUESTS và 500 INTERNAL_ERROR cho mọi route.

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";
export type RoleName = "CUSTOMER" | "STAFF" | "ADMIN";
// "public": không cần đăng nhập; "auth": mọi vai trò đã đăng nhập; mảng: chỉ các vai trò này
export type Access = "public" | "auth" | readonly RoleName[];

export type ErrorDoc = { status: number; codes: readonly string[] };

export type RouteDoc = {
  method: HttpMethod;
  path: string; // dạng OpenAPI: /api/venues/{slug}
  tag: string;
  summary: string;
  access: Access;
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
  success: { status: 200 | 201 | 204; description: string };
  errors?: readonly ErrorDoc[];
};

const ADMIN = ["ADMIN"] as const;
const CUSTOMER = ["CUSTOMER"] as const;
const STAFF = ["STAFF"] as const;
const STAFF_OR_ADMIN = ["STAFF", "ADMIN"] as const;

const ok = (description: string) => ({ status: 200, description }) as const;
const created = (description: string) => ({ status: 201, description }) as const;
const noContent = (description: string) => ({ status: 204, description }) as const;

const BUSY: ErrorDoc = { status: 503, codes: ["SERVER_BUSY"] };
const DEMO: ErrorDoc = { status: 403, codes: ["DEMO_ACCOUNT_READONLY"] };
const SLOT_422 = [
  "PAST_TIME",
  "OUT_OF_BOOKING_WINDOW",
  "INVALID_DURATION",
  "OUTSIDE_OPENING_HOURS",
  "COURT_UNAVAILABLE",
  "NO_PRICE_RULE",
] as const;

export const ROUTES: readonly RouteDoc[] = [
  // ----- Hệ thống -----
  {
    method: "get",
    path: "/api/health",
    tag: "Hệ thống",
    summary: "Kiểm tra API còn chạy",
    access: "public",
    success: ok('{ status: "ok" }'),
  },

  // ----- Auth -----
  {
    method: "post",
    path: "/api/auth/register",
    tag: "Auth",
    summary: "Đăng ký tài khoản khách hàng (đặt cookie đăng nhập)",
    access: "public",
    body: registerSchema,
    success: created("Người dùng vừa tạo"),
    errors: [{ status: 409, codes: ["EMAIL_TAKEN"] }],
  },
  {
    method: "post",
    path: "/api/auth/login",
    tag: "Auth",
    summary: "Đăng nhập (đặt cookie httpOnly access_token)",
    access: "public",
    body: loginSchema,
    success: ok("Người dùng đã đăng nhập"),
    errors: [
      { status: 401, codes: ["INVALID_CREDENTIALS"] },
      { status: 403, codes: ["ACCOUNT_DISABLED"] },
    ],
  },
  {
    method: "post",
    path: "/api/auth/logout",
    tag: "Auth",
    summary: "Đăng xuất (xoá cookie)",
    access: "public",
    success: noContent("Đã xoá cookie"),
  },
  {
    method: "get",
    path: "/api/auth/me",
    tag: "Auth",
    summary: "Người dùng đang đăng nhập",
    access: "auth",
    success: ok("Thông tin người dùng"),
  },

  // ----- Tra cứu công khai -----
  {
    method: "get",
    path: "/api/sports",
    tag: "Tra cứu",
    summary: "Danh sách môn đang hoạt động",
    access: "public",
    success: ok("Danh sách môn"),
  },
  {
    method: "get",
    path: "/api/venues",
    tag: "Tra cứu",
    summary: "Tìm cụm sân (môn, ngày, giờ, giá, từ khoá), phân trang",
    access: "public",
    query: listVenuesQuery,
    success: ok("Danh sách cụm sân (kèm coverImage, gallery là key ảnh) + meta phân trang"),
  },
  {
    method: "get",
    path: "/api/venues/{slug}",
    tag: "Tra cứu",
    summary: "Chi tiết cụm sân",
    access: "public",
    params: slugParamSchema,
    success: ok("Chi tiết cụm sân (kèm coverImage, gallery), sân con, bảng giá"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/venues/{slug}/availability",
    tag: "Tra cứu",
    summary: "Lưới khung giờ trống theo ngày",
    access: "public",
    params: slugParamSchema,
    query: availabilityQuery,
    success: ok("Lưới sân × khung 30 phút"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/courts/{id}/booking-context",
    tag: "Tra cứu",
    summary: "Ngữ cảnh trang đặt sân (sân con, cụm, giờ mở cửa)",
    access: "public",
    params: courtIdParamSchema,
    success: ok("Ngữ cảnh đặt sân"),
    errors: [{ status: 404, codes: ["COURT_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/sitemap/venues",
    tag: "Tra cứu",
    summary: "Danh sách slug cụm sân cho sitemap",
    access: "public",
    success: ok("Danh sách slug + thời điểm cập nhật"),
  },

  // ----- Đặt sân -----
  {
    method: "get",
    path: "/api/bookings/quote",
    tag: "Đặt sân",
    summary: "Báo giá một khung giờ",
    access: "public",
    query: quoteQuerySchema,
    success: ok("Giá (chuỗi Decimal VND) và khung giờ"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 422, codes: SLOT_422 },
    ],
  },
  {
    method: "post",
    path: "/api/bookings",
    tag: "Đặt sân",
    summary: "Đặt sân một lần (transaction + khoá dòng sân, ADR-0001)",
    access: CUSTOMER,
    body: createBookingSchema,
    success: created("Đơn vừa tạo"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_CONFLICT", "PRICE_CHANGED"] },
      { status: 422, codes: [...SLOT_422, "BOOKING_LIMIT_REACHED"] },
      BUSY,
    ],
  },
  {
    method: "get",
    path: "/api/recurring-bookings/preview",
    tag: "Đặt sân",
    summary: "Xem trước chuỗi định kỳ hằng tuần (từng buổi, tình trạng, giá)",
    access: CUSTOMER,
    query: recurringPreviewQuerySchema,
    success: ok("Danh sách buổi"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 422, codes: SLOT_422 },
    ],
  },
  {
    method: "post",
    path: "/api/recurring-bookings",
    tag: "Đặt sân",
    summary: "Đặt chuỗi định kỳ – tất cả hoặc không (ADR-0010)",
    access: CUSTOMER,
    body: createRecurringSchema,
    success: created("Chuỗi vừa tạo và các buổi"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_CONFLICT", "PRICE_CHANGED"] },
      {
        status: 422,
        codes: [
          ...SLOT_422,
          "RECURRING_LIMIT_REACHED",
          "RECURRING_VENUE_LIMIT_REACHED",
          "RECURRING_DAILY_LIMIT_REACHED",
        ],
      },
      BUSY,
    ],
  },

  // ----- Tài khoản của tôi -----
  {
    method: "get",
    path: "/api/me/bookings",
    tag: "Tài khoản",
    summary: "Đơn của tôi (sắp tới / đã qua), phân trang",
    access: CUSTOMER,
    query: myBookingsQuerySchema,
    success: ok("Danh sách đơn + meta"),
  },
  {
    method: "post",
    path: "/api/me/bookings/{id}/cancel",
    tag: "Tài khoản",
    summary: "Huỷ đơn của tôi (trước giờ chơi 24 giờ)",
    access: CUSTOMER,
    params: commonIdParam,
    success: ok("Đơn sau khi huỷ"),
    errors: [
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_ALREADY_CANCELLED"] },
      { status: 422, codes: ["CANCEL_DEADLINE_PASSED", "BOOKING_NOT_CANCELLABLE"] },
    ],
  },
  {
    method: "get",
    path: "/api/me/bookings/{id}/check-in-code",
    tag: "Tài khoản",
    summary: "Mã QR check-in của đơn của tôi (đơn CONFIRMED chưa kết thúc)",
    access: CUSTOMER,
    params: commonIdParam,
    success: ok("{ code, expiresAt }: chuỗi SFC1.<id>.<exp>.<sig>, hết hạn ở giờ kết thúc đơn"),
    errors: [
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["CHECK_IN_CODE_UNAVAILABLE"] },
    ],
  },
  {
    method: "get",
    path: "/api/me/recurring-bookings/{id}",
    tag: "Tài khoản",
    summary: "Chi tiết chuỗi định kỳ của tôi",
    access: CUSTOMER,
    params: commonIdParam,
    success: ok("Chuỗi và các buổi"),
    errors: [{ status: 404, codes: ["NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/me/recurring-bookings/{id}/cancel",
    tag: "Tài khoản",
    summary: "Huỷ các buổi còn huỷ được của chuỗi",
    access: CUSTOMER,
    params: commonIdParam,
    success: ok("Kết quả huỷ chuỗi"),
    errors: [
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 422, codes: ["NOTHING_TO_CANCEL"] },
      BUSY,
    ],
  },
  {
    method: "patch",
    path: "/api/me",
    tag: "Tài khoản",
    summary: "Sửa hồ sơ (họ tên, số điện thoại)",
    access: "auth",
    body: updateProfileSchema,
    success: ok("Hồ sơ sau khi sửa"),
    errors: [DEMO],
  },
  {
    method: "post",
    path: "/api/me/password",
    tag: "Tài khoản",
    summary: "Đổi mật khẩu",
    access: "auth",
    body: changePasswordSchema,
    success: noContent("Đã đổi mật khẩu (cookie mới)"),
    errors: [
      DEMO,
      { status: 409, codes: ["PASSWORD_CHANGE_CONFLICT"] },
      { status: 422, codes: ["INVALID_CURRENT_PASSWORD"] },
    ],
  },

  // ----- Nhân viên -----
  {
    method: "get",
    path: "/api/staff/venues",
    tag: "Nhân viên",
    summary: "Cụm sân được gán (Quản lý: mọi cụm)",
    access: STAFF_OR_ADMIN,
    success: ok("Danh sách cụm"),
  },
  {
    method: "get",
    path: "/api/staff/venues/{slug}/schedule",
    tag: "Nhân viên",
    summary: "Lịch sân hôm nay của một cụm",
    access: STAFF_OR_ADMIN,
    params: slugParamSchema,
    success: ok("Lưới sân × giờ và các đơn"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/staff/bookings/{id}/check-in",
    tag: "Nhân viên",
    summary: "Check-in khách",
    access: STAFF_OR_ADMIN,
    params: commonIdParam,
    success: ok("Đơn sau khi check-in"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_ALREADY_CHECKED_IN", "BOOKING_ALREADY_CANCELLED"] },
      {
        status: 422,
        codes: ["CHECK_IN_TOO_EARLY", "CHECK_IN_TOO_LATE", "BOOKING_NOT_CHECKINABLE"],
      },
    ],
  },
  {
    method: "post",
    path: "/api/staff/check-in-codes/verify",
    tag: "Nhân viên",
    summary: "Xác minh mã QR check-in, trả thẻ đơn (chỉ đọc; check-in vẫn qua endpoint check-in)",
    access: STAFF_OR_ADMIN,
    body: verifyCheckInCodeSchema,
    success: ok("Đơn (dạng lịch hôm nay) kèm court { id, name } và venue { slug, name }"),
    errors: [
      { status: 400, codes: ["INVALID_CHECK_IN_CODE"] },
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 422, codes: ["CHECK_IN_CODE_EXPIRED", "CHECK_IN_CODE_NOT_TODAY"] },
    ],
  },
  {
    method: "get",
    path: "/api/staff/tasks",
    tag: "Nhân viên",
    summary: "Việc của tôi",
    access: STAFF,
    success: ok("Danh sách việc được giao"),
  },
  {
    method: "post",
    path: "/api/staff/tasks/{id}/transition",
    tag: "Nhân viên",
    summary: "Cập nhật trạng thái việc (Đã giao → Đang làm → Xong)",
    access: STAFF,
    params: commonIdParam,
    body: transitionBodySchema,
    success: ok("Việc sau khi cập nhật"),
    errors: [
      { status: 404, codes: ["TASK_NOT_FOUND"] },
      { status: 409, codes: ["TASK_CHANGED"] },
      { status: 422, codes: ["TASK_TRANSITION_INVALID"] },
      BUSY,
    ],
  },

  // ----- Quản trị: cụm sân, sân con, môn -----
  {
    method: "get",
    path: "/api/admin/venues",
    tag: "Quản trị – sân",
    summary: "Danh sách cụm sân (lọc trạng thái, tìm kiếm)",
    access: ADMIN,
    query: adminVenuesQuery,
    success: ok("Danh sách cụm (kèm coverImage, gallery) + meta"),
  },
  {
    method: "post",
    path: "/api/admin/venues",
    tag: "Quản trị – sân",
    summary: "Tạo cụm sân",
    access: ADMIN,
    body: createVenueSchema,
    success: created("Cụm vừa tạo (kèm coverImage, gallery)"),
    errors: [{ status: 409, codes: ["SLUG_TAKEN"] }],
  },
  {
    method: "get",
    path: "/api/admin/venues/{id}",
    tag: "Quản trị – sân",
    summary: "Chi tiết cụm sân và sân con",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Chi tiết cụm (kèm coverImage, gallery)"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "put",
    path: "/api/admin/venues/{id}",
    tag: "Quản trị – sân",
    summary: "Sửa cụm sân",
    access: ADMIN,
    params: commonIdParam,
    body: updateVenueSchema,
    success: ok("Cụm sau khi sửa (kèm coverImage, gallery)"),
    errors: [
      { status: 404, codes: ["VENUE_NOT_FOUND"] },
      { status: 409, codes: ["SLUG_TAKEN", "HOURS_CONFLICT_BOOKINGS"] },
      BUSY,
    ],
  },
  {
    method: "patch",
    path: "/api/admin/venues/{id}/status",
    tag: "Quản trị – sân",
    summary: "Bật / tắt cụm sân",
    access: ADMIN,
    params: commonIdParam,
    body: statusSchema,
    success: ok("Cụm sau khi đổi trạng thái"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/venues/{id}/courts",
    tag: "Quản trị – sân",
    summary: "Thêm sân con",
    access: ADMIN,
    params: commonIdParam,
    body: courtSchema,
    success: created("Sân con vừa tạo"),
    errors: [
      { status: 404, codes: ["VENUE_NOT_FOUND"] },
      { status: 409, codes: ["COURT_NAME_TAKEN"] },
      { status: 422, codes: ["INVALID_SPORT", "SPORT_INACTIVE"] },
    ],
  },
  {
    method: "put",
    path: "/api/admin/courts/{id}",
    tag: "Quản trị – sân",
    summary: "Sửa sân con",
    access: ADMIN,
    params: commonIdParam,
    body: courtSchema,
    success: ok("Sân con sau khi sửa"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 409, codes: ["COURT_NAME_TAKEN", "COURT_HAS_BOOKINGS"] },
      { status: 422, codes: ["INVALID_SPORT", "SPORT_INACTIVE"] },
      BUSY,
    ],
  },
  {
    method: "patch",
    path: "/api/admin/courts/{id}/status",
    tag: "Quản trị – sân",
    summary: "Bật / tắt sân con",
    access: ADMIN,
    params: commonIdParam,
    body: statusSchema,
    success: ok("Sân con sau khi đổi trạng thái"),
    errors: [{ status: 404, codes: ["COURT_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/admin/sports",
    tag: "Quản trị – sân",
    summary: "Danh sách môn",
    access: ADMIN,
    success: ok("Danh sách môn"),
  },
  {
    method: "post",
    path: "/api/admin/sports",
    tag: "Quản trị – sân",
    summary: "Tạo môn",
    access: ADMIN,
    body: sportSchema,
    success: created("Môn vừa tạo"),
    errors: [{ status: 409, codes: ["SPORT_NAME_TAKEN"] }],
  },
  {
    method: "put",
    path: "/api/admin/sports/{id}",
    tag: "Quản trị – sân",
    summary: "Sửa môn",
    access: ADMIN,
    params: commonIdParam,
    body: sportSchema,
    success: ok("Môn sau khi sửa"),
    errors: [
      { status: 404, codes: ["SPORT_NOT_FOUND"] },
      { status: 409, codes: ["SPORT_NAME_TAKEN"] },
    ],
  },
  {
    method: "patch",
    path: "/api/admin/sports/{id}/status",
    tag: "Quản trị – sân",
    summary: "Bật / tắt môn",
    access: ADMIN,
    params: commonIdParam,
    body: statusSchema,
    success: ok("Môn sau khi đổi trạng thái"),
    errors: [{ status: 404, codes: ["SPORT_NOT_FOUND"] }],
  },

  // ----- Quản trị: bảng giá -----
  {
    method: "get",
    path: "/api/admin/courts/{id}/price-rules",
    tag: "Quản trị – bảng giá",
    summary: "Bảng giá 7 ngày của sân con",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Khung giá theo ngày trong tuần"),
    errors: [{ status: 404, codes: ["COURT_NOT_FOUND"] }],
  },
  {
    method: "put",
    path: "/api/admin/courts/{id}/price-rules/days/{dayOfWeek}",
    tag: "Quản trị – bảng giá",
    summary: "Lưu khung giá một ngày (thay toàn bộ)",
    access: ADMIN,
    params: dayParamSchema,
    body: saveDaySchema,
    success: ok("Bảng giá ngày sau khi lưu"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 422, codes: ["PRICE_OUTSIDE_OPENING_HOURS"] },
      BUSY,
    ],
  },
  {
    method: "post",
    path: "/api/admin/courts/{id}/price-rules/copy-days",
    tag: "Quản trị – bảng giá",
    summary: "Sao chép bảng giá một ngày sang các ngày khác",
    access: ADMIN,
    params: commonIdParam,
    body: copyDaysSchema,
    success: ok("Bảng giá sau khi sao chép"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      { status: 422, codes: ["PRICE_SOURCE_EMPTY"] },
      BUSY,
    ],
  },
  {
    method: "get",
    path: "/api/admin/courts/{id}/price-rules/copy-targets",
    tag: "Quản trị – bảng giá",
    summary: "Sân con cùng môn có thể nhận bảng giá",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Danh sách sân con đích"),
    errors: [{ status: 404, codes: ["COURT_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/courts/{id}/price-rules/copy-courts",
    tag: "Quản trị – bảng giá",
    summary: "Sao chép toàn bộ bảng giá sang sân con khác",
    access: ADMIN,
    params: commonIdParam,
    body: copyCourtsSchema,
    success: ok("Kết quả sao chép"),
    errors: [
      { status: 404, codes: ["COURT_NOT_FOUND"] },
      {
        status: 422,
        codes: [
          "PRICE_SOURCE_EMPTY",
          "INVALID_TARGET_COURT",
          "SPORT_MISMATCH",
          "PRICE_OUTSIDE_OPENING_HOURS",
        ],
      },
      BUSY,
    ],
  },

  // ----- Quản trị: đơn đặt sân, lịch tổng -----
  {
    method: "get",
    path: "/api/admin/bookings",
    tag: "Quản trị – đơn",
    summary: "Lọc đơn đặt sân, phân trang",
    access: ADMIN,
    query: adminBookingsQuerySchema,
    success: ok("Danh sách đơn + meta"),
  },
  {
    method: "get",
    path: "/api/admin/bookings/{id}",
    tag: "Quản trị – đơn",
    summary: "Chi tiết đơn",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Chi tiết đơn"),
    errors: [{ status: 404, codes: ["NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/bookings/{id}/cancel",
    tag: "Quản trị – đơn",
    summary: "Huỷ đơn thay khách (bắt buộc lý do)",
    access: ADMIN,
    params: commonIdParam,
    body: cancelBodySchema,
    success: ok("Đơn sau khi huỷ"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_ALREADY_CANCELLED"] },
      { status: 422, codes: ["BOOKING_NOT_CANCELLABLE"] },
    ],
  },
  {
    method: "post",
    path: "/api/admin/recurring-bookings/{id}/cancel",
    tag: "Quản trị – đơn",
    summary: "Huỷ cả chuỗi định kỳ thay khách",
    access: ADMIN,
    params: commonIdParam,
    body: cancelBodySchema,
    success: ok("Kết quả huỷ chuỗi"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 422, codes: ["NOTHING_TO_CANCEL"] },
      BUSY,
    ],
  },
  {
    method: "get",
    path: "/api/admin/calendar",
    tag: "Quản trị – đơn",
    summary: "Lịch tuần của toàn bộ sân trong một cụm",
    access: ADMIN,
    query: calendarQuerySchema,
    success: ok("Lịch tuần"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },

  // ----- Quản trị: tổng quan -----
  {
    method: "get",
    path: "/api/admin/dashboard/revenue",
    tag: "Quản trị – tổng quan",
    summary: "Doanh thu (hôm nay, 7 / 30 ngày)",
    access: ADMIN,
    query: venueQuerySchema,
    success: ok(
      "Doanh thu 3 kỳ (chuỗi Decimal VND); mỗi kỳ có thêm series[{ date: yyyy-MM-dd, amount }] doanh thu từng ngày, đủ ngày, tăng dần (today = 7 ngày gần nhất)",
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/admin/dashboard/today",
    tag: "Quản trị – tổng quan",
    summary: "Số đơn, check-in hôm nay",
    access: ADMIN,
    query: venueQuerySchema,
    success: ok("Chỉ số hôm nay"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/admin/dashboard/occupancy",
    tag: "Quản trị – tổng quan",
    summary: "Tỷ lệ lấp đầy theo khung giờ",
    access: ADMIN,
    query: occupancyQuerySchema,
    success: ok("Tỷ lệ lấp đầy"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/admin/dashboard/overdue-tasks",
    tag: "Quản trị – tổng quan",
    summary: "Công việc quá hạn",
    access: ADMIN,
    success: ok("Danh sách việc quá hạn"),
  },

  // ----- Quản trị: nhân viên, khách hàng -----
  {
    method: "get",
    path: "/api/admin/staff",
    tag: "Quản trị – người dùng",
    summary: "Danh sách nhân viên",
    access: ADMIN,
    query: staffListQuerySchema,
    success: ok("Danh sách nhân viên + meta"),
  },
  {
    method: "post",
    path: "/api/admin/staff",
    tag: "Quản trị – người dùng",
    summary: "Tạo tài khoản nhân viên",
    access: ADMIN,
    body: createStaffBodySchema,
    success: created("Nhân viên vừa tạo"),
    errors: [
      DEMO,
      { status: 409, codes: ["EMAIL_TAKEN"] },
      { status: 422, codes: ["VENUE_NOT_FOUND", "VENUE_INACTIVE"] },
    ],
  },
  {
    method: "put",
    path: "/api/admin/staff/{id}/venues",
    tag: "Quản trị – người dùng",
    summary: "Gán cụm sân cho nhân viên (thay toàn bộ)",
    access: ADMIN,
    params: commonIdParam,
    body: assignVenuesBodySchema,
    success: ok("Danh sách cụm sau khi gán"),
    errors: [
      DEMO,
      { status: 404, codes: ["STAFF_NOT_FOUND"] },
      { status: 422, codes: ["VENUE_NOT_FOUND", "VENUE_INACTIVE"] },
    ],
  },
  {
    method: "post",
    path: "/api/admin/staff/{id}/reset-password",
    tag: "Quản trị – người dùng",
    summary: "Đặt lại mật khẩu nhân viên",
    access: ADMIN,
    params: commonIdParam,
    body: resetPasswordBodySchema,
    success: ok("Đã đặt lại mật khẩu"),
    errors: [DEMO, { status: 404, codes: ["STAFF_NOT_FOUND"] }],
  },
  {
    method: "patch",
    path: "/api/admin/staff/{id}/status",
    tag: "Quản trị – người dùng",
    summary: "Khoá / mở tài khoản nhân viên",
    access: ADMIN,
    params: commonIdParam,
    body: staffStatusBodySchema,
    success: ok("Nhân viên sau khi đổi trạng thái"),
    errors: [
      DEMO,
      { status: 404, codes: ["STAFF_NOT_FOUND"] },
      { status: 409, codes: ["ACCOUNT_STATUS_CHANGED"] },
    ],
  },
  {
    method: "get",
    path: "/api/admin/customers",
    tag: "Quản trị – người dùng",
    summary: "Danh sách khách hàng",
    access: ADMIN,
    query: customerListQuerySchema,
    success: ok("Danh sách khách + meta"),
  },
  {
    method: "get",
    path: "/api/admin/customers/{id}",
    tag: "Quản trị – người dùng",
    summary: "Chi tiết khách và lịch sử đặt",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Chi tiết khách"),
    errors: [{ status: 404, codes: ["CUSTOMER_NOT_FOUND"] }],
  },
  {
    method: "patch",
    path: "/api/admin/customers/{id}/status",
    tag: "Quản trị – người dùng",
    summary: "Khoá / mở tài khoản khách (khoá thì huỷ đơn sắp tới)",
    access: ADMIN,
    params: commonIdParam,
    body: customerStatusBodySchema,
    success: ok("Khách sau khi đổi trạng thái"),
    errors: [
      DEMO,
      { status: 404, codes: ["CUSTOMER_NOT_FOUND"] },
      { status: 409, codes: ["ACCOUNT_STATUS_CHANGED"] },
      BUSY,
    ],
  },

  // ----- Quản trị: công việc (Kanban) -----
  {
    method: "get",
    path: "/api/admin/tasks",
    tag: "Quản trị – công việc",
    summary: "Bảng Kanban",
    access: ADMIN,
    query: boardQuerySchema,
    success: ok("Các cột việc"),
  },
  {
    method: "get",
    path: "/api/admin/tasks/assignees",
    tag: "Quản trị – công việc",
    summary: "Nhân viên có thể giao việc",
    access: ADMIN,
    query: assigneeQuerySchema,
    success: ok("Danh sách nhân viên"),
  },
  {
    method: "get",
    path: "/api/admin/tasks/{id}",
    tag: "Quản trị – công việc",
    summary: "Chi tiết việc",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Chi tiết việc"),
    errors: [{ status: 404, codes: ["TASK_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/tasks",
    tag: "Quản trị – công việc",
    summary: "Tạo việc",
    access: ADMIN,
    body: createBodySchema,
    success: created("Việc vừa tạo"),
    errors: [
      DEMO,
      {
        status: 422,
        codes: [
          "TASK_ASSIGNEE_INVALID",
          "TASK_COURT_NOT_FOUND",
          "TASK_COURT_INACTIVE",
          "TASK_BOOKING_NOT_FOUND",
          "TASK_BOOKING_CANCELLED",
          "TASK_LIMIT_REACHED",
        ],
      },
      BUSY,
    ],
  },
  {
    method: "patch",
    path: "/api/admin/tasks/{id}",
    tag: "Quản trị – công việc",
    summary: "Sửa việc (có version chống ghi đè)",
    access: ADMIN,
    params: commonIdParam,
    body: updateBodySchema,
    success: ok("Việc sau khi sửa"),
    errors: [
      DEMO,
      { status: 404, codes: ["TASK_NOT_FOUND"] },
      { status: 409, codes: ["TASK_CHANGED"] },
      {
        status: 422,
        codes: ["TASK_ASSIGNEE_INVALID", "TASK_ASSIGNEE_REQUIRED", "TASK_COURT_NOT_FOUND"],
      },
      BUSY,
    ],
  },
  {
    method: "post",
    path: "/api/admin/tasks/{id}/move",
    tag: "Quản trị – công việc",
    summary: "Kéo thả việc sang cột / vị trí khác",
    access: ADMIN,
    params: commonIdParam,
    body: moveBodySchema,
    success: ok("Việc sau khi chuyển"),
    errors: [
      DEMO,
      { status: 404, codes: ["TASK_NOT_FOUND"] },
      { status: 409, codes: ["TASK_CHANGED"] },
      { status: 422, codes: ["TASK_ASSIGNEE_REQUIRED", "TASK_LIMIT_REACHED"] },
      BUSY,
    ],
  },
  {
    method: "delete",
    path: "/api/admin/tasks/{id}",
    tag: "Quản trị – công việc",
    summary: "Xoá việc",
    access: ADMIN,
    params: commonIdParam,
    query: deleteQuerySchema,
    success: noContent("Đã xoá"),
    errors: [
      DEMO,
      { status: 404, codes: ["TASK_NOT_FOUND"] },
      { status: 409, codes: ["TASK_CHANGED"] },
      BUSY,
    ],
  },
];
