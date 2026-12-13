import { Prisma } from "../../../generated/prisma/client";
import {
  formatDate,
  formatDateTimeVn,
  formatRecurrence,
  formatSlot,
  formatVnd,
  formatWeekdayDate,
} from "../../../lib/vnFormat";
import {
  type Block,
  type EmailContent,
  type Link,
  type RenderedEmail,
  renderContent,
} from "./layout";
import { EMAIL_GROUP_OF, OPT_OUT_NOTE, isOptionalGroup } from "../emailGroups";
import type { EmailKind } from "../events";
import type {
  BookingInfo,
  EmailData,
  QrEntry,
  Recipient,
  SeriesInfo,
  SeriesPosition,
  SessionInfo,
} from "./types";

// Tám hàm dựng email (design email 3.1, 3.2; requirements BR-06, BR-07, BR-08).
// - TIÊU ĐỀ chỉ gồm chữ cố định + số (mã đơn, số buổi, ngày): không tên khách / cụm / lý do → không
//   chèn được header (BR-07, BR-09).
// - Link = WEB_URL (đã bỏ "/" cuối ở envSchema) + đường dẫn cố định; không tham số, không token.
// - Dữ liệu người dùng nhập (tên khách, cụm, sân, địa chỉ, lý do) chỉ vào thân thư; HTML escape ở
//   layout (html``); ký tự điều khiển (CR / LF …) đổi thành khoảng trắng ở cả HTML lẫn text.
// - Tiền lấy từ totalPrice đã lưu (Decimal), tổng chuỗi cộng bằng Prisma.Decimal.

export type RenderContext = { webUrl: string; qr?: readonly QrEntry[] };

// Bảng liệt kê tối đa 50 dòng; dư thì thêm dòng "và m đơn khác" (BR-07)
export const TABLE_LIMIT = 50;
const CONTACT_VENUE = "Vui lòng liên hệ sân để được hỗ trợ.";

// Ký tự điều khiển (mã < 32 như CR / LF / tab, và 127) → khoảng trắng: tên / lý do sửa tay trong DB
// không làm vỡ dòng của bản text. Duyệt mã ký tự (regex \x00-\x1f bị no-control-regex chặn).
const clean = (value: string): string =>
  Array.from(value, (c) => {
    const code = c.charCodeAt(0);
    return code < 32 || code === 127 ? " " : c;
  }).join("");

const myBookingsLink = (ctx: RenderContext): Link => ({
  label: "Xem đơn của tôi",
  href: `${ctx.webUrl}/account/bookings`,
});
const venuesLink = (ctx: RenderContext): Link => ({
  label: "Đặt sân khác",
  href: `${ctx.webUrl}/venues`,
});

const linksBlock = (links: Link[]): Block[] => (links.length > 0 ? [{ type: "links", links }] : []);

const bookingRows = (b: BookingInfo): Block => ({
  type: "info",
  rows: [
    ["Mã đơn", `#${b.id}`],
    ["Cụm sân", clean(b.venueName)],
    ["Địa chỉ", clean(b.venueAddress)],
    ["Sân", clean(b.courtName)],
    ["Môn", clean(b.sportName)],
    ["Thời gian", formatSlot(b.startAt, b.endAt)],
    ["Giá", formatVnd(b.totalPrice)],
  ],
});

const seriesRows = (s: SeriesInfo): Block => ({
  type: "info",
  rows: [
    ["Cụm sân", clean(s.venueName)],
    ["Địa chỉ", clean(s.venueAddress)],
    ["Sân", clean(s.courtName)],
    ["Môn", clean(s.sportName)],
    ["Lịch", formatRecurrence(s.dayOfWeek, s.startTime, s.endTime)],
  ],
});

const QR_TITLE = "Mã QR check-in – đưa cho nhân viên khi tới sân";

// Khối QR (bỏ khi không có ảnh nào, vd. lỗi tạo ảnh – thư vẫn gửi)
const qrBlock = (ctx: RenderContext, labelOf: (bookingId: number) => string | null): Block[] => {
  const items = (ctx.qr ?? []).flatMap((e) => {
    const label = labelOf(e.bookingId);
    return label === null ? [] : [{ cid: e.cid, label, code: e.code }];
  });
  return items.length > 0 ? [{ type: "qr", title: QR_TITLE, items }] : [];
};

