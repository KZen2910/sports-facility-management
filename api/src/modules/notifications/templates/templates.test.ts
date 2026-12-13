import { describe, expect, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import { FOOTER } from "./layout";
import { type RenderContext, TABLE_LIMIT, renderEmail } from "./render";
import type { BookingInfo, EmailData, Place, SeriesInfo, SessionInfo } from "./types";

// email TC-020..027, 030 (unit): nội dung, tiêu đề, link, escape, giới hạn bảng – design 3.1, 3.2.

const NBSP = "\u00a0";
const vn = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);
const plusMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const CTX: RenderContext = { webUrl: "http://localhost:3000" };

const placeA: Place = {
  venueName: "CLB Pickleball Sao Mai",
  venueAddress: "12 Lê Lợi, Quận 1",
  courtName: "Sân 1",
  sportName: "Pickleball",
};
const placeB: Place = {
  venueName: "Nhà thi đấu Bình Minh",
  venueAddress: "5 Trần Phú, Quận 5",
  courtName: "Sân B1",
  sportName: "Cầu lông",
};
const recipient = {
  email: "an@test.local",
  userId: 1,
  isActive: true,
  prefs: { bookingConfirmation: true, selfCancellation: true },
};

const D1: BookingInfo = {
  id: 123,
  startAt: vn("2026-11-28", "18:00"),
  endAt: vn("2026-11-28", "19:30"),
  totalPrice: new Prisma.Decimal(270000),
  ...placeA,
};
const series: SeriesInfo = {
  id: 45,
  dayOfWeek: 2,
  startTime: "18:00",
  endTime: "19:30",
  weeks: 8,
  ...placeA,
};
const sessionsOf = (n: number, first = "2026-12-01"): SessionInfo[] =>
  Array.from({ length: n }, (_, i) => {
    const start = new Date(vn(first, "18:00").getTime() + i * 7 * 86_400_000);
    return {
      id: 200 + i,
      startAt: start,
      endAt: plusMin(start, 90),
      totalPrice: new Prisma.Decimal(270000),
      k: i + 1,
      n,
    };
  });
const N0 = new Date("2026-11-25T03:15:00.000Z"); // 10:15 Thứ Tư 25/11 VN

// Mẫu cho cả 7 loại, `over` ghi đè cụm / sân / lý do
const samples = (over: { place?: Partial<Place>; reason?: string } = {}) => {
  const r = recipient;
  const b = { ...D1, ...over.place };
  const s = { ...series, ...over.place };
  const reason = over.reason ?? "Sân bảo trì mặt sân";
  const all: EmailData[] = [
    { kind: "BOOKING_CONFIRMED", recipient: r, booking: b, createdAt: N0 },
    { kind: "SERIES_CONFIRMED", recipient: r, series: s, sessions: sessionsOf(8) },
    {
      kind: "BOOKING_CANCELLED_BY_CUSTOMER",
      recipient: r,
      booking: b,
      cancelledAt: N0,
      position: null,
    },
    {
      kind: "SERIES_CANCELLED_BY_CUSTOMER",
      recipient: r,
      series: s,
      sessions: sessionsOf(5),
      kept: [],
      cancelledAt: N0,
    },
    { kind: "BOOKING_CANCELLED_BY_ADMIN", recipient: r, booking: b, reason, position: null },
    { kind: "SERIES_CANCELLED_BY_ADMIN", recipient: r, series: s, sessions: sessionsOf(5), reason },
    {
      kind: "CUSTOMER_BOOKINGS_CANCELLED",
      recipient: r,
      bookings: [b, { ...b, id: 124 }],
      reason,
    },
  ];
  return all;
};

const SUBJECTS = [
  "Xác nhận đặt sân – Đơn #123 – 28/11/2026",
  "Xác nhận đặt sân định kỳ – 8 buổi từ 01/12/2026",
  "Đã huỷ đơn #123",
  "Đã huỷ 5 buổi của lịch định kỳ",
  "Sân đã huỷ đơn #123 của bạn",
  "Sân đã huỷ 5 buổi định kỳ của bạn",
  "Sân đã huỷ 2 đơn của bạn",
];

