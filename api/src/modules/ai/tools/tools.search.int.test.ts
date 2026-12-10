import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../../generated/prisma/enums";
import { AppError } from "../../../lib/errors";
import { formatVnd } from "../../../lib/vnFormat";
import { prisma } from "../../../lib/prisma";
import {
  type AiWorld,
  NOW,
  SAT,
  TODAY,
  TOMORROW,
  aiWorld,
  bookRow,
  callTool,
  createHarness,
  freezeNow,
  vn,
} from "../../../../test/aiFixtures";
import { ensureTestDatabase } from "../../../../test/db";
import { rule, setRules } from "../../../../test/bookingFixtures";
import { cleanupVenueData, createCourt, createVenue } from "../../../../test/venueFixtures";
import { quoteBooking } from "../../bookings/booking.service";
import * as browse from "../../browse/browse.service";

// Tool đọc: tim_san, gio_trong, bao_gia, chinh_sach, goi_y_nut (TC-002, 003, 004, 007..011, 015, 020).
// Cần MySQL test. "Bây giờ" = Thứ Năm 10/12/2026 14:05 giờ VN. Gọi thẳng tool (không qua HTTP).
vi.mock("../../bookings/booking.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../bookings/booking.service")>();
  return { ...original, quoteBooking: vi.fn(original.quoteBooking) };
});
vi.mock("../../browse/browse.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../browse/browse.service")>();
  return {
    ...original,
    getAvailability: vi.fn(original.getAvailability),
    listVenues: vi.fn(original.listVenues),
  };
});

