import { Prisma } from "../../generated/prisma/client";
import type { NotificationType } from "../../generated/prisma/enums";
import {
  formatDate,
  formatDateTimeDateFirst,
  formatTimeRange,
  formatVnd,
  vnDateString,
} from "../../lib/vnFormat";
import type { EventContext } from "./inApp.types";
import type { EmailData } from "./templates/types";

// Nội dung thông báo trong web (design 2.8): hàm thuần, không đọc DB. Văn bản tiếng Việt dựng sẵn lúc
// tạo (ảnh chụp, BR-07). Giờ theo Asia/Ho_Chi_Minh, tiền `120.000 ₫`, mã đơn `#123`. KHÔNG bao giờ có
// email / số điện thoại (BR-15). `href` luôn do máy chủ dựng từ số nguyên và đường dẫn cố định (BR-05):
// dữ liệu người dùng (tên, lý do) không bao giờ vào `href`.

export const TITLE_MAX = 120;
export const BODY_MAX = 300;
export const HREF_MAX = 191;

export type Audience = "ADMIN" | "STAFF" | "CUSTOMER";

export type NotificationContent = {
  type: NotificationType;
  title: string;
  body: string;
  href: string;
};

// Cắt theo ký tự (không cắt đôi cặp thay thế UTF-16), thêm "…" khi dài hơn giới hạn
export const truncate = (text: string, max: number): string => {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("")}…`;
};

// Gom khoảng trắng / xuống dòng: lý do do Quản lý nhập có thể nhiều dòng
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

const range = (startAt: Date, endAt: Date): string =>
  formatTimeRange(startAt, endAt).replace(" – ", "–");

const place = (courtName: string, venueName: string): string => `${courtName} · ${venueName}`;

// Thứ trong tuần theo lịch của dự án: 0 = Chủ nhật
const weekdayText = (dayOfWeek: number): string =>
  dayOfWeek === 0 ? "Chủ nhật" : `thứ ${dayOfWeek + 1}`;

// "tối thứ 3 18:00–19:00"
const weeklyText = (dayOfWeek: number, startTime: string, endTime: string): string => {
  const hour = Number(startTime.slice(0, 2));
  const part = hour < 12 ? "sáng" : hour < 18 ? "chiều" : "tối";
  return `${part} ${weekdayText(dayOfWeek)} ${startTime}–${endTime}`;
};

const withReason = (text: string, reason: string): string => {
  const clean = oneLine(reason);
  return clean === "" ? text : `${text}. Lý do: ${clean}`;
};

const done = (content: NotificationContent): NotificationContent => ({
  type: content.type,
  title: truncate(oneLine(content.title), TITLE_MAX),
  body: truncate(oneLine(content.body), BODY_MAX),
  href: content.href,
});

// ----- Đường dẫn (BR-05): số nguyên + đường dẫn cố định -----
const idOf = (value: number | null): number =>
  value !== null && Number.isInteger(value) ? value : 0;

const bookingHref = (audience: Audience, bookingId: number | null): string => {
  if (audience === "CUSTOMER") return "/account/bookings";
  if (audience === "STAFF") return "/staff";
  return `/admin/bookings?bookingId=${idOf(bookingId)}`;
};

const seriesHref = (audience: Audience, recurringId: number | null): string => {
  if (audience === "CUSTOMER") return "/account/bookings";
  if (audience === "STAFF") return "/staff";
  return `/admin/bookings?recurringId=${idOf(recurringId)}`;
};

export type EventContentInput = {
  email: EmailData;
  context: EventContext;
  audience: Audience;
  // Số đơn dành riêng cho người nhận (huỷ hàng loạt: Nhân viên chỉ đếm cụm của mình)
  count?: number;
  // false: bỏ "Lý do: …" khỏi nội dung (người nhận là tài khoản demo và Quản lý huỷ không phải tài khoản
  // seed, cùng quy tắc cancelReasonText của xuất Excel). Mặc định true; chủ đơn (CUSTOMER) luôn thấy.
  showReason?: boolean;
  // Cụm nhỏ nhất của Nhân viên nằm trong cụm của sự kiện (MIN venue_id); chỉ dùng cho đơn dời cụm (S3)
  scopeVenueId?: number | null;
};

// Thông báo cho một người nhận của sự kiện email; null = sự kiện không có thông báo trong web
export const buildEventContent = ({
  email,
  context,
  audience,
  count,
  showReason = true,
  scopeVenueId = null,
}: EventContentInput): NotificationContent | null => {
  const name = context.customer?.name ?? "Khách";
  switch (email.kind) {
    case "BOOKING_CONFIRMED": {
      const b = email.booking;
      return done({
        type: "BOOKING_CREATED",
        title: `Đơn mới #${b.id}`,
        body: `${name} đặt ${place(b.courtName, b.venueName)}, ${range(b.startAt, b.endAt)} ${formatDate(b.startAt)}`,
        href: bookingHref(audience, b.id),
      });
    }
    case "SERIES_CONFIRMED": {
      const s = email.series;
      const first = email.sessions[0];
      return done({
        type: "SERIES_CREATED",
        title: "Đơn định kỳ mới",
        body:
          `${name} đặt ${place(s.courtName, s.venueName)}, ${email.sessions.length} buổi, ` +
          `${weeklyText(s.dayOfWeek, s.startTime, s.endTime)}` +
          (first ? `, từ ${formatDate(first.startAt)}` : ""),
        href: seriesHref(audience, s.id),
      });
    }
    case "BOOKING_CANCELLED_BY_CUSTOMER": {
      const b = email.booking;
      return done({
        type: "BOOKING_CANCELLED",
        title: `Khách huỷ đơn #${b.id}`,
        body: `${name} huỷ ${place(b.courtName, b.venueName)}, ${range(b.startAt, b.endAt)} ${formatDate(b.startAt)}`,
        href: bookingHref(audience, b.id),
      });
    }
    case "SERIES_CANCELLED_BY_CUSTOMER": {
      const s = email.series;
      return done({
        type: "SERIES_CANCELLED",
        title: "Khách huỷ đơn định kỳ",
        body: `${name} huỷ ${email.sessions.length} buổi còn lại, ${place(s.courtName, s.venueName)}, ${weeklyText(s.dayOfWeek, s.startTime, s.endTime)}`,
        href: seriesHref(audience, s.id),
      });
    }
    case "BOOKING_CANCELLED_BY_ADMIN": {
      const b = email.booking;
      const text = `${place(b.courtName, b.venueName)}, ${range(b.startAt, b.endAt)} ${formatDate(b.startAt)}`;
      return done({
        type: "BOOKING_CANCELLED_BY_ADMIN",
        title: audience === "CUSTOMER" ? `Đơn #${b.id} đã bị huỷ` : `Quản lý huỷ đơn #${b.id}`,
        body: showReason || audience === "CUSTOMER" ? withReason(text, email.reason) : text,
        href: bookingHref(audience, b.id),
      });
    }
    case "SERIES_CANCELLED_BY_ADMIN": {
      const s = email.series;
      const text = `${email.sessions.length} buổi, ${place(s.courtName, s.venueName)}, ${weeklyText(s.dayOfWeek, s.startTime, s.endTime)}`;
      return done({
        type: "SERIES_CANCELLED_BY_ADMIN",
        title: audience === "CUSTOMER" ? "Đơn định kỳ đã bị huỷ" : "Quản lý huỷ đơn định kỳ",
        body: showReason || audience === "CUSTOMER" ? withReason(text, email.reason) : text,
        href: seriesHref(audience, s.id),
      });
    }
    case "CUSTOMER_BOOKINGS_CANCELLED": {
      const n = count ?? email.bookings.length;
      const customerId = context.customer?.id ?? null;
      return done({
        type: "CUSTOMER_BOOKINGS_CANCELLED",
        title: "Quản lý huỷ đơn của khách",
        body: `${name}: ${n} đơn sắp tới đã bị huỷ (tài khoản ngừng hoạt động)`,
        href: audience === "ADMIN" ? `/admin/bookings?customerId=${idOf(customerId)}` : "/staff",
      });
    }
    case "BOOKING_RESCHEDULED": {
      const b = email.booking;
      const before = email.before;
      const sameDay = vnDateString(before.startAt) === vnDateString(b.startAt);
      const beforeText = sameDay
        ? `${before.courtName} ${range(before.startAt, before.endAt)}`
        : `${before.courtName} ${range(before.startAt, before.endAt)} ${formatDate(before.startAt)}`;
      const afterText = `${b.courtName} ${range(b.startAt, b.endAt)}`;
      const dateText = sameDay ? `, ${formatDate(b.startAt)}` : ` ${formatDate(b.startAt)}`;
      const priceChanged = !new Prisma.Decimal(before.totalPrice).equals(b.totalPrice);
      const price = priceChanged
        ? `; giá ${formatVnd(before.totalPrice)} → ${formatVnd(b.totalPrice)}`
        : "";
      // Dời sang cụm khác: Nhân viên chỉ thấy phần thuộc cụm của mình (S3)
      const move = context.move;
      const staffScope = audience === "STAFF" && move !== undefined ? scopeVenueId : null;
      const body =
        staffScope !== null && staffScope === move?.fromVenueId
          ? `Đơn #${b.id} đã chuyển sang cụm khác`
          : staffScope !== null && staffScope === move?.toVenueId
            ? `Đơn #${b.id} chuyển tới ${b.courtName} ${range(b.startAt, b.endAt)} ${formatDate(b.startAt)}`
            : `${beforeText} → ${afterText}${dateText}${price}`;
      return done({
        type: "BOOKING_RESCHEDULED",
        title: `Đơn #${b.id} đã đổi lịch`,
        body,
        href: bookingHref(audience, b.id),
      });
    }
    case "PASSWORD_RESET_CODE":
    case "PASSWORD_CHANGED":
      return null;
  }
};

// ----- Việc (design 2.7, 2.8) -----
export type TaskContentInput = {
  type: "TASK_ASSIGNED" | "TASK_UPDATED";
  taskId: number;
  title: string;
  dueAt: Date | null;
};

export const buildTaskContent = (input: TaskContentInput): NotificationContent => {
  const due = input.dueAt ? ` · hạn ${formatDateTimeDateFirst(input.dueAt)}` : "";
  return done({
    type: input.type,
    title:
      input.type === "TASK_ASSIGNED" ? "Việc mới được giao" : `Việc #${input.taskId} đã thay đổi`,
    body: `${input.title}${due}`,
    href: "/staff/tasks",
  });
};
