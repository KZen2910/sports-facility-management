import { Prisma } from "../../generated/prisma/client";
import { describe, expect, it } from "vitest";
import {
  BODY_MAX,
  HREF_MAX,
  TITLE_MAX,
  buildEventContent,
  buildTaskContent,
  truncate,
  type Audience,
} from "./inApp.content";
import type { EventContext } from "./inApp.types";
import type { BookingInfo, EmailData, Recipient, SeriesInfo } from "./templates/types";

// notification-center TC-1797, TC-1798, TC-1810 (hàm thuần, không DB): chữ tiếng Việt, giờ VN, tiền,
// cắt độ dài, href do máy chủ dựng.

const recipient: Recipient = {
  email: "an@gmail.com",
  userId: 7,
  isActive: true,
  prefs: { bookingConfirmation: true, selfCancellation: true },
};
const place = {
  venueName: "Ánh Dương",
  venueAddress: "12 Lê Lợi",
  courtName: "Sân 1",
  sportName: "Pickleball",
};
// 11:00 UTC = 18:00 giờ VN
const start = new Date("2026-12-25T11:00:00.000Z");
const end = new Date("2026-12-25T12:00:00.000Z");
const booking: BookingInfo = {
  id: 123,
  startAt: start,
  endAt: end,
  totalPrice: new Prisma.Decimal(320000),
  ...place,
};
const series: SeriesInfo = {
  id: 12,
  dayOfWeek: 2,
  startTime: "18:00",
  endTime: "19:00",
  weeks: 8,
  ...place,
};
const sessions = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  startAt: new Date(start.getTime() + i * 7 * 86_400_000),
  endAt: new Date(end.getTime() + i * 7 * 86_400_000),
  totalPrice: 300000,
  k: i + 1,
  n: 8,
}));
const context: EventContext = {
  actorIds: [],
  customer: { id: 45, name: "Nguyễn Văn An", isActive: true },
  venueIds: [1],
  venueCounts: [],
  bookingId: 123,
  recurringId: 12,
  count: 3,
};

const emails: Record<string, EmailData> = {
  BOOKING_CONFIRMED: { kind: "BOOKING_CONFIRMED", recipient, booking, createdAt: start },
  SERIES_CONFIRMED: { kind: "SERIES_CONFIRMED", recipient, series, sessions },
  BOOKING_CANCELLED_BY_CUSTOMER: {
    kind: "BOOKING_CANCELLED_BY_CUSTOMER",
    recipient,
    booking,
    cancelledAt: start,
    position: null,
  },
  SERIES_CANCELLED_BY_CUSTOMER: {
    kind: "SERIES_CANCELLED_BY_CUSTOMER",
    recipient,
    series,
    sessions: sessions.slice(0, 5),
    kept: [],
    cancelledAt: start,
  },
  BOOKING_CANCELLED_BY_ADMIN: {
    kind: "BOOKING_CANCELLED_BY_ADMIN",
    recipient,
    booking,
    reason: "Sân bảo trì",
    position: null,
  },
  SERIES_CANCELLED_BY_ADMIN: {
    kind: "SERIES_CANCELLED_BY_ADMIN",
    recipient,
    series,
    sessions: sessions.slice(0, 5),
    reason: "Sân bảo trì",
  },
  CUSTOMER_BOOKINGS_CANCELLED: {
    kind: "CUSTOMER_BOOKINGS_CANCELLED",
    recipient,
    bookings: [booking, booking, booking],
    reason: "x",
  },
  BOOKING_RESCHEDULED: {
    kind: "BOOKING_RESCHEDULED",
    recipient,
    booking: {
      ...booking,
      courtName: "Sân 2",
      startAt: end,
      endAt: new Date(end.getTime() + 3_600_000),
    },
    before: { courtName: "Sân 1", startAt: start, endAt: end, totalPrice: 300000 },
  },
};

const build = (kind: string, audience: Audience, count?: number) => {
  const email = emails[kind];
  if (!email) throw new Error(kind);
  return buildEventContent({ email, context, audience, ...(count === undefined ? {} : { count }) });
};