const byStart = <T extends { startAt: Date; id: number }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id - b.id);

// Bảng có giới hạn 50 dòng, sắp theo startAt
const cappedTable = <T extends { startAt: Date; id: number }>(
  head: string[],
  items: readonly T[],
  row: (item: T) => string[],
): Block => {
  const sorted = byStart(items);
  const shown = sorted.slice(0, TABLE_LIMIT);
  const rest = sorted.length - shown.length;
  return {
    type: "table",
    head,
    rows: shown.map(row),
    ...(rest > 0 ? { more: `và ${rest} đơn khác – vui lòng liên hệ sân` } : {}),
  };
};

const sessionTable = (sessions: readonly SessionInfo[]): Block =>
  cappedTable(["Buổi", "Ngày giờ", "Mã đơn", "Giá"], sessions, (s) => [
    `Buổi ${s.k}/${s.n}`,
    formatSlot(s.startAt, s.endAt),
    `#${s.id}`,
    formatVnd(s.totalPrice),
  ]);

const positionLine = (position: SeriesPosition | null): Block[] =>
  position ? [{ type: "p", text: `Buổi ${position.k}/${position.n} của lịch định kỳ` }] : [];

const reasonLine = (reason: string): Block => ({ type: "p", text: `Lý do: ${clean(reason)}` });

const contactLine = (place: { venueName: string; venueAddress: string }): Block => ({
  type: "p",
  text: `Mọi thắc mắc vui lòng liên hệ sân ${clean(place.venueName)} – ${clean(place.venueAddress)}`,
});

// Thư báo huỷ của sân: khách đã ngừng (không đăng nhập được) → KHÔNG link nào, chỉ "Vui lòng liên
// hệ sân" (Q-QA-04, điều chỉnh PM 2026-11-25 – giống sự kiện 7)
const adminCancelLinks = (recipient: Recipient, ctx: RenderContext): Block[] =>
  recipient.isActive
    ? linksBlock([myBookingsLink(ctx), venuesLink(ctx)])
    : [{ type: "p", text: CONTACT_VENUE }];

// Lời chào cố định "Chào bạn," (layout.ts) – không chèn họ tên (M-2): đăng ký không xác minh email,
// người lạ đặt tên tài khoản là đoạn quảng cáo / lừa đảo rồi dùng email người khác thì thư (gửi từ
// tên miền của sân) mang nội dung đó tới nạn nhân.
// Dòng hướng dẫn tắt email ở chân thư của nhóm tắt được (BR-14): suy từ bảng nhóm, không liệt kê tay
export const footerNoteOf = (kind: EmailKind): string | undefined =>
  isOptionalGroup(EMAIL_GROUP_OF[kind]) ? OPT_OUT_NOTE : undefined;

const content = (subject: string, heading: string, blocks: Block[]): EmailContent => ({
  subject,
  heading,
  blocks,
});

// ----- 1. Đặt một lần thành công -----
export const renderBookingConfirmed = (
  data: Extract<EmailData, { kind: "BOOKING_CONFIRMED" }>,
  ctx: RenderContext,
): RenderedEmail => {
  const { booking } = data;
  const deadline = new Date(booking.startAt.getTime() - 24 * 60 * 60 * 1000);
  // Hạn huỷ ≤ lúc tạo đơn (đặt khi còn dưới 24 giờ) → không ghi hạn đã qua [Q-QA-02]. So với
  // createdAt để kết quả không phụ thuộc lúc thư được dựng / thử lại.
  const cancelNote =
    deadline.getTime() <= data.createdAt.getTime()
      ? "Đơn này không huỷ online được vì còn dưới 24 giờ"
      : `Hạn huỷ online: trước ${formatDateTimeVn(deadline)}`;
  return renderContent(
    content(
      `Xác nhận đặt sân – Đơn #${booking.id} – ${formatDate(booking.startAt)}`,
      "Đặt sân thành công",
      [
        { type: "p", text: "Đơn đặt sân của bạn đã được xác nhận." },
        bookingRows(booking),
        ...qrBlock(ctx, (id) => (id === booking.id ? `Đơn #${booking.id}` : null)),
        { type: "p", text: "Thanh toán tại sân" },
        { type: "p", text: cancelNote },
        ...linksBlock([myBookingsLink(ctx)]),
      ],
    ),
    footerNoteOf(data.kind),
  );
};