let w: AiWorld;
const NBSP = " ";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  vi.mocked(browse.getAvailability).mockClear();
  vi.mocked(browse.listVenues).mockClear();
  vi.mocked(quoteBooking).mockClear();
  w = await aiWorld();
});
afterEach(async () => {
  vi.useRealTimers();
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

type SlotRow = {
  venue: { slug: string; name: string; address: string };
  court: { id: number; name: string; sport: string };
  start: string;
  end: string;
  price: string;
};

describe("tim_san", () => {
  it("TC-003 giá lấy từ quoteBooking của từng sân (giờ cao điểm 18:00–20:00 thứ Bảy)", async () => {
    const { run, body } = await callTool("tim_san", {
      ngay: SAT,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "18:00",
      thoi_luong_phut: 120,
    });
    expect(run.isError).toBe(false);
    const courts = body["courts"] as SlotRow[];
    expect(courts.map((c) => c.court.name).sort()).toEqual(["Sân 1", "Sân 2"]);
    for (const c of courts) {
      const quote = await quoteBooking({
        courtId: c.court.id,
        startAt: vn(SAT, "18:00"),
        endAt: vn(SAT, "20:00"),
      });
      expect(c.price).toBe(formatVnd(quote.totalPrice));
      expect(c.price).toBe(`360.000${NBSP}₫`);
      expect(c.start).toBe("18:00");
      expect(c.end).toBe("20:00");
      expect(c.venue).toEqual({
        slug: w.venue.slug,
        name: w.venue.name,
        address: w.venue.address,
      });
      expect(c.court.sport).toBe(w.sportName);
    }
    expect(body["ngay"]).toBe("12/12/2026");
  });

  it("giờ thường 10:00–11:00: giá 120.000 ₫ đúng bằng quoteBooking; tối đa 5 sân; links venue có slug thật", async () => {
    const { run, body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "10:00",
    });
    const courts = body["courts"] as SlotRow[];
    expect(courts.length).toBeGreaterThan(0);
    expect(courts.length).toBeLessThanOrEqual(5);
    expect(courts[0]?.price).toBe(`120.000${NBSP}₫`);
    expect(run.effects?.links).toEqual([
      { type: "venue", slug: w.venue.slug, label: `Xem sân ${w.venue.name}` },
    ]);
  });

  it("không nói giờ: lấy khung sớm nhất còn trống vừa thời lượng", async () => {
    const { body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      thoi_luong_phut: 90,
    });
    const courts = body["courts"] as SlotRow[];
    expect(courts[0]).toMatchObject({ start: "06:00", end: "07:30" });
  });

  it("hôm nay: khung đã qua giờ (14:05) không được gợi ý", async () => {
    const { body } = await callTool("tim_san", {
      ngay: TODAY,
      mon: w.sportName,
      khu_vuc: w.area,
    });
    const courts = body["courts"] as SlotRow[];
    expect(courts[0]?.start).toBe("14:30");
  });

  it("TC-004 ngày hôm qua → is_error kèm giới hạn tiếng Việt, KHÔNG gọi getAvailability / listVenues", async () => {
    for (const tool of ["tim_san", "gio_trong"]) {
      const { run, body } = await callTool(tool, {
        ngay: "2026-12-09",
        slug: w.venue.slug,
        khu_vuc: w.area,
      });
      expect(run.isError, tool).toBe(true);
      expect(body["code"]).toBe("THAM_SO_SAI");
      expect(String(body["message"])).toContain("13 ngày tới");
    }
    expect(browse.getAvailability).not.toHaveBeenCalled();
    expect(browse.listVenues).not.toHaveBeenCalled();
  });

  it("TC-007 kín khung 19:00–21:00 → courts rỗng, nearest ≤ 3 khung gần nhất còn trống cùng ngày", async () => {
    for (const court of [w.s1, w.s2]) {
      await bookRow(w.binh.user.id, court.id, TOMORROW, "19:00", "21:00");
    }
    const { run, body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "19:00",
      thoi_luong_phut: 120,
    });
    expect(run.isError).toBe(false);
    expect(body["courts"]).toEqual([]);
    const nearest = body["nearest"] as SlotRow[];
    expect(nearest.length).toBeGreaterThan(0);
    expect(nearest.length).toBeLessThanOrEqual(3);
    for (const n of nearest) {
      // không chồng lên khung 19:00–21:00 đã kín
      const startH = Number(n.start.slice(0, 2)) + Number(n.start.slice(3)) / 60;
      const endH = n.end === "24:00" ? 24 : Number(n.end.slice(0, 2)) + Number(n.end.slice(3)) / 60;
      expect(startH >= 21 || endH <= 19, `${n.start}–${n.end}`).toBe(true);
      expect(n.price).toMatch(/₫$/);
    }
    expect(String(body["ghi_chu"])).toContain("Không còn sân trống");
  });

  it("TC-008 cả ngày kín → nearest rỗng, không lỗi", async () => {
    for (const court of [w.s1, w.s2]) {
      for (const [from, to] of [
        ["06:00", "10:00"],
        ["10:00", "14:00"],
        ["14:00", "18:00"],
        ["18:00", "22:00"],
        ["22:00", "23:00"],
      ] as const) {
        await bookRow(w.binh.user.id, court.id, TOMORROW, from, to);
      }
    }
    const { run, body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "19:00",
    });
    expect(run.isError).toBe(false);
    expect(body["courts"]).toEqual([]);
    expect(body["nearest"]).toEqual([]);
  });

  it("TC-009 môn không khớp ('quần vợt') → is_error kèm danh sách môn thật, không gọi service tìm", async () => {
    const { run, body } = await callTool("tim_san", { ngay: TOMORROW, mon: "quần vợt" });
    expect(run.isError).toBe(true);
    expect(body["code"]).toBe("MON_KHONG_HOP_LE");
    expect(String(body["message"])).toContain(w.sportName);
    expect(browse.listVenues).not.toHaveBeenCalled();
  });

  it("môn khớp không dấu / không phân biệt hoa thường", async () => {
    const lower = w.sportName.toLowerCase();
    const { run } = await callTool("tim_san", { ngay: TOMORROW, mon: lower, khu_vuc: w.area });
    expect(run.isError).toBe(false);
  });

  it("không có tham số số người (TQ-5): tham số lạ bị bác", async () => {
    const { run, body } = await callTool("tim_san", { ngay: TOMORROW, so_nguoi: 4 });
    expect(run.isError).toBe(true);
    expect(body["code"]).toBe("THAM_SO_SAI");
  });
});