describe("TC-1797 – nội dung theo bảng 2.8", () => {
  it("BOOKING_CREATED: Quản lý và Nhân viên", () => {
    expect(build("BOOKING_CONFIRMED", "ADMIN")).toEqual({
      type: "BOOKING_CREATED",
      title: "Đơn mới #123",
      body: "Nguyễn Văn An đặt Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026",
      href: "/admin/bookings?bookingId=123",
    });
    expect(build("BOOKING_CONFIRMED", "STAFF")?.href).toBe("/staff");
  });

  it("SERIES_CREATED: 8 buổi, thứ, giờ, ngày bắt đầu", () => {
    expect(build("SERIES_CONFIRMED", "ADMIN")).toEqual({
      type: "SERIES_CREATED",
      title: "Đơn định kỳ mới",
      body: "Nguyễn Văn An đặt Sân 1 · Ánh Dương, 8 buổi, tối thứ 3 18:00–19:00, từ 25/12/2026",
      href: "/admin/bookings?recurringId=12",
    });
    expect(build("SERIES_CONFIRMED", "STAFF")?.href).toBe("/staff");
  });

  it("khách huỷ một đơn / cả chuỗi", () => {
    expect(build("BOOKING_CANCELLED_BY_CUSTOMER", "ADMIN")).toMatchObject({
      type: "BOOKING_CANCELLED",
      title: "Khách huỷ đơn #123",
      body: "Nguyễn Văn An huỷ Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026",
    });
    expect(build("SERIES_CANCELLED_BY_CUSTOMER", "ADMIN")).toMatchObject({
      type: "SERIES_CANCELLED",
      title: "Khách huỷ đơn định kỳ",
      body: "Nguyễn Văn An huỷ 5 buổi còn lại, Sân 1 · Ánh Dương, tối thứ 3 18:00–19:00",
      href: "/admin/bookings?recurringId=12",
    });
  });

  it("Quản lý huỷ hộ: khách, Quản lý và Nhân viên có tiêu đề khác nhau", () => {
    expect(build("BOOKING_CANCELLED_BY_ADMIN", "CUSTOMER")).toEqual({
      type: "BOOKING_CANCELLED_BY_ADMIN",
      title: "Đơn #123 đã bị huỷ",
      body: "Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026. Lý do: Sân bảo trì",
      href: "/account/bookings",
    });
    expect(build("BOOKING_CANCELLED_BY_ADMIN", "STAFF")?.title).toBe("Quản lý huỷ đơn #123");
    expect(build("SERIES_CANCELLED_BY_ADMIN", "CUSTOMER")).toMatchObject({
      title: "Đơn định kỳ đã bị huỷ",
      body: "5 buổi, Sân 1 · Ánh Dương, tối thứ 3 18:00–19:00. Lý do: Sân bảo trì",
    });
    expect(build("SERIES_CANCELLED_BY_ADMIN", "ADMIN")?.title).toBe("Quản lý huỷ đơn định kỳ");
  });

  it("huỷ hàng loạt: số đơn theo người nhận, href theo vai trò", () => {
    expect(build("CUSTOMER_BOOKINGS_CANCELLED", "ADMIN")).toEqual({
      type: "CUSTOMER_BOOKINGS_CANCELLED",
      title: "Quản lý huỷ đơn của khách",
      body: "Nguyễn Văn An: 3 đơn sắp tới đã bị huỷ (tài khoản ngừng hoạt động)",
      href: "/admin/bookings?customerId=45",
    });
    expect(build("CUSTOMER_BOOKINGS_CANCELLED", "STAFF", 2)).toMatchObject({
      body: "Nguyễn Văn An: 2 đơn sắp tới đã bị huỷ (tài khoản ngừng hoạt động)",
      href: "/staff",
    });
  });

  it("đổi lịch: sân, giờ, giá trước / sau; không chứa tên khách cho khách", () => {
    const forCustomer = build("BOOKING_RESCHEDULED", "CUSTOMER");
    expect(forCustomer).toEqual({
      type: "BOOKING_RESCHEDULED",
      title: "Đơn #123 đã đổi lịch",
      body: "Sân 1 18:00–19:00 → Sân 2 19:00–20:00, 25/12/2026; giá 300.000 ₫ → 320.000 ₫",
      href: "/account/bookings",
    });
    expect(build("BOOKING_RESCHEDULED", "ADMIN")?.href).toBe("/admin/bookings?bookingId=123");
  });

  it("việc: giao mới và đã thay đổi", () => {
    const due = new Date("2026-12-26T10:00:00.000Z");
    expect(
      buildTaskContent({ type: "TASK_ASSIGNED", taskId: 7, title: "Thay lưới Sân 2", dueAt: due }),
    ).toEqual({
      type: "TASK_ASSIGNED",
      title: "Việc mới được giao",
      body: "Thay lưới Sân 2 · hạn 26/12/2026 17:00",
      href: "/staff/tasks",
    });
    expect(
      buildTaskContent({ type: "TASK_UPDATED", taskId: 7, title: "Thay lưới", dueAt: null }),
    ).toMatchObject({ title: "Việc #7 đã thay đổi", body: "Thay lưới" });
  });

  it("giờ UTC qua nửa đêm: 17:00 UTC = 00:00 hôm sau giờ VN; 23:30 UTC", () => {
    const midnight = {
      ...booking,
      startAt: new Date("2026-12-25T17:00:00.000Z"),
      endAt: new Date("2026-12-25T18:00:00.000Z"),
    };
    const late = {
      ...booking,
      startAt: new Date("2026-12-25T23:30:00.000Z"),
      endAt: new Date("2026-12-26T00:30:00.000Z"),
    };
    const at = (b: BookingInfo) =>
      buildEventContent({
        email: { kind: "BOOKING_CONFIRMED", recipient, booking: b, createdAt: start },
        context,
        audience: "ADMIN",
      });
    expect(at(midnight)?.body).toContain("00:00–01:00 26/12/2026");
    expect(at(late)?.body).toContain("06:30–07:30 26/12/2026");
  });

  it("thư bảo mật không có thông báo trong web", () => {
    const email: EmailData = {
      kind: "PASSWORD_CHANGED",
      recipient,
      changedAt: start,
    };
    expect(buildEventContent({ email, context, audience: "CUSTOMER" })).toBeNull();
  });

  it("BR-15: nội dung dựng cho mọi loại không chứa email / số điện thoại của khách", () => {
    for (const kind of Object.keys(emails)) {
      for (const audience of ["ADMIN", "STAFF", "CUSTOMER"] as const) {
        const c = build(kind, audience);
        const text = `${c?.title} ${c?.body} ${c?.href}`;
        expect(text).not.toContain("@");
        expect(text).not.toContain("an@gmail.com");
        expect(text).not.toMatch(/0\d{9}/);
      }
    }
  });

  it("tên khách chỉ có trong thông báo gửi Quản lý / Nhân viên", () => {
    for (const kind of [
      "BOOKING_CANCELLED_BY_ADMIN",
      "SERIES_CANCELLED_BY_ADMIN",
      "BOOKING_RESCHEDULED",
    ]) {
      expect(build(kind, "CUSTOMER")?.body).not.toContain("Nguyễn Văn An");
    }
  });
});