// ----- 2. Đặt chuỗi thành công -----
export const renderSeriesConfirmed = (
  data: Extract<EmailData, { kind: "SERIES_CONFIRMED" }>,
  ctx: RenderContext,
): RenderedEmail => {
  const sessions = byStart(data.sessions);
  const first = sessions[0];
  const total = sessions.reduce(
    (sum, s) => sum.add(new Prisma.Decimal(s.totalPrice.toString())),
    new Prisma.Decimal(0),
  );
  return renderContent(
    content(
      `Xác nhận đặt sân định kỳ – ${sessions.length} buổi từ ${first ? formatDate(first.startAt) : ""}`,
      "Đặt sân định kỳ thành công",
      [
        { type: "p", text: `Lịch định kỳ ${sessions.length} buổi của bạn đã được xác nhận.` },
        seriesRows(data.series),
        sessionTable(sessions),
        ...qrBlock(ctx, (id) => {
          const s = sessions.find((x) => x.id === id);
          return s ? `Buổi ${s.k}/${s.n} – ${formatSlot(s.startAt, s.endAt)} – #${s.id}` : null;
        }),
        { type: "info", rows: [["Tổng tiền", formatVnd(total)]] },
        { type: "p", text: "Thanh toán tại sân, theo từng buổi" },
        ...linksBlock([myBookingsLink(ctx)]),
      ],
    ),
    footerNoteOf(data.kind),
  );
};

// ----- 3. Khách huỷ một đơn / một buổi -----
export const renderBookingCancelledByCustomer = (
  data: Extract<EmailData, { kind: "BOOKING_CANCELLED_BY_CUSTOMER" }>,
  ctx: RenderContext,
): RenderedEmail =>
  renderContent(
    content(`Đã huỷ đơn #${data.booking.id}`, "Đã huỷ đơn đặt sân", [
      { type: "p", text: "Bạn đã huỷ đơn đặt sân dưới đây." },
      ...positionLine(data.position),
      bookingRows(data.booking),
      { type: "p", text: `Huỷ lúc ${formatDateTimeVn(data.cancelledAt)}` },
      { type: "p", text: "Không phát sinh phí" },
      ...linksBlock([venuesLink(ctx)]),
    ]),
    footerNoteOf(data.kind),
  );

// ----- 4. Khách huỷ cả chuỗi -----
export const renderSeriesCancelledByCustomer = (
  data: Extract<EmailData, { kind: "SERIES_CANCELLED_BY_CUSTOMER" }>,
  ctx: RenderContext,
): RenderedEmail => {
  const kept = [...data.kept].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  return renderContent(
    content(`Đã huỷ ${data.sessions.length} buổi của lịch định kỳ`, "Đã huỷ lịch định kỳ", [
      { type: "p", text: `Bạn đã huỷ ${data.sessions.length} buổi của lịch định kỳ dưới đây.` },
      seriesRows(data.series),
      sessionTable(data.sessions),
      ...kept.map((k): Block => ({
        type: "p",
        text: `Buổi ${formatWeekdayDate(k.startAt)} vẫn giữ vì còn dưới 24 giờ`,
      })),
      { type: "p", text: `Huỷ lúc ${formatDateTimeVn(data.cancelledAt)}` },
      { type: "p", text: "Không phát sinh phí" },
      ...linksBlock([myBookingsLink(ctx), venuesLink(ctx)]),
    ]),
    footerNoteOf(data.kind),
  );
};

// ----- 5. Quản lý huỷ hộ một đơn -----
export const renderBookingCancelledByAdmin = (
  data: Extract<EmailData, { kind: "BOOKING_CANCELLED_BY_ADMIN" }>,
  ctx: RenderContext,
): RenderedEmail =>
  renderContent(
    content(`Sân đã huỷ đơn #${data.booking.id} của bạn`, "Sân đã huỷ đơn của bạn", [
      { type: "p", text: "Rất tiếc, sân đã huỷ đơn đặt sân dưới đây của bạn." },
      ...positionLine(data.position),
      bookingRows(data.booking),
      reasonLine(data.reason),
      contactLine(data.booking),
      ...adminCancelLinks(data.recipient, ctx),
    ]),
    footerNoteOf(data.kind),
  );