describe("tim_san: lỗi hệ thống và giới hạn", () => {
  it("quoteBooking ném lỗi lạ (DB lỗi) → tool_result is_error LOI_TAM_THOI, không trả danh sách rỗng", async () => {
    vi.mocked(quoteBooking).mockRejectedValueOnce(new Error("connection lost"));
    const { run, body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "10:00",
    });
    expect(run.isError).toBe(true);
    expect(body["code"]).toBe("LOI_TAM_THOI");
  });

  it("quoteBooking ném lỗi nghiệp vụ (4xx) → bỏ qua sân đó, sân khác vẫn trả", async () => {
    vi.mocked(quoteBooking).mockRejectedValueOnce(new AppError(404, "NOT_FOUND", "Không có sân"));
    const { run, body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "10:00",
    });
    expect(run.isError).toBe(false);
    expect((body["courts"] as SlotRow[]).length).toBe(1);
  });

  it("đủ 5 sân ở cụm đầu thì KHÔNG gọi getAvailability cho cụm kế tiếp", async () => {
    for (const name of ["Sân 3", "Sân 4", "Sân 5"]) {
      const c = await createCourt(w.venue.id, w.sport.id, { name, withPrices: false });
      await setRules(c.id, [rule("06:00", "23:00", 120_000)]);
    }
    const other = await createVenue({
      name: `QA Cụm ZZZ ${w.tag}`,
      address: `Địa chỉ ${w.tag} Quận 7`,
      openTime: "06:00",
      closeTime: "23:00",
    });
    const oc = await createCourt(other.id, w.sport.id, { name: "Sân 1", withPrices: false });
    await setRules(oc.id, [rule("06:00", "23:00", 120_000)]);

    const { body } = await callTool("tim_san", {
      ngay: TOMORROW,
      mon: w.sportName,
      khu_vuc: w.area,
      gio_bat_dau: "10:00",
    });
    expect((body["courts"] as SlotRow[]).length).toBe(5);
    expect(vi.mocked(browse.getAvailability)).toHaveBeenCalledTimes(1);
  });
});

describe("gio_trong", () => {
  it("TC-010 đơn huỷ không tính, chạm mép không trùng, tối đa 8 khoảng / sân", async () => {
    await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "18:00", "19:00", BookingStatus.CONFIRMED);
    await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "19:00", "20:00", BookingStatus.CANCELLED);
    const { run, body } = await callTool("gio_trong", { slug: w.venue.slug, ngay: TOMORROW });
    expect(run.isError).toBe(false);
    const courts = body["courts"] as Array<{ name: string; gio_trong: string[] }>;
    const s1 = courts.find((c) => c.name === "Sân 1");
    const s2 = courts.find((c) => c.name === "Sân 2");
    expect(s1?.gio_trong).toEqual(["06:00–18:00", "19:00–23:00"]);
    expect(s2?.gio_trong).toEqual(["06:00–23:00"]);
    expect(run.effects?.links).toEqual([
      { type: "venue", slug: w.venue.slug, label: `Xem sân ${w.venue.name}` },
    ]);
  });

  it("nhiều hơn 8 khoảng → chỉ trả 8", async () => {
    for (const h of [6, 8, 10, 12, 14, 16, 18, 20, 22]) {
      const from = `${String(h).padStart(2, "0")}:00`;
      const to = `${String(h + 1).padStart(2, "0")}:00`;
      await bookRow(w.binh.user.id, w.s2.id, TOMORROW, from, to);
    }
    const { body } = await callTool("gio_trong", { slug: w.venue.slug, ngay: TOMORROW });
    const s2 = (body["courts"] as Array<{ name: string; gio_trong: string[] }>).find(
      (c) => c.name === "Sân 2",
    );
    expect(s2?.gio_trong).toHaveLength(8);
  });

  it("thoi_luong_phut bỏ khoảng ngắn hơn; slug không có → VENUE_NOT_FOUND", async () => {
    await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "08:00", "22:00");
    const { body } = await callTool("gio_trong", {
      slug: w.venue.slug,
      ngay: TOMORROW,
      thoi_luong_phut: 90,
    });
    const s1 = (body["courts"] as Array<{ name: string; gio_trong: string[] }>).find(
      (c) => c.name === "Sân 1",
    );
    expect(s1?.gio_trong).toEqual(["06:00–08:00"]); // 22:00–23:00 chỉ 60 phút nên bị bỏ
    const missing = await callTool("gio_trong", { slug: "khong-co-cum-nay", ngay: TOMORROW });
    expect(missing.run.isError).toBe(true);
    expect(missing.body["code"]).toBe("VENUE_NOT_FOUND");
  });
});