describe("TC-1798 – độ dài và ký tự đặc biệt", () => {
  it("cắt tiêu đề ≤ 120, nội dung ≤ 300 ký tự và thêm …", () => {
    const long = "A".repeat(500);
    const c = buildEventContent({
      email: { ...emails["BOOKING_CANCELLED_BY_ADMIN"], reason: long } as EmailData,
      context,
      audience: "CUSTOMER",
    });
    expect(Array.from(c?.body ?? "")).toHaveLength(BODY_MAX);
    expect(c?.body.endsWith("…")).toBe(true);
    const t = buildTaskContent({
      type: "TASK_UPDATED",
      taskId: 1,
      title: "T".repeat(400),
      dueAt: null,
    });
    expect(Array.from(t.body)).toHaveLength(BODY_MAX);
    expect(truncate("x".repeat(200), TITLE_MAX)).toHaveLength(TITLE_MAX);
    expect(truncate("ngắn", TITLE_MAX)).toBe("ngắn");
  });

  it("không cắt đôi ký tự emoji; HTML lưu nguyên văn dạng text", () => {
    const text = truncate("😀".repeat(200), 10);
    expect(Array.from(text)).toHaveLength(10);
    const c = buildEventContent({
      email: {
        ...emails["BOOKING_CANCELLED_BY_ADMIN"],
        reason: "<img src=x onerror=alert(1)>",
      } as EmailData,
      context,
      audience: "CUSTOMER",
    });
    expect(c?.body).toContain("<img src=x onerror=alert(1)>");
  });

  it("tên khách rất dài không làm ném lỗi", () => {
    expect(() =>
      buildEventContent({
        email: emails["BOOKING_CONFIRMED"] as EmailData,
        context: { ...context, customer: { id: 1, name: "N".repeat(1000), isActive: true } },
        audience: "ADMIN",
      }),
    ).not.toThrow();
  });
});

