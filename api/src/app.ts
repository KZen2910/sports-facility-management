import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { mountDocs } from "./docs/docs.routes";
import { createHttpLogger } from "./lib/httpLogger";
import { logger } from "./lib/logger";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { globalLimiter } from "./middlewares/rateLimit";
import {
  adminBookingRouter,
  adminCalendarRouter,
  adminRecurringRouter,
} from "./modules/admin-bookings/adminBookings.routes";
import { adminExportRouter } from "./modules/admin-exports/exports.routes";
import { adminMediaRouter } from "./modules/media/media.routes";
import { adminImportRouter } from "./modules/admin-imports/imports.routes";
import { adminDashboardRouter } from "./modules/admin-dashboard/dashboard.routes";
import { adminAnalyticsRouter } from "./modules/admin-analytics/analytics.routes";
import { adminExpenseRouter } from "./modules/admin-expenses/expenses.routes";
import { aiRouter } from "./modules/ai/ai.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { bookingRouter } from "./modules/bookings/booking.routes";
import {
  publicCourtRouter,
  publicSportRouter,
  publicVenueRouter,
  sitemapRouter,
} from "./modules/browse/browse.routes";
import { withSlotsIpLimit } from "./modules/browse/slots.rateLimit";
import { mcpRouter } from "./modules/mcp/mcp.routes";
import { withMcpIpLimit } from "./modules/mcp/mcp.rateLimit";
import { mcpTokensRouter } from "./modules/mcp/mcpTokens.routes";
import { adminCourtRouter } from "./modules/courts/court.routes";
import { adminPricingRouter } from "./modules/pricing/pricing.routes";
import { adminSportRouter } from "./modules/sports/sport.routes";
import { profileMediaRouter } from "./modules/me/me.media.routes";
import { meRouter } from "./modules/me/me.routes";
import { adminCustomerRouter, adminStaffRouter } from "./modules/people/people.routes";
import { recurringRouter } from "./modules/recurring/recurring.routes";
import { withSessionIpLimit } from "./modules/chat/chat.rateLimit";
import { chatRouter, inboxRouter } from "./modules/chat/chat.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { adminTaskRouter, staffTaskRouter } from "./modules/tasks/tasks.routes";
import { withQuickSearchIpLimit } from "./modules/quick-search/quickSearch.rateLimit";
import { quickSearchRouter } from "./modules/quick-search/quickSearch.routes";
import {
  adminSeasonalThemeRouter,
  publicSeasonalThemeRouter,
} from "./modules/seasonal-themes/seasonal-themes.routes";
import { staffRouter } from "./modules/staff/staff.routes";
import { adminVenueRouter } from "./modules/venues/venue.routes";

export const app = express();