describe("bao_gia", () => {
  it("TC-002 bằng đúng GET /api/bookings/quote (cùng sân, cùng khung 18:00–20:00 thứ Bảy)", async () => {
    const { run, body } = await callTool("bao_gia", {
      court_id: w.s1.id,
      ngay: SAT,
      gio_bat_dau: "18:00",
      gio_ket_thuc: "20:00",
    });
    expect(run.isError).toBe(false);
    const harness = createHarness();
    const res = await harness.send(
      "get",
      `/api/bookings/quote?courtId=${w.s1.id}&startAt=${encodeURIComponent(vn(SAT, "18:00").toISOString())}&endAt=${encodeURIComponent(vn(SAT, "20:00").toISOString())}`,
    );
    expect(res.status).toBe(200);
    expect(body["totalPrice"]).toBe(formatVnd(res.body.data.totalPrice as string));
    const breakdown = body["breakdown"] as Array<{ start: string; end: string; amount: string }>;
    const expected = (
      res.body.data.breakdown as Array<{ start: string; end: string; amount: string }>
    ).map((b) => ({ start: b.start, end: b.end, amount: formatVnd(b.amount) }));
    expect(breakdown.map((b) => ({ start: b.start, end: b.end, amount: b.amount }))).toEqual(
      expected,
    );
    expect(body).toMatchObject({
      court: { id: w.s1.id, name: "Sân 1", sport: w.sportName },
      venue: { slug: w.venue.slug, name: w.venue.name },
      ngay: "12/12/2026",
      start: "18:00",
      end: "20:00",
      durationMinutes: 120,
    });
  });

  it("lỗi service giữ mã: giờ quá khứ PAST_TIME, ngoài giờ mở cửa, sân không có", async () => {
    const past = await callTool("bao_gia", {
      court_id: w.s1.id,
      ngay: TODAY,
      gio_bat_dau: "10:00",
      gio_ket_thuc: "11:00",
    });
    expect(past.body["code"]).toBe("PAST_TIME");
    const outside = await callTool("bao_gia", {
      court_id: w.s1.id,
      ngay: TOMORROW,
      gio_bat_dau: "04:00",
      gio_ket_thuc: "05:00",
    });
    expect(outside.body["code"]).toBe("OUTSIDE_OPENING_HOURS");
    const none = await callTool("bao_gia", {
      court_id: 2_000_000_000,
      ngay: TOMORROW,
      gio_bat_dau: "10:00",
      gio_ket_thuc: "11:00",
    });
    expect(none.run.isError).toBe(true);
  });

  it("23:00–24:00 hợp lệ ở cụm mở tới 24:00 (ADR-0004)", async () => {
    await prisma.venue.update({ where: { id: w.venue.id }, data: { closeTime: "24:00" } });
    await prisma.priceRule.updateMany({
      where: { courtId: w.s1.id, endTime: "23:00" },
      data: { endTime: "24:00" },
    });
    const { run, body } = await callTool("bao_gia", {
      court_id: w.s1.id,
      ngay: TOMORROW,
      gio_bat_dau: "23:00",
      gio_ket_thuc: "24:00",
    });
    expect(run.isError).toBe(false);
    expect(body).toMatchObject({ start: "23:00", end: "24:00", durationMinutes: 60 });
  });
});

