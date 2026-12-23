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
  moveBodySchema as moveBookingBodySchema,
  moveOptionsQuerySchema,
  undoBodySchema,
} from "../modules/admin-bookings/adminMove.schema";
import { exportQuerySchema } from "../modules/admin-exports/exports.schema";
import { confirmSchema, venueParamSchema } from "../modules/admin-imports/imports.schema";
import {
  occupancyQuerySchema,
  venueQuerySchema,
} from "../modules/admin-dashboard/dashboard.schema";
import {
  exportQuerySchema as analyticsExportQuerySchema,
  groupedQuerySchema as analyticsGroupedQuerySchema,
  rangeQuerySchema as analyticsRangeQuerySchema,
  timeseriesQuerySchema as analyticsTimeseriesQuerySchema,
} from "../modules/admin-analytics/analytics.schema";
import {
  createBodySchema as createExpenseBodySchema,
  deleteQuerySchema as deleteExpenseQuerySchema,
  expenseIdParamSchema,
  listQuerySchema as expenseListQuerySchema,
  noExpenseSchema,
  updateBodySchema as updateExpenseBodySchema,
} from "../modules/admin-expenses/expenses.schema";
import { askSchema, emptyBody, proposalIdParam } from "../modules/ai/ai.schema";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "../modules/auth/auth.schema";
import { createBookingSchema, quoteQuerySchema } from "../modules/bookings/booking.schema";
import {
  availabilityQuery,
  streamQuery,
  listVenuesQuery,
  slugParamSchema,
} from "../modules/browse/browse.schema";
import {
  chatIdParamSchema,
  createConversationSchema,
  customerHistoryQuerySchema,
  inboxQuerySchema,
  messagesQuerySchema,
  readSchema,
  sendMessageSchema,
  startQuerySchema,
  streamQuerySchema,
} from "../modules/chat/chat.schema";
import { undoEventBodySchema } from "../modules/bookings/booking.undo.schema";
import { verifyCheckInCodeSchema } from "../modules/check-in-codes/checkInCode.schema";
import { courtSchema } from "../modules/courts/court.schema";
import { createMcpTokenSchema, mcpTokenIdParamSchema } from "../modules/mcp/mcpTokens.schema";
import {
  changePasswordSchema,
  myBookingsQuerySchema,
  updateProfileSchema,
  sessionIdParamSchema,
  updateNotificationPrefSchema,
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
import { quickSearchQuerySchema } from "../modules/quick-search/quickSearch.schema";
import {
  emptyBodySchema as notificationEmptyBody,
  idParamsSchema as notificationIdParams,
  listQuerySchema as notificationListQuery,
  readAllBodySchema,
} from "../modules/notifications/notifications.schema";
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
  // Body là file nhị phân thô (không phải JSON): Content-Type = XLSX, schema { type: string, format: binary }
  binaryBody?: { description: string };
  // Body multipart/form-data có đúng một phần file ảnh (tải ảnh, media-upload): tên phần là `field`
  multipartBody?: { description: string; field: string };
  success: { status: 200 | 201 | 202 | 204; description: string };
  // Mặc định application/json; luồng SSE là text/event-stream
  successContentType?:
    | "application/json"
    | "text/event-stream"
    | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  errors?: readonly ErrorDoc[];
};

const ADMIN = ["ADMIN"] as const;
const CUSTOMER = ["CUSTOMER"] as const;
const STAFF = ["STAFF"] as const;
const STAFF_OR_ADMIN = ["STAFF", "ADMIN"] as const;