// ----- 6. Quản lý huỷ phần còn lại của chuỗi -----
export const renderSeriesCancelledByAdmin = (
  data: Extract<EmailData, { kind: "SERIES_CANCELLED_BY_ADMIN" }>,
  ctx: RenderContext,
): RenderedEmail =>
  renderContent(
    content(
      `Sân đã huỷ ${data.sessions.length} buổi định kỳ của bạn`,
      "Sân đã huỷ lịch định kỳ của bạn",
      [
        {
          type: "p",
          text: `Rất tiếc, sân đã huỷ ${data.sessions.length} buổi của lịch định kỳ dưới đây.`,
        },
        seriesRows(data.series),
        sessionTable(data.sessions),
        reasonLine(data.reason),
        contactLine(data.series),
        ...adminCancelLinks(data.recipient, ctx),
      ],
    ),
    footerNoteOf(data.kind),
  );

// ----- 7. Ngừng tài khoản khách kèm huỷ đơn sắp tới -----
// KHÔNG có link nào, kể cả "Đặt sân khác" (tài khoản không đăng nhập được) [Q5, Q-QA-01]. Đơn ở
// nhiều cụm → mỗi cụm một dòng "tên – địa chỉ", mỗi cụm một lần, theo thứ tự xuất hiện đầu tiên
// trong bảng [Q-QA-03].
export const renderCustomerBookingsCancelled = (
  data: Extract<EmailData, { kind: "CUSTOMER_BOOKINGS_CANCELLED" }>,
): RenderedEmail => {
  const sorted = byStart(data.bookings);
  // Set giữ thứ tự thêm vào → thứ tự xuất hiện đầu tiên trong bảng
  const venueLines = [
    ...new Set(sorted.map((b) => `${clean(b.venueName)} – ${clean(b.venueAddress)}`)),
  ];
  const first = sorted[0];
  const contact: Block =
    venueLines.length === 1 && first
      ? contactLine(first)
      : { type: "list", title: "Mọi thắc mắc vui lòng liên hệ sân:", items: venueLines };
  return renderContent(
    content(`Sân đã huỷ ${sorted.length} đơn của bạn`, "Sân đã huỷ đơn của bạn", [
      { type: "p", text: `Rất tiếc, sân đã huỷ ${sorted.length} đơn đặt sân sắp tới của bạn.` },
      cappedTable(["Cụm – Sân", "Ngày giờ", "Mã đơn", "Giá"], sorted, (b) => [
        `${clean(b.venueName)} – ${clean(b.courtName)}`,
        formatSlot(b.startAt, b.endAt),
        `#${b.id}`,
        formatVnd(b.totalPrice),
      ]),
      reasonLine(data.reason),
      contact,
      { type: "p", text: CONTACT_VENUE },
    ]),
    footerNoteOf(data.kind),
  );
};

// ----- 8. Quản lý dời đơn (gửi trễ, theo trạng thái cuối) -----
// Không tên khách. Giá chỉ hiện khi khác. Kèm mã QR MỚI (mã cũ hết hạn theo giờ kết thúc cũ).
export const renderBookingRescheduled = (
  data: Extract<EmailData, { kind: "BOOKING_RESCHEDULED" }>,
  ctx: RenderContext,
): RenderedEmail => {
  const { booking, before } = data;
  const oldPrice = new Prisma.Decimal(before.totalPrice.toString());
  const newPrice = new Prisma.Decimal(booking.totalPrice.toString());
  const rows: Array<[string, string]> = [
    ["Mã đơn", `#${booking.id}`],
    ["Cụm sân", clean(booking.venueName)],
    ["Địa chỉ", clean(booking.venueAddress)],
    ["Lịch cũ", `${clean(before.courtName)} – ${formatSlot(before.startAt, before.endAt)}`],
    ["Lịch mới", `${clean(booking.courtName)} – ${formatSlot(booking.startAt, booking.endAt)}`],
    ...(oldPrice.equals(newPrice)
      ? []
      : [["Giá", `${formatVnd(oldPrice)} → ${formatVnd(newPrice)}`] as [string, string]]),
  ];
  return renderContent(
    content(`Đơn #${booking.id} đã đổi lịch`, "Đơn đặt sân đã đổi lịch", [
      { type: "p", text: "Sân đã đổi lịch cho đơn đặt sân của bạn." },
      { type: "info", rows },
      ...qrBlock(ctx, (id) => (id === booking.id ? `Đơn #${booking.id}` : null)),
      { type: "p", text: "Nếu không phù hợp, vui lòng liên hệ sân." },
      contactLine(booking),
      ...linksBlock([myBookingsLink(ctx)]),
    ]),
    footerNoteOf(data.kind),
  );
};