describe("chinh_sach, goi_y_nut", () => {
  it("TC-015 huy_don: chữ có '24 giờ' từ CANCEL_NOTICE_HOURS, link path /chinh-sach-huy-don", async () => {
    const { run, body } = await callTool("chinh_sach", { chu_de: "huy_don" });
    expect(run.isError).toBe(false);
    expect(String(body["noi_dung"])).toContain("24 giờ");
    expect(run.effects?.links).toEqual([
      { type: "path", href: "/chinh-sach-huy-don", label: "Xem chính sách huỷ đơn" },
    ]);
  });

  it("TC-020 goi_y_nut: gap_nhan_vien → action handoff, không thẻ, không ghi đơn", async () => {
    const before = await prisma.booking.count();
    const handoff = await callTool("goi_y_nut", { loai: "gap_nhan_vien" });
    expect(handoff.run.effects).toEqual({ action: "handoff" });
    const login = await callTool("goi_y_nut", { loai: "dang_nhap" });
    expect(login.run.effects).toEqual({ action: "login" });
    expect(await prisma.booking.count()).toBe(before);
  });
});

describe("TC-011 kết quả tool không lộ dữ liệu thừa", () => {
  it("không có mô tả cụm, email, SĐT, userId của người khác", async () => {
    const marker = "MO-TA-NOI-BO-KHONG-DUOC-LO";
    await prisma.venue.update({ where: { id: w.venue.id }, data: { description: marker } });
    await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    const outputs = [
      await callTool("tim_san", { ngay: TOMORROW, mon: w.sportName, khu_vuc: w.area }),
      await callTool("gio_trong", { slug: w.venue.slug, ngay: TOMORROW }),
      await callTool("bao_gia", {
        court_id: w.s1.id,
        ngay: TOMORROW,
        gio_bat_dau: "18:00",
        gio_ket_thuc: "19:00",
      }),
      await callTool("chinh_sach", { chu_de: "lien_he" }),
    ];
    for (const { run } of outputs) {
      const text = run.content;
      expect(text).not.toContain(marker);
      expect(text).not.toContain(w.binh.user.email);
      expect(text).not.toContain(w.an.user.email);
      expect(text).not.toMatch(/"(description|email|phone|userId|user_id|passwordHash)"/);
      expect(text).not.toMatch(/\b0\d{9}\b/);
    }
  });
});

describe("TC-012 múi giờ", () => {
  afterEach(() => {
    delete process.env["TZ"];
  });

  it.each(["UTC", "America/New_York"])(
    "tim_san 'tối mai' đúng ngày VN, giờ HH:mm VN (TZ=%s)",
    async (tz) => {
      process.env["TZ"] = tz;
      // 23:30 giờ VN ngày 10/12 (= 16:30 UTC): "mai" vẫn là 11/12 giờ VN
      vi.setSystemTime(new Date("2026-12-10T16:30:00.000Z"));
      const { run, body } = await callTool("tim_san", {
        ngay: TOMORROW,
        mon: w.sportName,
        khu_vuc: w.area,
        gio_bat_dau: "18:00",
        thoi_luong_phut: 120,
      });
      expect(run.isError).toBe(false);
      const courts = body["courts"] as SlotRow[];
      expect(courts[0]).toMatchObject({ start: "18:00", end: "20:00" });
      expect(body["ngay"]).toBe("11/12/2026");
      // khung 18:00 giờ VN = 11:00 UTC của cùng ngày
      const quote = await quoteBooking({
        courtId: courts[0]!.court.id,
        startAt: new Date("2026-12-11T11:00:00.000Z"),
        endAt: new Date("2026-12-11T13:00:00.000Z"),
      });
      expect(courts[0]?.price).toBe(formatVnd(quote.totalPrice));
    },
  );

  it("NOW cố định dùng được ở cả hai múi giờ", () => {
    expect(NOW.toISOString()).toBe("2026-12-10T07:05:00.000Z");
  });
});