const ok = (description: string) => ({ status: 200, description }) as const;
const created = (description: string) => ({ status: 201, description }) as const;
const accepted = (description: string) => ({ status: 202, description }) as const;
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
    summary:
      "Đăng ký tài khoản khách hàng (đặt cookie đăng nhập, tạo một phiên trong bảng sessions)",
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
    success: ok(
      "PublicUser { id, name, email, phone, role, birthDate, gender, avatarUrl, coverUrl }. Cookie JWT mang claim sid (phiên) và tv. Trình duyệt đang có cookie phiên hợp lệ (cùng hoặc khác tài khoản) thì phiên của cookie đó bị thu hồi. Tối đa 10 phiên còn sống (phiên cũ nhất bị đẩy ra), tài khoản demo miễn trần.",
    ),
    errors: [
      { status: 401, codes: ["INVALID_CREDENTIALS"] },
      { status: 403, codes: ["ACCOUNT_DISABLED"] },
    ],
  },
  {
    method: "post",
    path: "/api/auth/logout",
    tag: "Auth",
    summary: "Đăng xuất: thu hồi phiên của cookie (nếu chữ ký hợp lệ) và xoá cookie; luôn 204",
    access: "public",
    success: noContent("Đã xoá cookie"),
  },
  {
    method: "post",
    path: "/api/auth/forgot-password",
    tag: "Auth",
    summary:
      "Quên mật khẩu bước 1: yêu cầu mã OTP 6 số qua email. Luôn 202 cùng một body cho mọi email đúng định dạng (không lộ email có tồn tại); việc tạo mã và gửi thư chạy nền sau response. Mã hiệu lực 10 phút, cách nhau tối thiểu 60 giây, tối đa 5 mã / tài khoản / 1 giờ (mã cũ còn hạn vẫn dùng được). Tài khoản demo, ngừng hoạt động hoặc không tồn tại không nhận mã. Giới hạn 5 request / 15 phút / IP (bộ đếm riêng)",
    access: "public",
    body: forgotPasswordSchema,
    success: accepted("{ data: { accepted: true } }, Cache-Control: no-store"),
  },
  {
    method: "post",
    path: "/api/auth/reset-password",
    tag: "Auth",
    summary:
      "Quên mật khẩu bước 2: nhập mã + mật khẩu mới. Đổi mật khẩu, thu hồi mọi phiên và token MCP, đóng SSE, gửi email báo đã đổi; không tự đăng nhập, xoá cookie. Mã sai / hết hạn / đã dùng / email không có mã đều trả cùng INVALID_RESET_CODE; mỗi lần nhập sai tăng bộ đếm của mọi mã còn hạn, đủ 5 lần thì mã bị huỷ; đặt lại xong huỷ mọi mã còn lại. Giới hạn 5 request / 15 phút / IP (bộ đếm riêng)",
    access: "public",
    body: resetPasswordSchema,
    success: noContent("Đã đặt lại mật khẩu (xoá cookie đăng nhập)"),
    errors: [{ status: 400, codes: ["INVALID_RESET_CODE"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/auth/me",
    tag: "Auth",
    summary: "Người dùng đang đăng nhập",
    access: "auth",
    success: ok(
      "PublicUser { id, name, email, phone, role, birthDate, gender, avatarUrl, coverUrl }. Cookie thiếu sid / tv, phiên bị thu hồi hoặc hết hạn → 401 SESSION_EXPIRED",
    ),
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
    summary:
      "Lưới khung giờ trống theo ngày (không đổi request / response; no-store; bộ đếm rate limit riêng 1500 / 15 phút / IP, không tính vào mức chung)",
    access: "public",
    params: slugParamSchema,
    query: availabilityQuery,
    success: ok("Lưới sân × khung 30 phút"),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/venues/{slug}/availability/stream",
    tag: "Tra cứu",
    summary:
      "Luồng SSE công khai: báo lưới giờ của cụm đã đổi (realtime-slots). Không đọc cookie, không gửi bù (không Last-Event-ID); query tuỳ chọn tab = UUID v4 của tab: luồng mới thay luồng cũ cùng (IP, tab). Sự kiện: ready, slots, rotate; ': open' sau 250 ms, ': ping' mỗi 20 giây; máy chủ đóng sau khoảng 90 giây (rotate). Tối đa 500 luồng, 10 luồng mỗi IP; HEAD trả 405",
    access: "public",
    params: slugParamSchema,
    query: streamQuery,
    success: ok(
      'text/event-stream. retry: 2000; ready {}; slots { "scope": "dates", "dates": ["2026-12-12"] } (ngày giờ VN, chỉ trong hôm nay tới +13 ngày, tăng dần) hoặc { "scope": "venue" } (cấu hình cụm đổi); rotate {}. Không chứa dữ liệu cá nhân hay giờ / sân. Web nhận xong tự tải lại GET /availability',
    ),
    successContentType: "text/event-stream",
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }, BUSY],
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

  // ----- Trợ lý AI trong widget chat (ADR-0023) -----
  {
    method: "get",
    path: "/api/ai/status",
    tag: "Trợ lý AI",
    summary: "Trợ lý AI dùng được không và còn bao nhiêu lượt hôm nay (đọc phiên nếu có)",
    access: "public",
    success: ok(
      "{ available, reason: null | OFF | ROLE | BUDGET, quota: null | { limit, remaining, resetAt } }. Chỉ cần cookie khi đã đăng nhập; cookie sai / hết hạn → 401 SESSION_EXPIRED",
    ),
    errors: [{ status: 401, codes: ["SESSION_EXPIRED"] }],
  },
  {
    method: "post",
    path: "/api/ai/ask",
    tag: "Trợ lý AI",
    summary:
      "Hỏi trợ lý AI một lượt (vòng lặp tool ở máy chủ): chữ + liên kết + nút + thẻ xác nhận. Bot KHÔNG tự ghi dữ liệu",
    access: "public",
    body: askSchema,
    success: ok(
      "{ data: { kind: ai | refusal, text, links[≤2], action: null | handoff | login, card: null | ProposalCard }, meta: { quota } }. Vãng lai hoặc CUSTOMER; cookie sai / hết hạn → 401 SESSION_EXPIRED",
    ),
    errors: [
      { status: 401, codes: ["SESSION_EXPIRED"] },
      { status: 403, codes: ["FORBIDDEN"] },
      { status: 429, codes: ["AI_QUOTA_EXCEEDED"] },
      { status: 503, codes: ["AI_UNAVAILABLE"] },
    ],
  },
  {
    method: "post",
    path: "/api/ai/proposals/{id}/confirm",
    tag: "Trợ lý AI",
    summary:
      "Bấm Xác nhận đặt / Xác nhận huỷ trên thẻ: gọi lại đúng createBooking (ADR-0001, ADR-0007) hoặc cancelBooking",
    access: CUSTOMER,
    params: proposalIdParam,
    body: emptyBody,
    success: ok(
      "{ card (DONE), booking, undo? } – bấm lại sau khi xong trả đúng kết quả cũ. Dùng chung bộ đếm với POST /api/bookings (đặt) và huỷ đơn của tôi (huỷ)",
    ),
    errors: [
      { status: 404, codes: ["NOT_FOUND", "COURT_NOT_FOUND"] },
      {
        status: 409,
        codes: [
          "PROPOSAL_BUSY",
          "BOOKING_CONFLICT",
          "ALREADY_BOOKED",
          "PRICE_CHANGED",
          "BOOKING_ALREADY_CANCELLED",
        ],
      },
      { status: 410, codes: ["PROPOSAL_EXPIRED"] },
      {
        status: 422,
        codes: [
          ...SLOT_422,
          "BOOKING_LIMIT_REACHED",
          "CANCEL_DEADLINE_PASSED",
          "BOOKING_NOT_CANCELLABLE",
        ],
      },
      BUSY,
    ],
  },
  {
    method: "post",
    path: "/api/ai/proposals/{id}/dismiss",
    tag: "Trợ lý AI",
    summary: "Bấm Bỏ qua / Giữ đơn / Bắt đầu lại: đóng đề xuất (idempotent, không cho dò id)",
    access: CUSTOMER,
    params: proposalIdParam,
    body: emptyBody,
    success: noContent("Đã đóng (hoặc đề xuất không còn)"),
    errors: [{ status: 409, codes: ["PROPOSAL_BUSY"] }],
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
    summary:
      "Huỷ đơn của tôi (trước giờ chơi 24 giờ); trả undo { eventId, undoUntil } để hoàn tác 15 giây",
    access: CUSTOMER,
    params: commonIdParam,
    success: ok("Đơn sau khi huỷ + undo { eventId, undoUntil } + meta.serverTime"),
    errors: [
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_ALREADY_CANCELLED"] },
      { status: 422, codes: ["CANCEL_DEADLINE_PASSED", "BOOKING_NOT_CANCELLABLE"] },
      BUSY,
    ],
  },
  // ux-power (ADR-0022): hoàn tác huỷ của khách
  {
    method: "post",
    path: "/api/me/bookings/{id}/cancel/undo",
    tag: "Tài khoản",
    summary:
      "Hoàn tác huỷ đơn của tôi (trong 30 giây, đúng người huỷ; kiểm trùng giờ và hạn mức 10 đơn / 3 chuỗi)",
    access: CUSTOMER,
    params: commonIdParam,
    body: undoEventBodySchema,
    success: ok("Đơn sau khi khôi phục (trạng thái trước khi huỷ, giá cũ)"),
    errors: [
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_CONFLICT"] },
      {
        status: 422,
        codes: [
          "UNDO_NOT_AVAILABLE",
          "BOOKING_LIMIT_REACHED",
          "RECURRING_LIMIT_REACHED",
          "RECURRING_VENUE_LIMIT_REACHED",
        ],
      },
      BUSY,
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
    summary: "Sửa hồ sơ (họ tên, số điện thoại, ngày sinh, giới tính)",
    access: "auth",
    body: updateProfileSchema,
    success: ok(
      "PublicUser sau khi sửa. Ngày sinh yyyy-MM-dd (đủ 13 tuổi, không ở tương lai); gửi null để xoá",
    ),
    errors: [DEMO],
  },
  {
    method: "post",
    path: "/api/me/password",
    tag: "Tài khoản",
    summary:
      "Đổi mật khẩu (giữ phiên hiện tại với cookie mới, thu hồi mọi phiên khác và token MCP, đóng SSE của phiên khác)",
    access: "auth",
    body: changePasswordSchema,
    success: noContent("Đã đổi mật khẩu (cookie mới)"),
    errors: [
      DEMO,
      { status: 409, codes: ["PASSWORD_CHANGE_CONFLICT"] },
      { status: 422, codes: ["INVALID_CURRENT_PASSWORD"] },
    ],
  },

  // ----- Hồ sơ: ảnh đại diện / ảnh bìa, tuỳ chọn email, phiên đăng nhập (account-tabs) -----
  {
    method: "get",
    path: "/api/me/media/status",
    tag: "Tài khoản – ảnh hồ sơ",
    summary: "Trạng thái tải ảnh hồ sơ và giới hạn",
    access: "auth",
    success: ok(
      '{ data: { uploadEnabled, reason: null | "DISABLED" | "DEMO_READONLY", coverAllowed, readonly (tài khoản demo, không phụ thuộc kho ảnh bật / tắt), limits: { maxBytes, maxSide, accept[], avatar: { minWidth, minHeight }, cover: { minWidth, minHeight } } } }. Cache-Control: no-store',
    ),
  },
  {
    method: "post",
    path: "/api/me/media/avatar",
    tag: "Tài khoản – ảnh hồ sơ",
    summary: "Tải ảnh đại diện (tải lên là áp dụng ngay, ảnh cũ chuyển sang chờ dọn)",
    access: "auth",
    multipartBody: {
      description:
        "multipart/form-data, đúng MỘT phần tên `file`. JPEG, PNG, WebP tĩnh theo NỘI DUNG, tối đa 5 MB, tối thiểu 256×256 px; cắt vuông giữa ảnh 1:1, cạnh ≤ 512 px, mã hoá lại WebP, bỏ EXIF.",
      field: "file",
    },
    success: ok(
      "{ data: PublicUser } với avatarUrl mới. 10 lần / 15 phút / tài khoản; 1 lần xử lý đồng thời / tài khoản. Tài khoản demo bị chặn.",
    ),
    errors: [
      DEMO,
      { status: 400, codes: ["MEDIA_FILE_REQUIRED"] },
      { status: 408, codes: ["MEDIA_UPLOAD_TIMEOUT"] },
      { status: 413, codes: ["MEDIA_FILE_TOO_LARGE"] },
      { status: 415, codes: ["MEDIA_UNSUPPORTED_TYPE"] },
      { status: 422, codes: ["MEDIA_DIMENSIONS_TOO_LARGE", "MEDIA_DIMENSIONS_TOO_SMALL"] },
      { status: 429, codes: ["MEDIA_UPLOAD_IN_PROGRESS", "TOO_MANY_REQUESTS"] },
      { status: 502, codes: ["MEDIA_STORAGE_FAILED"] },
      { status: 503, codes: ["MEDIA_DISABLED", "SERVER_BUSY"] },
    ],
  },
  {
    method: "delete",
    path: "/api/me/media/avatar",
    tag: "Tài khoản – ảnh hồ sơ",
    summary: "Gỡ ảnh đại diện (idempotent)",
    access: "auth",
    success: ok("{ data: PublicUser } với avatarUrl = null"),
    errors: [DEMO],
  },
  {
    method: "post",
    path: "/api/me/media/cover",
    tag: "Tài khoản – ảnh hồ sơ",
    summary: "Tải ảnh bìa (chỉ Nhân viên và Quản lý; khách 403)",
    access: STAFF_OR_ADMIN,
    multipartBody: {
      description:
        "multipart/form-data, đúng MỘT phần tên `file`. Tối thiểu 1200×400 px; cắt 3:1, tối đa 1800×600 px, mã hoá lại WebP.",
      field: "file",
    },
    success: ok("{ data: PublicUser } với coverUrl mới"),
    errors: [
      DEMO,
      { status: 400, codes: ["MEDIA_FILE_REQUIRED"] },
      { status: 408, codes: ["MEDIA_UPLOAD_TIMEOUT"] },
      { status: 413, codes: ["MEDIA_FILE_TOO_LARGE"] },
      { status: 415, codes: ["MEDIA_UNSUPPORTED_TYPE"] },
      { status: 422, codes: ["MEDIA_DIMENSIONS_TOO_LARGE", "MEDIA_DIMENSIONS_TOO_SMALL"] },
      { status: 429, codes: ["MEDIA_UPLOAD_IN_PROGRESS", "TOO_MANY_REQUESTS"] },
      { status: 502, codes: ["MEDIA_STORAGE_FAILED"] },
      { status: 503, codes: ["MEDIA_DISABLED", "SERVER_BUSY"] },
    ],
  },
  {
    method: "delete",
    path: "/api/me/media/cover",
    tag: "Tài khoản – ảnh hồ sơ",
    summary: "Gỡ ảnh bìa (Nhân viên, Quản lý)",
    access: STAFF_OR_ADMIN,
    success: ok("{ data: PublicUser } với coverUrl = null"),
    errors: [DEMO],
  },
  {
    method: "get",
    path: "/api/me/notification-preferences",
    tag: "Tài khoản – thông báo",
    summary: "Tuỳ chọn nhận email",
    access: "auth",
    success: ok(
      "{ data: { emailDeliveryEnabled, groups: [{ key, enabled, required }] } }. Nhóm required luôn bật. Cache-Control: no-store",
    ),
  },
  {
    method: "patch",
    path: "/api/me/notification-preferences",
    tag: "Tài khoản – thông báo",
    summary: "Bật / tắt một nhóm email tuỳ chọn (booking_confirmed, self_cancelled)",
    access: "auth",
    body: updateNotificationPrefSchema,
    success: ok("Tuỳ chọn sau khi đổi (cùng dạng GET). 30 lần / 15 phút / tài khoản"),
    errors: [DEMO, { status: 429, codes: ["TOO_MANY_REQUESTS"] }],
  },
  {
    method: "get",
    path: "/api/me/sessions",
    tag: "Tài khoản – phiên đăng nhập",
    summary: "Danh sách phiên đăng nhập còn hiệu lực của chính mình",
    access: "auth",
    success: ok(
      "{ data: { restricted, items: [{ id (mã công khai), current, browser, os, ipPrefix, createdAt, lastSeenAt, activeNow }] } }. Phiên hiện tại đứng đầu, tối đa 50. Tài khoản demo: restricted = true, chỉ phiên hiện tại. Không lộ sid. Cache-Control: no-store",
    ),
  },
  {
    method: "delete",
    path: "/api/me/sessions/{id}",
    tag: "Tài khoản – phiên đăng nhập",
    summary:
      "Thu hồi một phiên (idempotent). Thu hồi phiên hiện tại: 204 và xoá cookie như đăng xuất. Phiên của người khác và phiên không tồn tại cùng 404",
    access: "auth",
    params: sessionIdParamSchema,
    success: noContent("Đã thu hồi (có hiệu lực ngay, đóng SSE của phiên đó)"),
    errors: [
      DEMO,
      { status: 404, codes: ["SESSION_NOT_FOUND"] },
      { status: 429, codes: ["TOO_MANY_REQUESTS"] },
    ],
  },
  {
    method: "delete",
    path: "/api/me/sessions",
    tag: "Tài khoản – phiên đăng nhập",
    summary: "Thu hồi mọi phiên khác (giữ phiên hiện tại; token MCP giữ nguyên)",
    access: "auth",
    success: ok("{ data: { revoked: số phiên đã thu hồi } }"),
    errors: [DEMO, { status: 429, codes: ["TOO_MANY_REQUESTS"] }],
  },

  // ----- MCP server (bước 25, ADR-0024) -----
  {
    method: "get",
    path: "/api/me/mcp-tokens",
    tag: "MCP",
    summary: "Danh sách token MCP của chính mình (không có token đầy đủ, chỉ 4 ký tự cuối)",
    access: "auth",
    success: ok(
      "{ data: { tokens: [{ id, name, scope: READ | READ_WRITE, display: sfm_pat_…XXXX, createdAt, expiresAt, lastUsedAt, status: ACTIVE | EXPIRED }] }, meta: { enabled, maxActive: 5 } }. Token đã thu hồi bị ẩn, token hết hạn hiện thêm 30 ngày. Cache-Control: no-store",
    ),
  },
  {
    method: "post",
    path: "/api/me/mcp-tokens",
    tag: "MCP",
    summary:
      "Tạo token MCP (tối đa 5 token còn hiệu lực, 10 lần tạo / thu hồi mỗi giờ). Token đầy đủ chỉ trả MỘT lần",
    access: "auth",
    body: createMcpTokenSchema,
    success: created(
      "{ data: { token: { id, name, scope, display, createdAt, expiresAt, lastUsedAt, status }, secret: sfm_pat_… } }. Cache-Control: no-store",
    ),
    errors: [
      DEMO,
      { status: 422, codes: ["MCP_TOKEN_LIMIT"] },
      { status: 429, codes: ["TOO_MANY_REQUESTS"] },
      { status: 503, codes: ["MCP_DISABLED"] },
    ],
  },
  {
    method: "delete",
    path: "/api/me/mcp-tokens/{id}",
    tag: "MCP",
    summary: "Thu hồi một token MCP của chính mình (có hiệu lực ngay)",
    access: "auth",
    params: mcpTokenIdParamSchema,
    success: noContent("Đã thu hồi"),
    errors: [
      DEMO,
      { status: 404, codes: ["MCP_TOKEN_NOT_FOUND"] },
      { status: 429, codes: ["TOO_MANY_REQUESTS"] },
    ],
  },
  {
    method: "post",
    path: "/api/mcp",
    tag: "MCP",
    summary:
      "Máy chủ MCP (Streamable HTTP, không trạng thái, trả JSON): JSON-RPC initialize / tools/list / tools/call. Xác thực bằng Authorization: Bearer sfm_pat_… (KHÔNG dùng cookie). GET / DELETE → 405",
    access: "public",
    success: ok(
      "Phản hồi JSON-RPC 2.0 (Content-Type application/json). Cần Accept: application/json, text/event-stream. Có Origin thì phải thuộc ALLOWED_ORIGINS",
    ),
    errors: [
      { status: 401, codes: ["MCP_TOKEN_INVALID"] },
      { status: 403, codes: ["FORBIDDEN_ORIGIN"] },
      { status: 405, codes: ["METHOD_NOT_ALLOWED"] },
      { status: 429, codes: ["TOO_MANY_REQUESTS"] },
      { status: 503, codes: ["MCP_DISABLED"] },
    ],
  },

  // ----- Tìm nhanh (ux-power PR-2) -----
  {
    method: "get",
    path: "/api/quick-search",
    tag: "Tìm nhanh",
    summary:
      "Tìm nhanh cho Ctrl+K: Quản lý (đơn theo mã, khách, nhân viên, cụm), Nhân viên (đơn hôm nay + cụm được gán); khách 403",
    access: STAFF_OR_ADMIN,
    query: quickSearchQuerySchema,
    success: ok(
      "{ data: { bookings, customers, staff, venues } (mỗi nhóm { items ≤ 5, hasMore }; customers / staff = null với Nhân viên), meta.serverTime }",
    ),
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
    summary: "Check-in khách; trả undo { eventId, undoUntil } để hoàn tác 15 giây",
    access: STAFF_OR_ADMIN,
    params: commonIdParam,
    success: ok("Đơn sau khi check-in + undo { eventId, undoUntil } + meta.serverTime"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_ALREADY_CHECKED_IN", "BOOKING_ALREADY_CANCELLED"] },
      {
        status: 422,
        codes: ["CHECK_IN_TOO_EARLY", "CHECK_IN_TOO_LATE", "BOOKING_NOT_CHECKINABLE"],
      },
      BUSY,
    ],
  },
  // ux-power (ADR-0022): hoàn tác check-in
  {
    method: "post",
    path: "/api/staff/bookings/{id}/check-in/undo",
    tag: "Nhân viên",
    summary:
      "Hoàn tác check-in (trong 30 giây, đúng người check-in; không đòi còn trong cửa sổ check-in)",
    access: STAFF_OR_ADMIN,
    params: commonIdParam,
    body: undoEventBodySchema,
    success: ok("Đơn sau khi hoàn tác (CONFIRMED)"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 422, codes: ["UNDO_NOT_AVAILABLE"] },
      BUSY,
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

  // ----- Chat với nhân viên (live-chat) -----
  {
    method: "get",
    path: "/api/chat/start",
    tag: "Chat",
    summary:
      "Ngữ cảnh khi bấm Gặp nhân viên: cuộc đang mở, cụm gợi ý, danh sách cụm, số cuộc còn được mở hôm nay",
    access: CUSTOMER,
    query: startQuerySchema,
    success: ok("{ current, suggestedVenueId, venues[], remainingToday, demoNotice }"),
  },
  {
    method: "get",
    path: "/api/chat/unread",
    tag: "Chat",
    summary: "Số tin nhân viên chưa đọc của cuộc đang mở (huy hiệu nút nổi)",
    access: CUSTOMER,
    success: ok("{ conversationId hoặc null, count }"),
  },
  {
    method: "get",
    path: "/api/chat/stream",
    tag: "Chat",
    summary:
      "Luồng SSE (khách, nhân viên, Quản lý). Sự kiện: ready, message (có id:), read, typing, conversation, rotate, session-expired; ': ping' mỗi 20 giây; máy chủ đóng sau khoảng 90 giây (rotate), trình duyệt nối lại kèm Last-Event-ID (hoặc ?lastEventId= khi client tự tạo lại EventSource; header ưu tiên, giá trị sai bị bỏ qua)",
    access: ["CUSTOMER", "STAFF", "ADMIN"],
    query: streamQuerySchema,
    success: ok(
      "text/event-stream. retry: 2000; ready { serverTime, resume: ok | resync, lastEventId }; message = MessageDto + venueId; read { conversationId, side, upToId }; typing { conversationId, side, name }; conversation { conversationId, action, status, closeReason }",
    ),
    successContentType: "text/event-stream",
    errors: [BUSY],
  },
  {
    method: "post",
    path: "/api/chat/conversations",
    tag: "Chat",
    summary: "Tạo cuộc chat kèm tóm tắt và tin đầu (mỗi khách 1 cuộc mở, 5 cuộc / 24 giờ)",
    access: CUSTOMER,
    body: createConversationSchema,
    success: created("{ conversation, messages[] }"),
    errors: [
      { status: 409, codes: ["CHAT_ALREADY_OPEN"] },
      { status: 422, codes: ["CHAT_VENUE_UNAVAILABLE"] },
      { status: 429, codes: ["CHAT_DAILY_LIMIT"] },
    ],
  },
  {
    method: "get",
    path: "/api/chat/conversations",
    tag: "Chat",
    summary: "Cuộc đã kết thúc trong 30 ngày (phân trang con trỏ, 20 cuộc / lần)",
    access: CUSTOMER,
    query: customerHistoryQuerySchema,
    success: ok("Danh sách cuộc + meta.nextCursor"),
  },
  {
    method: "get",
    path: "/api/chat/conversations/{id}",
    tag: "Chat",
    summary: "Chi tiết cuộc của mình (cụm, giờ trực, onDuty, mốc đọc)",
    access: CUSTOMER,
    params: chatIdParamSchema,
    success: ok("ConversationDto"),
    errors: [{ status: 404, codes: ["CHAT_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/chat/conversations/{id}/messages",
    tag: "Chat",
    summary: "Tin của cuộc, ?before=<id>, 30 tin / lần (tối đa 50)",
    access: CUSTOMER,
    params: chatIdParamSchema,
    query: messagesQuerySchema,
    success: ok("MessageDto[] (cũ → mới) + meta { hasMore, nextBefore }"),
    errors: [{ status: 404, codes: ["CHAT_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/chat/conversations/{id}/messages",
    tag: "Chat",
    summary: "Gửi tin (idempotent theo clientMsgId: gửi lại trả 200 tin cũ)",
    access: CUSTOMER,
    params: chatIdParamSchema,
    body: sendMessageSchema,
    success: created("MessageDto (200 khi gửi lại cùng clientMsgId)"),
    errors: [
      { status: 404, codes: ["CHAT_NOT_FOUND"] },
      { status: 409, codes: ["CHAT_CLOSED"] },
    ],
  },
  {
    method: "post",
    path: "/api/chat/conversations/{id}/read",
    tag: "Chat",
    summary: "Đánh dấu đã đọc tới tin upToId (mốc chỉ tăng)",
    access: CUSTOMER,
    params: chatIdParamSchema,
    body: readSchema,
    success: noContent("Đã ghi mốc đọc"),
    errors: [{ status: 404, codes: ["CHAT_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/chat/conversations/{id}/typing",
    tag: "Chat",
    summary: "Báo đang gõ (không ghi DB)",
    access: CUSTOMER,
    params: chatIdParamSchema,
    success: noContent("Đã phát sự kiện typing"),
    errors: [
      { status: 404, codes: ["CHAT_NOT_FOUND"] },
      { status: 409, codes: ["CHAT_CLOSED"] },
    ],
  },
  {
    method: "post",
    path: "/api/chat/conversations/{id}/close",
    tag: "Chat",
    summary: "Kết thúc cuộc",
    access: CUSTOMER,
    params: chatIdParamSchema,
    success: ok("ConversationDto sau khi kết thúc"),
    errors: [
      { status: 404, codes: ["CHAT_NOT_FOUND"] },
      { status: 409, codes: ["CHAT_CLOSED"] },
    ],
  },

  // ----- Hộp thư nhân viên (live-chat) -----
  {
    method: "get",
    path: "/api/staff/inbox/conversations",
    tag: "Hộp thư",
    summary: "Hộp thư: ?status=OPEN|CLOSED&venueId=&page= (20 cuộc / trang, theo cụm được gán)",
    access: STAFF_OR_ADMIN,
    query: inboxQuerySchema,
    success: ok("Danh sách cuộc (khách, tin cuối 80 ký tự, unread) + meta phân trang"),
  },
  {
    method: "get",
    path: "/api/staff/inbox/unread",
    tag: "Hộp thư",
    summary: "Số CUỘC đang mở có tin khách chưa đọc (huy hiệu Hộp thư)",
    access: STAFF_OR_ADMIN,
    success: ok("{ conversations }"),
  },
  {
    method: "get",
    path: "/api/staff/inbox/conversations/{id}",
    tag: "Hộp thư",
    summary: "Chi tiết cuộc kèm khách (họ tên, SĐT) và venue.slug",
    access: STAFF_OR_ADMIN,
    params: chatIdParamSchema,
    success: ok("ConversationDto + customer"),
    errors: [{ status: 404, codes: ["CHAT_NOT_FOUND"] }],
  },
  {
    method: "get",
    path: "/api/staff/inbox/conversations/{id}/messages",
    tag: "Hộp thư",
    summary: "Tin của cuộc (như phía khách, sender có id)",
    access: STAFF_OR_ADMIN,
    params: chatIdParamSchema,
    query: messagesQuerySchema,
    success: ok("MessageDto[] + meta { hasMore, nextBefore }"),
    errors: [{ status: 404, codes: ["CHAT_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/staff/inbox/conversations/{id}/messages",
    tag: "Hộp thư",
    summary: "Nhân viên / Quản lý gửi tin",
    access: STAFF_OR_ADMIN,
    params: chatIdParamSchema,
    body: sendMessageSchema,
    success: created("MessageDto (200 khi gửi lại cùng clientMsgId)"),
    errors: [
      { status: 404, codes: ["CHAT_NOT_FOUND"] },
      { status: 409, codes: ["CHAT_CLOSED"] },
    ],
  },
  {
    method: "post",
    path: "/api/staff/inbox/conversations/{id}/read",
    tag: "Hộp thư",
    summary: "Đã xem tới tin upToId (phía nhân viên chung một mốc)",
    access: STAFF_OR_ADMIN,
    params: chatIdParamSchema,
    body: readSchema,
    success: noContent("Đã ghi mốc đọc"),
    errors: [{ status: 404, codes: ["CHAT_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/staff/inbox/conversations/{id}/typing",
    tag: "Hộp thư",
    summary: "Báo đang gõ (không ghi DB)",
    access: STAFF_OR_ADMIN,
    params: chatIdParamSchema,
    success: noContent("Đã phát sự kiện typing"),
    errors: [
      { status: 404, codes: ["CHAT_NOT_FOUND"] },
      { status: 409, codes: ["CHAT_CLOSED"] },
    ],
  },
  {
    method: "post",
    path: "/api/staff/inbox/conversations/{id}/close",
    tag: "Hộp thư",
    summary: "Kết thúc cuộc",
    access: STAFF_OR_ADMIN,
    params: chatIdParamSchema,
    success: ok("ConversationDto sau khi kết thúc"),
    errors: [
      { status: 404, codes: ["CHAT_NOT_FOUND"] },
      { status: 409, codes: ["CHAT_CLOSED"] },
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
    success: ok(
      "Danh sách cụm + meta. coverImage / gallery: key ảnh mẫu (chuỗi) hoặc ảnh tải lên { mediaId, url, width, height, alt }",
    ),
  },
  {
    method: "post",
    path: "/api/admin/venues",
    tag: "Quản trị – sân",
    summary: "Tạo cụm sân",
    access: ADMIN,
    body: createVenueSchema,
    success: created(
      "Cụm vừa tạo. coverImage / gallery nhận key ảnh mẫu hoặc { mediaId, alt? } (ảnh phải do chính người gọi tải lên và chưa gắn); sai → 400 BAD_REQUEST (details field coverImage / gallery), không tạo cụm",
    ),
    errors: [{ status: 409, codes: ["SLUG_TAKEN"] }],
  },
  {
    method: "get",
    path: "/api/admin/venues/{id}",
    tag: "Quản trị – sân",
    summary: "Chi tiết cụm sân và sân con",
    access: ADMIN,
    params: commonIdParam,
    success: ok(
      "Chi tiết cụm. coverImage / gallery: key ảnh mẫu (chuỗi) hoặc ảnh tải lên { mediaId, url, width, height, alt }",
    ),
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
    success: ok(
      "Cụm sau khi sửa. coverImage / gallery nhận key ảnh mẫu hoặc { mediaId, alt? }, thứ tự bộ ảnh là thứ tự hiển thị; ảnh không còn trong danh sách được gỡ (dọn sau 24 giờ, gắn lại được trong thời gian đó); ảnh không hợp lệ → 400 BAD_REQUEST (details field coverImage / gallery), không đổi gì",
    ),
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
    summary: "Chi tiết đơn (kèm moves[] và statusEvents[]: lịch sử huỷ / hoàn tác / check-in)",
    access: ADMIN,
    params: commonIdParam,
    success: ok("Chi tiết đơn"),
    errors: [{ status: 404, codes: ["NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/bookings/{id}/cancel",
    tag: "Quản trị – đơn",
    summary:
      "Huỷ đơn thay khách (bắt buộc lý do); trả undo { eventId, undoUntil }; email báo khách gửi sau 45 giây",
    access: ADMIN,
    params: commonIdParam,
    body: cancelBodySchema,
    success: ok("Chi tiết đơn sau khi huỷ (có statusEvents) + undo { eventId, undoUntil }"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_ALREADY_CANCELLED"] },
      { status: 422, codes: ["BOOKING_NOT_CANCELLABLE"] },
      BUSY,
    ],
  },
  // ux-power (ADR-0022): hoàn tác huỷ hộ
  {
    method: "post",
    path: "/api/admin/bookings/{id}/cancel/undo",
    tag: "Quản trị – đơn",
    summary:
      "Hoàn tác huỷ hộ (trong 30 giây, đúng Quản lý huỷ; kiểm trùng giờ, không kiểm hạn mức của khách)",
    access: ADMIN,
    params: commonIdParam,
    body: undoEventBodySchema,
    success: ok("Chi tiết đơn sau khi khôi phục (trạng thái trước khi huỷ, giá cũ)"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_CONFLICT"] },
      { status: 422, codes: ["UNDO_NOT_AVAILABLE"] },
      BUSY,
    ],
  },
  // admin-calendar-dnd: dời đơn, hoàn tác, xem lựa chọn dời (ADR-0021)
  {
    method: "get",
    path: "/api/admin/bookings/{id}/move-options",
    tag: "Quản trị – đơn",
    summary: "Giờ trống và giá mới để dời đơn (sân cùng cụm, cùng môn)",
    access: ADMIN,
    params: commonIdParam,
    query: moveOptionsQuerySchema,
    success: ok("Sân, giờ bắt đầu mốc 30 phút, tình trạng và giá"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 422, codes: ["BOOKING_NOT_MOVABLE", "OUT_OF_MOVE_WINDOW"] },
    ],
  },
  {
    method: "post",
    path: "/api/admin/bookings/{id}/move",
    tag: "Quản trị – đơn",
    summary: "Dời đơn sang sân / ngày / giờ khác (giữ thời lượng, tính lại giá)",
    access: ADMIN,
    params: commonIdParam,
    body: moveBookingBodySchema,
    success: ok("Đơn sau khi dời và { id, undoUntil } của lần dời"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_CHANGED", "BOOKING_CONFLICT", "PRICE_CHANGED"] },
      {
        status: 422,
        codes: [
          "BOOKING_NOT_MOVABLE",
          "NO_CHANGE",
          "COURT_NOT_IN_VENUE",
          "SPORT_MISMATCH",
          "COURT_UNAVAILABLE",
          "PAST_TIME",
          "OUT_OF_MOVE_WINDOW",
          "OUTSIDE_OPENING_HOURS",
          "NO_PRICE_RULE",
        ],
      },
      BUSY,
    ],
  },
  {
    method: "post",
    path: "/api/admin/bookings/{id}/move/undo",
    tag: "Quản trị – đơn",
    summary: "Hoàn tác lần dời gần nhất (trong 30 giây, đúng người dời)",
    access: ADMIN,
    params: commonIdParam,
    body: undoBodySchema,
    success: ok("Đơn sau khi hoàn tác (giá cũ)"),
    errors: [
      DEMO,
      { status: 404, codes: ["NOT_FOUND"] },
      { status: 409, codes: ["BOOKING_CONFLICT"] },
      { status: 422, codes: ["UNDO_NOT_AVAILABLE"] },
      BUSY,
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

  {
    method: "get",
    path: "/api/admin/exports/bookings",
    tag: "Quản trị – đơn",
    summary: "Xuất báo cáo Excel (.xlsx, 6 sheet) theo bộ lọc đơn",
    access: ADMIN,
    query: exportQuerySchema,
    success: ok(
      "File .xlsx tải về (Content-Disposition: attachment; Cache-Control: no-store), phát trực tiếp theo lô. 6 sheet: Thông tin, Doanh thu theo ngày / cụm / môn, Lấp đầy theo khung giờ, Danh sách đơn. Khoảng ngày tối đa 92 ngày, tối đa 50.000 đơn. Tài khoản demo chỉ xuất dữ liệu mẫu. Lỗi sau khi đã gửi byte đầu: kết nối bị ngắt (file không mở được), không có JSON lỗi.",
    ),
    successContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    errors: [
      { status: 404, codes: ["VENUE_NOT_FOUND"] },
      { status: 422, codes: ["EXPORT_TOO_LARGE"] },
      { status: 429, codes: ["EXPORT_IN_PROGRESS"] },
      BUSY,
    ],
  },

  // ----- Quản trị: nhập Excel -----
  {
    method: "get",
    path: "/api/admin/imports/venues/{venueId}/template",
    tag: "Quản trị – nhập Excel",
    summary: "Tải file mẫu nhập sân con và bảng giá (điền sẵn dữ liệu của cụm)",
    access: ADMIN,
    params: venueParamSchema,
    success: ok(
      "File .xlsx (mau-nhap_<slug>.xlsx; Content-Disposition: attachment; Cache-Control: no-store, no-transform) gồm 3 sheet: Hướng dẫn, Sân con, Bảng giá. Cụm chưa có sân con có thêm một dòng ví dụ cần xoá trước khi nhập. Tài khoản demo tải được.",
    ),
    successContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/imports/venues/{venueId}/preview",
    tag: "Quản trị – nhập Excel",
    summary: "Xem trước nhập Excel (KHÔNG ghi dữ liệu)",
    access: ADMIN,
    params: venueParamSchema,
    binaryBody: {
      description:
        "Byte của file .xlsx, Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, tối đa 1 MB. Không dùng multipart.",
    },
    success: ok(
      "{ data: { previewId | null, expiresAt | null, venue, summary, courts, errors, errorsTruncated, warnings, readOnly } }. readOnly = true khi người gọi là tài khoản demo (cùng điều kiện với 403 DEMO_ACCOUNT_READONLY của xác nhận), có cả khi file có lỗi dòng. Lỗi dòng vẫn trả 200 (previewId null, errors liệt kê tới 500 lỗi). previewId dùng một lần, hết hạn sau 30 phút, mỗi tài khoản giữ bản mới nhất. Quản lý demo xem trước được. 20 lần / 15 phút / tài khoản chung với xác nhận; 1 file đọc cùng lúc / tài khoản, 2 trên toàn hệ thống.",
    ),
    errors: [
      { status: 404, codes: ["VENUE_NOT_FOUND"] },
      { status: 413, codes: ["IMPORT_FILE_TOO_LARGE"] },
      { status: 415, codes: ["IMPORT_NOT_XLSX"] },
      {
        status: 422,
        codes: [
          "IMPORT_UNREADABLE",
          "IMPORT_TEMPLATE_MISMATCH",
          "IMPORT_TOO_MANY_ROWS",
          "IMPORT_EMPTY",
        ],
      },
      { status: 429, codes: ["IMPORT_IN_PROGRESS"] },
      BUSY,
    ],
  },
  {
    method: "post",
    path: "/api/admin/imports/confirm",
    tag: "Quản trị – nhập Excel",
    summary: "Xác nhận nhập từ bản xem trước (ghi trong một transaction)",
    access: ADMIN,
    body: confirmSchema,
    success: ok(
      "{ data: { venueId, courtsCreated, courtsReplaced, rulesWritten } }. Bản xem trước chỉ dùng được một lần; dữ liệu đổi sau lúc xem trước → 409 IMPORT_STALE (không ghi gì). Tài khoản demo bị chặn.",
    ),
    errors: [
      DEMO,
      { status: 404, codes: ["VENUE_NOT_FOUND"] },
      { status: 409, codes: ["IMPORT_STALE", "IMPORT_IN_PROGRESS"] },
      { status: 410, codes: ["IMPORT_PREVIEW_EXPIRED"] },
      BUSY,
    ],
  },

  // ----- Quản trị: tải ảnh lên (media-upload) -----
  {
    method: "get",
    path: "/api/admin/media/status",
    tag: "Quản trị – tải ảnh",
    summary: "Tải ảnh có dùng được không (chưa cấu hình / tài khoản demo) và giới hạn file",
    access: ADMIN,
    success: ok(
      '{ data: { uploadEnabled, reason: null | "DISABLED" | "DEMO_READONLY", limits: { maxBytes, minWidth, minHeight, maxSide, accept[] } } }. Không trả tên dịch vụ lưu ảnh hay khoá. Ảnh mẫu vẫn dùng được khi uploadEnabled = false.',
    ),
  },
  {
    method: "post",
    path: "/api/admin/media/venue-photos",
    tag: "Quản trị – tải ảnh",
    summary: "Tải 1 ảnh cụm sân (chưa gắn vào cụm)",
    access: ADMIN,
    multipartBody: {
      description:
        "multipart/form-data, đúng MỘT phần tên `file` (không có field chữ khác). Chỉ nhận JPEG, PNG, WebP tĩnh theo NỘI DUNG file (tên file và MIME client bị bỏ qua), tối đa 5 MB, 800×500 đến 6000×6000 px (sau khi xoay theo EXIF). Ảnh được mã hoá lại thành WebP, bỏ EXIF / GPS, cạnh dài ≤ 2560 px. Không nhận URL.",
      field: "file",
    },
    success: created(
      '{ data: { mediaId, url, width, height, bytes, format: "webp" } }. url là URL hiển thị đã có transform 16:10. Ảnh ở trạng thái chờ gắn; gắn vào cụm bằng { mediaId } trong coverImage / gallery của POST / PUT /api/admin/venues. Ảnh không được gắn bị dọn sau 24 giờ. 30 lần / 15 phút / tài khoản (kể cả lượt lỗi); 1 lần xử lý đồng thời / tài khoản, 2 toàn hệ thống. Tài khoản demo bị chặn.',
    ),
    errors: [
      DEMO,
      { status: 400, codes: ["MEDIA_FILE_REQUIRED"] },
      { status: 408, codes: ["MEDIA_UPLOAD_TIMEOUT"] },
      { status: 413, codes: ["MEDIA_FILE_TOO_LARGE"] },
      { status: 415, codes: ["MEDIA_UNSUPPORTED_TYPE"] },
      { status: 422, codes: ["MEDIA_DIMENSIONS_TOO_LARGE", "MEDIA_DIMENSIONS_TOO_SMALL"] },
      { status: 429, codes: ["MEDIA_UPLOAD_IN_PROGRESS"] },
      { status: 502, codes: ["MEDIA_STORAGE_FAILED"] },
      { status: 503, codes: ["MEDIA_DISABLED", "SERVER_BUSY"] },
    ],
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

  // ----- Quản trị: thống kê, chi phí (admin-analytics) -----
  {
    method: "get",
    path: "/api/admin/analytics/summary",
    tag: "Quản trị – thống kê",
    summary: "Chỉ số kỳ này và kỳ trước: doanh thu, đơn, giờ, huỷ, chi phí, lợi nhuận, biên",
    access: ADMIN,
    query: analyticsRangeQuerySchema,
    success: ok(
      "{ data: { from, to, days, includesFuture, previous | null, revenue, bookings, soldMinutes, averageOrder, cancellation, cost | null, profit | null, margin | null } }. Tiền là chuỗi số nguyên (có thể có dấu -). cost / profit / margin là null khi lọc môn (chi phí nhập theo cụm). cost.byCategory và cost.notices (cụm – tháng chưa nhập chi phí). Trần đồng thời A1–A5 (khoá riêng, tách khỏi xuất Excel): mỗi tài khoản tối đa 6 request đang chạy → 429 TOO_MANY_REQUESTS; toàn hệ thống tối đa 6 → 503 SERVER_BUSY (cả hai thử lại sau giây lát). Kỳ trước suy ra từ hình dạng khoảng ngày (trọn tháng → tháng trước, trọn năm → năm trước, còn lại cùng số ngày liền trước).",
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND", "SPORT_NOT_FOUND"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/admin/analytics/timeseries",
    tag: "Quản trị – thống kê",
    summary: "Doanh thu, chi phí, lợi nhuận theo ngày / tuần / tháng",
    access: ADMIN,
    query: analyticsTimeseriesQuerySchema,
    success: ok(
      "{ data: { group, previous | null, points: [{ key, from, to, partial, count, minutes, revenue, cost | null, profit | null, previousRevenue | null }], totals } }. Mọi điểm đều có mặt (điểm không có đơn ghi 0); totals bằng /summary. group thiếu → tự chọn theo số ngày (≤ 31 ngày, 32–92 tuần, > 92 tháng); group = day chỉ cho khoảng ≤ 92 ngày.",
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND", "SPORT_NOT_FOUND"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/admin/analytics/breakdown",
    tag: "Quản trị – thống kê",
    summary: "Doanh thu theo cụm, theo môn, theo sân con (top 10 + Khác)",
    access: ADMIN,
    query: analyticsRangeQuerySchema,
    success: ok(
      "{ data: { total, venues, sports, courts, otherCourts | null } }. Chỉ trả mục có doanh thu > 0; Σ mỗi danh sách (gồm Khác) = total = doanh thu của /summary.",
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND", "SPORT_NOT_FOUND"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/admin/analytics/occupancy",
    tag: "Quản trị – thống kê",
    summary: "Tỷ lệ lấp đầy của kỳ và bảng nhiệt thứ × khung giờ",
    access: ADMIN,
    query: analyticsRangeQuerySchema,
    success: ok(
      "{ data: { hasActiveCourts, activeCourtCount, rate | null, previousRate | null, diffPoints | null, hours, days: [{ dayOfWeek, dayCount, cells: [{ hour, bookedMinutes, capacityMinutes, rate | null }] }] } }. Hàng Thứ Hai … Chủ Nhật; rate null = Đóng cửa; dayCount = 0 = không có ngày nào của thứ đó trong kỳ.",
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND", "SPORT_NOT_FOUND"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/admin/analytics/customers",
    tag: "Quản trị – thống kê",
    summary: "Khách mới / khách quay lại theo điểm và cả kỳ",
    access: ADMIN,
    query: analyticsGroupedQuerySchema,
    success: ok(
      "{ data: { group, points: [{ key, from, to, partial, newCustomers, returningCustomers }], totals: { newCustomers, returningCustomers } } }. Chỉ có số đếm, không trả tên hay mã khách. group là độ chia đã chọn (tự chọn theo số ngày khi không gửi).",
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND", "SPORT_NOT_FOUND"] }, BUSY],
  },
  {
    method: "get",
    path: "/api/admin/analytics/export",
    tag: "Quản trị – thống kê",
    summary: "Xuất thống kê ra Excel (.xlsx, 4 sheet)",
    access: ADMIN,
    query: analyticsExportQuerySchema,
    success: ok(
      "File .xlsx thong-ke_<slug cụm|tat-ca>_<from>_<to>.xlsx (Content-Disposition: attachment; Cache-Control: no-store), 4 sheet: Thông tin, Chỉ số (có Tỷ lệ lấp đầy), Theo thời gian (độ chia Ngày ghi ô ngày), Chi phí. Số khớp /summary và /timeseries cùng bộ lọc (một snapshot REPEATABLE READ). Dùng chung giới hạn 10 lượt / 15 phút / tài khoản và khoá 1 file / tài khoản (2 file toàn hệ thống) với /api/admin/exports/bookings. Tham số lạ → 400.",
    ),
    successContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    errors: [
      { status: 404, codes: ["VENUE_NOT_FOUND", "SPORT_NOT_FOUND"] },
      { status: 429, codes: ["EXPORT_IN_PROGRESS"] },
      BUSY,
    ],
  },
  {
    method: "get",
    path: "/api/admin/expenses",
    tag: "Quản trị – thống kê",
    summary: "Khoản chi phí của một tháng, nhóm theo cụm sân",
    access: ADMIN,
    query: expenseListQuerySchema,
    success: ok(
      '{ data: { month, total, venues: [{ id, name, isActive, status: ENTERED | NO_EXPENSE | MISSING, total, items: [{ id, category, amount, note, version, updatedAt, updatedBy: { id, name } }] }] } }. Cụm ngừng chỉ hiện khi có khoản hoặc dấu "không có chi phí" trong tháng. Không trả email người sửa. Người xem là tài khoản demo: khoản do tài khoản ngoài seed tạo / sửa lần cuối có note "" và updatedBy.name "Quản lý".',
    ),
    errors: [{ status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/admin/expenses",
    tag: "Quản trị – thống kê",
    summary: 'Thêm khoản chi phí (tự bỏ đánh dấu "không có chi phí" của cụm – tháng)',
    access: ADMIN,
    body: createExpenseBodySchema,
    success: created("{ data: item } (version = 1)"),
    errors: [DEMO, { status: 404, codes: ["VENUE_NOT_FOUND"] }],
  },
  {
    method: "put",
    path: "/api/admin/expenses/no-expense",
    tag: "Quản trị – thống kê",
    summary: "Đánh dấu cụm – tháng không có chi phí (gọi lại vẫn 200)",
    access: ADMIN,
    body: noExpenseSchema,
    success: ok('{ data: { month, venueId, status: "NO_EXPENSE" } }'),
    errors: [
      DEMO,
      { status: 404, codes: ["VENUE_NOT_FOUND"] },
      { status: 409, codes: ["EXPENSE_MONTH_HAS_ITEMS"] },
    ],
  },
  {
    method: "delete",
    path: "/api/admin/expenses/no-expense",
    tag: "Quản trị – thống kê",
    summary: "Bỏ đánh dấu không có chi phí (gọi lại vẫn 204)",
    access: ADMIN,
    query: noExpenseSchema,
    success: noContent("Đã bỏ đánh dấu"),
    errors: [DEMO],
  },
  {
    method: "put",
    path: "/api/admin/expenses/{id}",
    tag: "Quản trị – thống kê",
    summary: "Sửa khoản chi phí (khoá lạc quan bằng version)",
    access: ADMIN,
    params: expenseIdParamSchema,
    body: updateExpenseBodySchema,
    success: ok("{ data: item } (version tăng 1)"),
    errors: [
      DEMO,
      { status: 404, codes: ["EXPENSE_NOT_FOUND"] },
      { status: 409, codes: ["EXPENSE_CHANGED"] },
    ],
  },
  {
    method: "delete",
    path: "/api/admin/expenses/{id}",
    tag: "Quản trị – thống kê",
    summary: "Xoá khoản chi phí (?version=)",
    access: ADMIN,
    params: expenseIdParamSchema,
    query: deleteExpenseQuerySchema,
    success: noContent("Đã xoá"),
    errors: [
      DEMO,
      { status: 404, codes: ["EXPENSE_NOT_FOUND"] },
      { status: 409, codes: ["EXPENSE_CHANGED"] },
    ],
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
  // ----- Thông báo trong web (notification-center, ADR-0042) -----
  {
    method: "get",
    path: "/api/notifications",
    tag: "Thông báo",
    summary:
      "Thông báo của tôi (mới nhất trước, phân trang con trỏ, giữ 30 ngày; Nhân viên chỉ thấy thông báo của cụm đang làm)",
    access: "auth",
    query: notificationListQuery,
    success: ok("{ data: { items: NotificationDto[], nextCursor: number | null } }"),
    errors: [],
  },
  {
    method: "get",
    path: "/api/notifications/unread-count",
    tag: "Thông báo",
    summary: "Số thông báo chưa đọc (số thật, web tự hiện 9+)",
    access: "auth",
    success: ok("{ data: { count: number } }"),
    errors: [],
  },
  {
    method: "patch",
    path: "/api/notifications/{id}/read",
    tag: "Thông báo",
    summary:
      "Đánh dấu một thông báo đã đọc (idempotent; 120 lần / phút / tài khoản, dùng chung với read-all)",
    access: "auth",
    params: notificationIdParams,
    body: notificationEmptyBody,
    success: ok("{ data: { id, readAt, unreadCount } }"),
    errors: [{ status: 404, codes: ["NOTIFICATION_NOT_FOUND"] }],
  },
  {
    method: "post",
    path: "/api/notifications/read-all",
    tag: "Thông báo",
    summary:
      "Đánh dấu tất cả đã đọc; upToId (id mới nhất web đang thấy) giữ nguyên thông báo tới sau đó",
    access: "auth",
    body: readAllBodySchema,
    success: ok("{ data: { updated, unreadCount } }"),
    errors: [],
  },
];