const hrefsOf = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const MY = "http://localhost:3000/account/bookings";
const VENUES = "http://localhost:3000/venues";

describe("email TC-020 – tiêu đề cố định (BR-07)", () => {
  it("đúng từng ký tự bảng design 3.1 (dấu – U+2013)", () => {
    expect(samples().map((d) => renderEmail(d, CTX).subject)).toEqual(SUBJECTS);
  });

  it("cụm / sân / lý do không bao giờ vào tiêu đề", () => {
    const mark = samples({
      place: { venueName: "ZZQA cụm", courtName: "ZZQA sân", venueAddress: "ZZQA" },
      reason: "ZZQA lý do",
    });
    for (const d of mark) {
      const out = renderEmail(d, CTX);
      expect(out.subject).not.toContain("ZZQA");
      // nhưng có trong thân thư
      expect(out.text).toContain("ZZQA cụm");
    }
  });
});

describe("email TC-021, TC-022 – giờ VN, qua nửa đêm UTC, 24:00", () => {
  it("đơn 00:30 – 02:00 Chủ nhật 29/11 VN (startAt 28/11 17:30Z)", () => {
    const start = new Date("2026-11-28T17:30:00.000Z");
    const out = renderEmail(
      {
        kind: "BOOKING_CONFIRMED",
        recipient,
        booking: { ...D1, startAt: start, endAt: plusMin(start, 90) },
        createdAt: N0,
      },
      CTX,
    );
    expect(out.subject).toBe("Xác nhận đặt sân – Đơn #123 – 29/11/2026");
    expect(out.text).toContain("Chủ nhật 29/11/2026, 00:30 – 02:00");
    expect(out.text).toContain("00:30 28/11/2026");
  });

  it("đơn 23:00 – 24:00 Thứ Bảy 28/11 VN: không 00:00, không đổi ngày", () => {
    const start = new Date("2026-11-28T16:00:00.000Z");
    const out = renderEmail(
      {
        kind: "BOOKING_CONFIRMED",
        recipient,
        booking: { ...D1, startAt: start, endAt: plusMin(start, 60) },
        createdAt: N0,
      },
      CTX,
    );
    expect(out.text).toContain("Thứ Bảy 28/11/2026, 23:00 – 24:00");
    expect(out.subject).toContain("28/11/2026");
  });
});

describe("email TC-023 – tiền Decimal", () => {
  it.each([
    [270000, `270.000${NBSP}₫`],
    [0, `0${NBSP}₫`],
    [1234567, `1.234.567${NBSP}₫`],
    [new Prisma.Decimal("90000.00"), `90.000${NBSP}₫`],
  ])("giá %s → %s", (price, expected) => {
    const out = renderEmail(
      {
        kind: "BOOKING_CONFIRMED",
        recipient,
        booking: { ...D1, totalPrice: price },
        createdAt: N0,
      },
      CTX,
    );
    expect(out.text).toContain(expected);
  });

  it("tổng chuỗi 12 buổi giá khác nhau cộng chính xác (không sai số Float)", () => {
    const prices = ["100000.1", "200000.2", "0.3"];
    const sessions = sessionsOf(12).map((s, i) => ({
      ...s,
      totalPrice: new Prisma.Decimal(prices[i % 3] ?? "0"),
    }));
    const out = renderEmail({ kind: "SERIES_CONFIRMED", recipient, series, sessions }, CTX);
    // 4 × (100000.1 + 200000.2 + 0.3) = 1.200.002,4 → làm tròn hiển thị 1.200.002 ₫
    expect(out.text).toContain(`Tổng tiền: 1.200.002${NBSP}₫`);
  });
});