app.disable("x-powered-by");
// Số lớp proxy được tin để lấy IP thật của client (rate limit theo IP). Mặc định 0.
app.set("trust proxy", env.TRUST_PROXY);
app.use(helmet());
// Log mỗi request (pino-http): không log body; cookie / authorization bị che (lib/logger.ts)
app.use(createHttpLogger(logger));
app.use(
  cors({
    origin: env.allowedOrigins, // chỉ các frontend của dự án được gọi API
    credentials: true, // cho phép gửi cookie đăng nhập
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// Giới hạn chung: 300 request / 15 phút / IP, trả JSON như các lỗi khác.
// Route đăng nhập, đăng ký có giới hạn chặt hơn (modules/auth/auth.rateLimit.ts).
// /api/chat và /api/staff/inbox có phiên hợp lệ: trần IP riêng 3000 (chat.rateLimit.ts).
// /api/staff có phiên hợp lệ: trần IP riêng 1500 / 15 phút thay mức chung, cộng 300 / 15 phút /
// tài khoản trong router (staff.rateLimit.ts, T1): nhân viên chung Wi-Fi tự làm mới lịch mỗi 60
// giây không làm cạn lượt của nhau, mà nhiều tài khoản từ một IP vẫn bị chặn tổng.
// Lưới giờ trống và luồng SSE của nó (GET /api/venues/:slug/availability[/stream]) có bộ đếm riêng,
// KHÔNG tính vào mức chung (slots.rateLimit.ts, design realtime-slots 2.3): xem lưới không làm cạn lượt
// của POST /api/bookings cùng IP. Đường dẫn khác giữ nguyên các nhánh bên trong.
// /api/quick-search có phiên hợp lệ: trần IP riêng 1500 / 15 phút (quickSearch.rateLimit.ts, TB-2).
// /api/mcp (MCP server, bước 25): trần IP riêng 1.500 / 15 phút thay mức chung (mcp.rateLimit.ts): người
// dùng connector Claude.ai đi ra từ chung dải IP của Anthropic; 60 / phút / token sẽ đụng mức chung 300.
app.use(
  "/api",
  withMcpIpLimit(withSlotsIpLimit(withQuickSearchIpLimit(withSessionIpLimit(globalLimiter)))),
);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Tài liệu API (Swagger UI + openapi.json): chỉ khi env.apiDocsEnabled (mặc định tắt khi production)
mountDocs(app, env.apiDocsEnabled);

app.use("/api/auth", authRouter);
// Trợ lý AI trong widget chat (ai-assistant, ADR-0023): status, ask (vãng lai hoặc khách), xác nhận / bỏ
// qua đề xuất (chỉ khách). Bot không có tool ghi; đặt / huỷ chỉ chạy khi bấm nút trên thẻ. no-store.
app.use("/api/ai", aiRouter);
app.use("/api/bookings", bookingRouter);
// Đặt định kỳ (recurring-booking): xem trước + đặt chuỗi, chỉ khách hàng; router tự chặn và no-store
app.use("/api/recurring-bookings", recurringRouter);
// Token MCP cá nhân gắn TRƯỚC /api/me (cùng lý do với /api/staff/tasks: gắn sau thì requireAuth chạy hai
// lần); router tự chặn bằng requireAuth, no-store, 10 lần tạo / thu hồi / giờ / tài khoản.
app.use("/api/me/mcp-tokens", mcpTokensRouter);
// Ảnh đại diện / ảnh bìa hồ sơ (account-tabs, ADR-0029): gắn TRƯỚC /api/me vì router /api/me chạy
// requireAuth cho mọi đường dẫn con; router tự chặn, no-store, chặn demo, 10 lần / 15 phút / tài khoản,
// dùng chung khoá "đang xử lý ảnh" với /api/admin/media.
app.use("/api/me/media", profileMediaRouter);
// Tài khoản của người đang đăng nhập (my-account): đơn của tôi, huỷ đơn, hồ sơ, đổi mật khẩu.
// Router tự chặn bằng requireAuth và đặt Cache-Control: no-store.
app.use("/api/me", meRouter);
// MCP server (bước 25, ADR-0024): POST /api/mcp, xác thực bằng token cá nhân (Bearer), KHÔNG dùng cookie.
// Công tắc MCP_ENABLED, kiểm Origin, GET / DELETE → 405; không trạng thái, chỉ trả JSON; no-store.
app.use("/api/mcp", mcpRouter);
// Việc của tôi (tasks, chỉ STAFF) gắn TRƯỚC staffRouter: staffRouter chạy requireAuth +
// requireRole(STAFF, ADMIN) cho mọi đường dẫn con của /api/staff – gắn sau thì requireAuth chạy hai
// lần và Quản lý lọt qua tầng đầu (design tasks 2.1). Tự hưởng trần IP riêng withStaffIpLimit.
app.use("/api/staff/tasks", staffTaskRouter);
// Chat với nhân viên (live-chat): khách /api/chat (kèm luồng SSE /api/chat/stream), nhân viên và
// Quản lý /api/staff/inbox. Hộp thư gắn TRƯỚC staffRouter (cùng lý do với /api/staff/tasks).
// Request có phiên hợp lệ dùng trần IP riêng 3000 / 15 phút (withSessionIpLimit).
app.use("/api/chat", chatRouter);
// Thông báo trong web (notification-center, ADR-0042): mọi vai trò, chỉ đọc / đánh dấu thông báo của chính mình
app.use("/api/notifications", notificationsRouter);
app.use("/api/staff/inbox", inboxRouter);
// Lịch sân hôm nay và check-in (staff-schedule): STAFF và ADMIN; router tự chặn và no-store,
// cụm được gán kiểm ở service (ADR-0011)
app.use("/api/staff", staffRouter);
// Tìm nhanh Ctrl+K (ux-power): ADMIN và STAFF, khách 403; router tự chặn, no-store, 60 / phút / tài khoản
app.use("/api/quick-search", quickSearchRouter);
// Quản trị: mỗi router tự chặn bằng requireAuth + requireRole(ADMIN)
app.use("/api/admin/venues", adminVenueRouter);
// Bảng giá gắn TRƯỚC adminCourtRouter: adminCourtRouter chạy requireAuth cho mọi đường dẫn con
// của /api/admin/courts, gắn sau thì requireAuth chạy hai lần (design pricing 2).
app.use("/api/admin/courts/:id/price-rules", adminPricingRouter);
app.use("/api/admin/courts", adminCourtRouter);
app.use("/api/admin/sports", adminSportRouter);
// Quản lý đơn, huỷ hộ, lịch tổng (admin-bookings): 3 router, mỗi router tự chặn ADMIN và no-store
app.use("/api/admin/bookings", adminBookingRouter);
app.use("/api/admin/recurring-bookings", adminRecurringRouter);
app.use("/api/admin/calendar", adminCalendarRouter);
// Trang tổng quan (admin-dashboard): 4 API chỉ đọc, router tự chặn ADMIN và no-store
app.use("/api/admin/dashboard", adminDashboardRouter);
// Trang thống kê (admin-analytics): 5 API đọc + 1 API xuất Excel (dùng chung limiter / khoá với exports,
// TQ-4) và chi phí theo cụm – tháng (6 route, route ghi chặn tài khoản demo); router tự chặn ADMIN và no-store
app.use("/api/admin/analytics", adminAnalyticsRouter);
app.use("/api/admin/expenses", adminExpenseRouter);
// Xuất báo cáo Excel (excel-export): 1 API chỉ đọc trả file .xlsx dạng stream, router tự chặn ADMIN,
// no-store, rate limit 10 / 15 phút / tài khoản + khoá 1 file đang tạo / tài khoản (ADR-0019)
app.use("/api/admin/exports", adminExportRouter);
// Nhập sân con và bảng giá từ Excel (excel-import): template, xem trước (không ghi), xác nhận (1 transaction);
// router tự chặn ADMIN, no-store, 20 lần / 15 phút / tài khoản, khoá đọc 1 / tài khoản và 2 toàn hệ thống (ADR-0020)
app.use("/api/admin/imports", adminImportRouter);
// Tải ảnh lên (media-upload, ADR-0028): GET /status, POST /venue-photos (multipart, 1 file ≤ 5 MB, ảnh được
// mã hoá lại thành WebP); router tự chặn ADMIN, no-store, chặn demo, 30 lần / 15 phút / tài khoản, khoá
// 1 / tài khoản và 2 toàn hệ thống. Gắn TRƯỚC /api/admin/venues không cần: đường dẫn khác tiền tố.
app.use("/api/admin/media", adminMediaRouter);
// Nhân viên, khách hàng (people): 2 router, mỗi router tự chặn ADMIN và no-store; route ghi chặn
// Quản lý demo và có bộ đếm ghi chung 30 / 15 phút / tài khoản. Không phải /api/staff (lịch nhân viên).
app.use("/api/admin/staff", adminStaffRouter);
app.use("/api/admin/customers", adminCustomerRouter);
// Bảng công việc Kanban (tasks): chỉ ADMIN, no-store; mọi lệnh ghi xếp hàng ở khoá task_boards
// (ADR-0013), bộ đếm ghi 120 / 15 phút / tài khoản chung với /api/staff/tasks
app.use("/api/admin/tasks", adminTaskRouter);
// Chủ đề theo mùa (seasonal-themes, ADR-0025): GET + PUT chỉ ADMIN, no-store; PUT chặn Quản lý demo
app.use("/api/admin/seasonal-themes", adminSeasonalThemeRouter);
// Tra cứu công khai (venue-browse): chỉ GET, không cần đăng nhập. Tiền tố khác /api/admin/*.
app.use("/api/sports", publicSportRouter);
// Cấu hình chủ đề đang có hiệu lực: công khai, không đọc cookie, cache 60 giây (seasonal-themes)
app.use("/api/seasonal-themes", publicSeasonalThemeRouter);
app.use("/api/venues", publicVenueRouter);
// Ngữ cảnh trang đặt sân (booking 2.5): công khai, chỉ GET
app.use("/api/courts", publicCourtRouter);
app.use("/api/sitemap", sitemapRouter);

app.use(notFoundHandler);
app.use(errorHandler);