// ----- 9. Mã OTP đặt lại mật khẩu (ADR-0031, BR-09) -----
// Tiêu đề cố định, KHÔNG chứa mã (mã không hiện trên thông báo màn hình khoá). Thân thư in mã rõ. Không
// có link nào (không link chứa mã, không link đăng nhập tự động).
export const renderPasswordResetCode = (
  data: Extract<EmailData, { kind: "PASSWORD_RESET_CODE" }>,
): RenderedEmail =>
  renderContent(
    content("Mã đặt lại mật khẩu", "Mã đặt lại mật khẩu", [
      { type: "p", text: "Bạn vừa yêu cầu đặt lại mật khẩu tài khoản. Mã xác nhận của bạn:" },
      { type: "code", label: "Mã xác nhận", code: data.code },
      { type: "p", text: `Mã có hiệu lực 10 phút, đến ${formatDateTimeVn(data.expiresAt)}.` },
      { type: "p", text: "Không chia sẻ mã này cho bất kỳ ai, kể cả nhân viên sân." },
      {
        type: "p",
        text: "Nếu bạn không yêu cầu, hãy bỏ qua email này – mật khẩu của bạn không thay đổi.",
      },
    ]),
  );

// ----- 10. Đã đặt lại mật khẩu (BR-11) -----
// Không có mật khẩu, mã, hay link đăng nhập tự động.
export const renderPasswordChanged = (
  data: Extract<EmailData, { kind: "PASSWORD_CHANGED" }>,
): RenderedEmail => {
  const [time = "", date = ""] = formatDateTimeVn(data.changedAt).split(" ");
  return renderContent(
    content("Mật khẩu của bạn đã được thay đổi", "Mật khẩu của bạn đã được thay đổi", [
      { type: "p", text: "Mật khẩu tài khoản của bạn vừa được đặt lại bằng mã xác nhận." },
      { type: "info", rows: [["Thời điểm", `${date} ${time}`]] },
      { type: "p", text: "Mọi thiết bị đang đăng nhập đã bị đăng xuất." },
      {
        type: "p",
        text: "Nếu không phải bạn, hãy dùng Quên mật khẩu để đặt lại ngay và liên hệ sân.",
      },
    ]),
  );
};

export const renderEmail = (data: EmailData, ctx: RenderContext): RenderedEmail => {
  switch (data.kind) {
    case "BOOKING_CONFIRMED":
      return renderBookingConfirmed(data, ctx);
    case "SERIES_CONFIRMED":
      return renderSeriesConfirmed(data, ctx);
    case "BOOKING_CANCELLED_BY_CUSTOMER":
      return renderBookingCancelledByCustomer(data, ctx);
    case "SERIES_CANCELLED_BY_CUSTOMER":
      return renderSeriesCancelledByCustomer(data, ctx);
    case "BOOKING_CANCELLED_BY_ADMIN":
      return renderBookingCancelledByAdmin(data, ctx);
    case "SERIES_CANCELLED_BY_ADMIN":
      return renderSeriesCancelledByAdmin(data, ctx);
    case "CUSTOMER_BOOKINGS_CANCELLED":
      return renderCustomerBookingsCancelled(data);
    case "BOOKING_RESCHEDULED":
      return renderBookingRescheduled(data, ctx);
    case "PASSWORD_RESET_CODE":
      return renderPasswordResetCode(data);
    case "PASSWORD_CHANGED":
      return renderPasswordChanged(data);
  }
};