describe("TC-1852 – ẩn lý do huỷ với người nhận demo (showReason)", () => {
  const email = emails["BOOKING_CANCELLED_BY_ADMIN"] as EmailData;
  const series = emails["SERIES_CANCELLED_BY_ADMIN"] as EmailData;
  it("showReason=false: Quản lý / Nhân viên không thấy lý do; chủ đơn luôn thấy", () => {
    for (const e of [email, series]) {
      for (const audience of ["ADMIN", "STAFF"] as const) {
        const c = buildEventContent({ email: e, context, audience, showReason: false });
        expect(c?.body).not.toContain("Lý do");
        expect(c?.body).not.toContain("Sân bảo trì");
      }
      const own = buildEventContent({ email: e, context, audience: "CUSTOMER", showReason: false });
      expect(own?.body).toContain("Lý do: Sân bảo trì");
    }
  });
  it("mặc định hiện lý do", () => {
    expect(buildEventContent({ email, context, audience: "STAFF" })?.body).toContain(
      "Lý do: Sân bảo trì",
    );
  });
});

describe("TC-1810 – href do máy chủ dựng", () => {
  it("luôn bắt đầu bằng đúng một '/', không có dữ liệu người dùng", () => {
    const evil = {
      ...context,
      customer: { id: 45, name: "//evil.com javascript:alert(1)", isActive: true },
    };
    for (const kind of Object.keys(emails)) {
      for (const audience of ["ADMIN", "STAFF", "CUSTOMER"] as const) {
        const email = {
          ...emails[kind],
          ...("reason" in (emails[kind] ?? {}) ? { reason: "//evil.com javascript:" } : {}),
        } as EmailData;
        const c = buildEventContent({ email, context: evil, audience });
        expect(c?.href).toMatch(/^\/[^/]/);
        expect(c?.href).not.toMatch(/evil|javascript|http/i);
        expect((c?.href ?? "").length).toBeLessThanOrEqual(HREF_MAX);
      }
    }
  });

  it("đúng đường dẫn theo vai trò (BR-05)", () => {
    expect(build("BOOKING_CONFIRMED", "ADMIN")?.href).toBe("/admin/bookings?bookingId=123");
    expect(build("SERIES_CONFIRMED", "ADMIN")?.href).toBe("/admin/bookings?recurringId=12");
    expect(build("CUSTOMER_BOOKINGS_CANCELLED", "ADMIN")?.href).toBe(
      "/admin/bookings?customerId=45",
    );
    expect(build("BOOKING_CONFIRMED", "STAFF")?.href).toBe("/staff");
    expect(build("BOOKING_RESCHEDULED", "CUSTOMER")?.href).toBe("/account/bookings");
    expect(
      buildTaskContent({ type: "TASK_ASSIGNED", taskId: 1, title: "x", dueAt: null }).href,
    ).toBe("/staff/tasks");
  });
});

describe("TC-1856 (S3) – dời đơn khác cụm: Nhân viên chỉ thấy phần của cụm mình", () => {
  const moved: EventContext = { ...context, move: { fromVenueId: 1, toVenueId: 2 } };
  const staff = (scopeVenueId: number | null, ctx: EventContext = moved) => {
    const email = emails["BOOKING_RESCHEDULED"];
    if (!email) throw new Error("thiếu");
    return buildEventContent({ email, context: ctx, audience: "STAFF", scopeVenueId });
  };

  it("cụm cũ: chỉ biết đơn đã chuyển; cụm mới: chỉ thấy sân và giờ mới, không lộ chỗ cũ", () => {
    expect(staff(1)?.body).toBe("Đơn #123 đã chuyển sang cụm khác");
    const toNew = staff(2)?.body ?? "";
    expect(toNew).toBe("Đơn #123 chuyển tới Sân 2 19:00–20:00 25/12/2026");
    expect(toNew).not.toContain("Sân 1");
  });

  it("dời cùng cụm, Quản lý hoặc cụm không rõ: nội dung đầy đủ như cũ", () => {
    const full = "Sân 1 18:00–19:00 → Sân 2 19:00–20:00, 25/12/2026; giá 300.000 ₫ → 320.000 ₫";
    expect(staff(1, context)?.body).toBe(full);
    expect(staff(null)?.body).toBe(full);
    expect(build("BOOKING_RESCHEDULED", "ADMIN")?.body).toBe(full);
  });
});