describe("email TC-024 – HTML + text, không tải gì bên ngoài", () => {
  it.each(samples().map((d) => [d.kind, d] as const))("%s", (_kind, data) => {
    const out = renderEmail(data, CTX);
    expect(out.html.length).toBeGreaterThan(0);
    expect(out.text.length).toBeGreaterThan(0);
    for (const banned of ["<img", "<link", "<script", "@import", "url(", 'src="http']) {
      expect(out.html).not.toContain(banned);
    }
    expect(out.html).toContain("max-width:600px");
    expect(out.html).toContain("width:100%");
    expect(out.html).toContain(FOOTER);
    expect(out.text).toContain(FOOTER);
    expect(out.text).toContain("Chào bạn,");
    // text không có thẻ / thực thể HTML
    expect(out.text).not.toMatch(/<[a-z/]/i);
    expect(out.text).not.toMatch(/&(amp|lt|gt|quot|#39);/);
    // link trong html đều có trong text dạng URL đầy đủ
    for (const href of hrefsOf(out.html)) expect(out.text).toContain(href ?? "");
  });

  it("lý do 'A & B' ra đúng 'A & B' ở text, '&amp;' ở HTML", () => {
    const [, , , , admin] = samples({ reason: "A & B" });
    const out = renderEmail(admin as EmailData, CTX);
    expect(out.text).toContain("Lý do: A & B");
    expect(out.html).toContain("Lý do: A &amp; B");
  });

  it("TC-001 – nội dung đặt một lần đủ trường", () => {
    const [confirmed] = samples();
    const out = renderEmail(confirmed as EmailData, CTX);
    for (const part of [
      "Chào bạn,",
      "#123",
      "CLB Pickleball Sao Mai",
      "Sân 1",
      "Pickleball",
      "Thứ Bảy 28/11/2026, 18:00 – 19:30",
      `270.000${NBSP}₫`,
      "Thanh toán tại sân",
      "18:00 27/11/2026",
    ]) {
      expect(out.text).toContain(part);
      expect(out.html).toContain(part);
    }
  });
});

describe("email TC-025 – link chỉ là WEB_URL + đường dẫn cố định", () => {
  const expected: string[][] = [[MY], [MY], [VENUES], [MY, VENUES], [MY, VENUES], [MY, VENUES], []];

  it.each(["http://localhost:3000", "https://sfm.example"])("WEB_URL=%s", (webUrl) => {
    samples().forEach((data, i) => {
      const hrefs = hrefsOf(renderEmail(data, { webUrl }).html);
      expect(hrefs).toEqual(
        (expected[i] ?? []).map((h) => h.replace("http://localhost:3000", webUrl)),
      );
      for (const h of hrefs) {
        expect(h).not.toMatch(/\?|#|\/\/.*\/\//);
      }
    });
  });

  it("sự kiện 7 không có href nào và ghi 'Vui lòng liên hệ sân' [Q-QA-01]", () => {
    const out = renderEmail(samples()[6] as EmailData, CTX);
    expect(out.html).not.toContain("href");
    expect(out.text).not.toContain("/account/bookings");
    expect(out.text).not.toContain("/venues");
    expect(out.text).toContain("Vui lòng liên hệ sân");
  });

  it("sự kiện 5, 6 với khách đã ngừng: KHÔNG link nào, ghi 'Vui lòng liên hệ sân' [Q-QA-04, PM]", () => {
    for (const data of samples().slice(4, 6)) {
      const inactive = { ...data, recipient: { ...recipient, isActive: false } } as EmailData;
      const out = renderEmail(inactive, CTX);
      expect(out.html).not.toContain("href");
      expect(out.text).not.toContain("http://");
      expect(out.text).toContain("Vui lòng liên hệ sân");
    }
  });
});

describe("email TC-026 – bảng tối đa 50 dòng", () => {
  const many = (n: number): BookingInfo[] =>
    // thứ tự đầu vào xáo trộn: id lớn trước
    Array.from({ length: n }, (_, i) => {
      const start = new Date(vn("2026-12-01", "06:00").getTime() + (n - i) * 3_600_000);
      return { ...D1, id: 1000 + i, startAt: start, endAt: plusMin(start, 60) };
    });
  const render7 = (n: number) =>
    renderEmail(
      { kind: "CUSTOMER_BOOKINGS_CANCELLED", recipient, bookings: many(n), reason: "x" },
      CTX,
    );
  const rowsOf = (text: string) => text.split("\n").filter((l) => l.startsWith("- "));

  it.each([46, 50])("%i dòng → đủ, không dòng 'và …'", (n) => {
    const out = render7(n);
    expect(rowsOf(out.text)).toHaveLength(n);
    expect(out.text).not.toContain("đơn khác – vui lòng liên hệ sân");
  });

  it.each([
    [51, 1],
    [120, 70],
  ])("%i dòng → 50 dòng + 'và %i đơn khác'", (n, rest) => {
    const out = render7(n);
    expect(rowsOf(out.text)).toHaveLength(TABLE_LIMIT);
    expect(out.text).toContain(`và ${rest} đơn khác – vui lòng liên hệ sân`);
    expect(out.subject).toBe(`Sân đã huỷ ${n} đơn của bạn`);
  });

  it("sắp theo startAt tăng dần", () => {
    const ids = rowsOf(render7(5).text).map((l) => /#(\d+)/.exec(l)?.[1]);
    expect(ids).toEqual(["1004", "1003", "1002", "1001", "1000"]);
  });

  it("sự kiện 2 với 12 buổi: đủ 12 dòng 'Buổi k/12'", () => {
    const out = renderEmail(
      { kind: "SERIES_CONFIRMED", recipient, series, sessions: sessionsOf(12) },
      CTX,
    );
    const rows = rowsOf(out.text);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toContain("Buổi 1/12");
    expect(rows[11]).toContain("Buổi 12/12");
  });
});

describe("email TC-027 – hạn huỷ [Q-QA-02]", () => {
  it("đơn 18:00 28/11 → hạn '18:00 27/11/2026'", () => {
    const out = renderEmail(samples()[0] as EmailData, CTX);
    expect(out.text).toContain("trước 18:00 27/11/2026");
    expect(out.text).not.toContain("không huỷ online được");
  });

  it("đặt lúc 10:15 cho 20:00 cùng ngày → câu 'không huỷ online được', không có hạn", () => {
    const start = vn("2026-11-25", "20:00");
    const out = renderEmail(
      {
        kind: "BOOKING_CONFIRMED",
        recipient,
        booking: { ...D1, startAt: start, endAt: plusMin(start, 60) },
        createdAt: N0,
      },
      CTX,
    );
    expect(out.text).toContain("Đơn này không huỷ online được vì còn dưới 24 giờ");
    expect(out.text).not.toContain("Hạn huỷ");
  });

  it("đúng biên: hạn huỷ = createdAt → không huỷ online được", () => {
    const start = new Date(N0.getTime() + 24 * 3_600_000);
    const out = renderEmail(
      {
        kind: "BOOKING_CONFIRMED",
        recipient,
        booking: { ...D1, startAt: start, endAt: plusMin(start, 60) },
        createdAt: N0,
      },
      CTX,
    );
    expect(out.text).toContain("không huỷ online được");
  });
});

describe("email TC-033 – lời chào 'Chào bạn,' ở mọi thư, không chèn họ tên (M-2)", () => {
  it.each(samples().map((d) => [d.kind, d] as const))("%s", (_kind, data) => {
    const out = renderEmail(data, CTX);
    expect(out.text.startsWith("Chào bạn,\n")).toBe(true);
    expect(out.html).toContain(">Chào bạn,</p>");
    expect(out.text.match(/Chào /g)).toHaveLength(1);
  });
});

describe("design 3.1 – các dòng riêng từng sự kiện", () => {
  it("sự kiện 3, 5 trên buổi của chuỗi có 'Buổi 3/8 của lịch định kỳ' [TL-5, Q-QA-05]", () => {
    const [, , mine, , admin] = samples();
    for (const data of [mine, admin]) {
      const out = renderEmail(
        { ...(data as EmailData), position: { k: 3, n: 8 } } as EmailData,
        CTX,
      );
      expect(out.text).toContain("Buổi 3/8 của lịch định kỳ");
    }
    // không thuộc chuỗi → không có dòng
    expect(renderEmail(mine as EmailData, CTX).text).not.toContain("của lịch định kỳ");
  });

  it("sự kiện 3: 'Huỷ lúc 10:15 25/11/2026', 'Không phát sinh phí'", () => {
    const out = renderEmail(samples()[2] as EmailData, CTX);
    expect(out.text).toContain("Huỷ lúc 10:15 25/11/2026");
    expect(out.text).toContain("Không phát sinh phí");
  });

  it("sự kiện 4: câu 'vẫn giữ vì còn dưới 24 giờ' cho buổi gần nhất", () => {
    const data = samples()[3] as Extract<EmailData, { kind: "SERIES_CANCELLED_BY_CUSTOMER" }>;
    const start = vn("2026-11-26", "18:00");
    const out = renderEmail(
      { ...data, kept: [{ startAt: start, endAt: plusMin(start, 90) }] },
      CTX,
    );
    expect(out.text).toContain("Buổi Thứ Năm 26/11/2026 vẫn giữ vì còn dưới 24 giờ");
  });

  it("sự kiện 5–7: lý do + liên hệ tên – địa chỉ cụm", () => {
    for (const data of samples().slice(4)) {
      const out = renderEmail(data, CTX);
      expect(out.text).toContain("Lý do: Sân bảo trì mặt sân");
      expect(out.text).toContain(
        "Mọi thắc mắc vui lòng liên hệ sân CLB Pickleball Sao Mai – 12 Lê Lợi, Quận 1",
      );
    }
  });

  it("sự kiện 7 nhiều cụm: mỗi cụm một dòng, mỗi cụm một lần, theo thứ tự xuất hiện [Q-QA-03]", () => {
    const bA = { ...D1, id: 1 };
    const bB = {
      ...D1,
      ...placeB,
      id: 2,
      startAt: vn("2026-11-27", "08:00"),
      endAt: vn("2026-11-27", "09:00"),
    };
    const bA2 = {
      ...D1,
      id: 3,
      startAt: vn("2026-11-30", "08:00"),
      endAt: vn("2026-11-30", "09:00"),
    };
    const out = renderEmail(
      { kind: "CUSTOMER_BOOKINGS_CANCELLED", recipient, bookings: [bA, bB, bA2], reason: "x" },
      CTX,
    );
    const lineA = "- CLB Pickleball Sao Mai – 12 Lê Lợi, Quận 1";
    const lineB = "- Nhà thi đấu Bình Minh – 5 Trần Phú, Quận 5";
    expect(out.text).toContain(`Mọi thắc mắc vui lòng liên hệ sân:\n${lineB}\n${lineA}`);
    expect(out.text.split(lineA)).toHaveLength(2);
  });
});

// account-tabs TC-927 (BR-14): chân thư có hướng dẫn tắt email chỉ ở nhóm tắt được (N1, N2)
describe("footerNote theo nhóm email", () => {
  const NOTE = "Bạn có thể tắt loại email này trong Hồ sơ → Thông báo";
  const OPTIONAL = [
    "BOOKING_CONFIRMED",
    "SERIES_CONFIRMED",
    "BOOKING_CANCELLED_BY_CUSTOMER",
    "SERIES_CANCELLED_BY_CUSTOMER",
  ];

  it.each(samples().map((d) => [d.kind, d] as const))("%s", (kind, data) => {
    const out = renderEmail(data, CTX);
    if (OPTIONAL.includes(kind)) {
      expect(out.html).toContain(NOTE);
      expect(out.text).toContain(NOTE);
      expect(out.text.indexOf(NOTE)).toBeLessThan(out.text.indexOf(FOOTER));
    } else {
      expect(out.html).not.toContain(NOTE);
      expect(out.text).not.toContain(NOTE);
    }
  });
});
