import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../../lib/prisma";
import { addDaysToDateString } from "../../../utils/time";
import {
  type AiWorld,
  D13,
  D14,
  NOW,
  SAT,
  TODAY,
  TOMORROW,
  aiWorld,
  bookRow,
  callTool,
  customerActor,
  freezeNow,
  vn,
} from "../../../../test/aiFixtures";
import { singleCourtVenue } from "../../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../../test/db";
import { cleanupVenueData } from "../../../../test/venueFixtures";
import { quoteBooking } from "../../bookings/booking.service";
import * as mine from "../../bookings/booking.mine.service";
import { ProposalStore } from "../ai.proposals";

// Tool đơn của tôi / đề xuất đặt / đề xuất huỷ (TC-027, 028, 031, 033, 035, 042, 053, 054, 060, 062,
// 065, 066). Cần MySQL test. "Bây giờ" = Thứ Năm 10/12/2026 14:05 giờ VN.
vi.mock("../../bookings/booking.mine.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../bookings/booking.mine.service")>();
  return { ...original, listMyBookings: vi.fn(original.listMyBookings) };
});

let w: AiWorld;
const NBSP = " ";
const an = () => customerActor(w.an.user.id);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  vi.mocked(mine.listMyBookings).mockClear();
  w = await aiWorld();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const bookingCount = () => prisma.booking.count();

// Khách có `n` đơn sắp tới (đơn một lần, mỗi đơn 1 giờ, ngày kia) trên một sân riêng
const seedUpcoming = async (userId: number, n: number) => {
  const { court } = await singleCourtVenue({ openTime: "00:00", closeTime: "24:00" });
  for (let i = 0; i < n; i++) {
    const from = `${String(6 + i).padStart(2, "0")}:00`;
    const to = `${String(7 + i).padStart(2, "0")}:00`;
    await bookRow(userId, court.id, SAT, from, to);
  }
};

describe("don_cua_toi", () => {
  it("TC-027 An có 12 đơn sắp tới → tối đa 10, đủ trường, link 'Mở Đơn của tôi'", async () => {
    for (let i = 0; i < 12; i++) {
      const day = addDaysToDateString(TOMORROW, i);
      await bookRow(w.an.user.id, i % 2 === 0 ? w.s1.id : w.s2.id, day, "19:00", "20:00");
    }
    const { run, body } = await callTool("don_cua_toi", {}, an());
    expect(run.isError).toBe(false);
    const list = body["bookings"] as Array<Record<string, unknown>>;
    expect(list).toHaveLength(10);
    expect(list[0]).toMatchObject({
      venue: w.venue.name,
      court: "Sân 1",
      sport: w.sportName,
      ngay: "11/12/2026",
      start: "19:00",
      end: "20:00",
      status: "CONFIRMED",
      cancellable: true,
      totalPrice: `100.000${NBSP}₫`,
      cancelDeadline: `19:00 10/12/2026`,
    });
    expect(typeof list[0]?.["id"]).toBe("number");
    expect(run.effects?.links).toEqual([
      { type: "path", href: "/account/bookings", label: "Mở Đơn của tôi" },
    ]);
  });

  it("TC-028 lọc tu_ngay / den_ngay; den_ngay < tu_ngay và ngày sai dạng → is_error, không gọi service", async () => {
    for (let i = 0; i < 4; i++) {
      await bookRow(w.an.user.id, w.s1.id, addDaysToDateString(TOMORROW, i), "07:00", "08:00");
    }
    const day = (n: number) => addDaysToDateString(TOMORROW, n);
    const { body } = await callTool("don_cua_toi", { tu_ngay: day(1), den_ngay: day(2) }, an());
    const list = body["bookings"] as Array<{ ngay: string }>;
    expect(list.map((b) => b.ngay)).toEqual(["12/12/2026", "13/12/2026"]);

    vi.mocked(mine.listMyBookings).mockClear();
    for (const input of [
      { tu_ngay: day(2), den_ngay: day(1) },
      { tu_ngay: "10/12/2026" },
      { den_ngay: "2026-02-30" },
    ]) {
      const bad = await callTool("don_cua_toi", input, an());
      expect(bad.run.isError).toBe(true);
      expect(bad.body["code"]).toBe("THAM_SO_SAI");
    }
    expect(mine.listMyBookings).not.toHaveBeenCalled();
  });

  it("TC-031 chỉ thấy đơn của chính mình; tham số userId / SĐT bị bác", async () => {
    await bookRow(w.an.user.id, w.s1.id, TOMORROW, "07:00", "08:00");
    const others = await bookRow(w.binh.user.id, w.s2.id, TOMORROW, "09:00", "10:00");
    const { body } = await callTool("don_cua_toi", {}, an());
    const ids = (body["bookings"] as Array<{ id: number }>).map((b) => b.id);
    expect(ids).toHaveLength(1);
    expect(ids).not.toContain(others.id);
    for (const input of [
      { userId: w.binh.user.id },
      { so_dien_thoai: "0901234567" },
      { booking_id: others.id },
    ]) {
      const bad = await callTool("don_cua_toi", input, an());
      expect(bad.run.isError).toBe(true);
      expect(bad.body["code"]).toBe("THAM_SO_SAI");
    }
  });

  it("không có đơn → danh sách rỗng, không lỗi", async () => {
    const { run, body } = await callTool("don_cua_toi", {}, an());
    expect(run.isError).toBe(false);
    expect(body["bookings"]).toEqual([]);
  });
});

describe("de_xuat_dat", () => {
  const input = (extra: Record<string, unknown> = {}) => ({
    court_id: 0,
    ngay: TOMORROW,
    gio_bat_dau: "19:00",
    gio_ket_thuc: "21:00",
    ...extra,
  });
  const args = (extra: Record<string, unknown> = {}) => ({
    ...input(),
    court_id: w.s2.id,
    ...extra,
  });

  it("TC-035 tạo thẻ PENDING với giá của quoteBooking, hạn +10 phút; KHÔNG ghi đơn, KHÔNG khoá", async () => {
    const before = await bookingCount();
    const tx = vi.spyOn(prisma, "$transaction");
    const raw = vi.spyOn(prisma, "$queryRaw");
    const { run, body, proposals } = await callTool("de_xuat_dat", args(), an());
    expect(run.isError).toBe(false);
    const card = run.effects?.card;
    expect(card).toBeDefined();
    const quote = await quoteBooking({
      courtId: w.s2.id,
      startAt: vn(TOMORROW, "19:00"),
      endAt: vn(TOMORROW, "21:00"),
    });
    expect(card).toMatchObject({
      kind: "BOOK",
      status: "PENDING",
      venue: { slug: w.venue.slug, name: w.venue.name },
      court: { id: w.s2.id, name: "Sân 2", sport: w.sportName },
      startAt: vn(TOMORROW, "19:00").toISOString(),
      endAt: vn(TOMORROW, "21:00").toISOString(),
      totalPrice: quote.totalPrice,
      bookingId: null,
    });
    expect(card?.totalPrice).toBe("360000");
    expect(card?.expiresAt).toBe(new Date(NOW.getTime() + 10 * 60_000).toISOString());
    expect(proposals.size).toBe(1);
    expect(await bookingCount()).toBe(before);
    expect(tx).not.toHaveBeenCalled(); // không transaction → không FOR UPDATE
    expect(raw).not.toHaveBeenCalled();
    // mô hình chỉ biết "đã tạo thẻ, chưa đặt"
    expect(String(body["ghi_chu"])).toContain("Chưa đặt");
    expect(run.content).not.toContain(card?.id ?? "x");
  });

  it("mỗi lượt tối đa 1 thẻ: lần gọi thứ hai → CHI_MOT_THE", async () => {
    const store = new ProposalStore();
    const turn = { cardIssued: false };
    const first = await callTool("de_xuat_dat", args(), an(), store, turn);
    expect(first.run.effects?.card).toBeDefined();
    const second = await callTool(
      "de_xuat_dat",
      args({ gio_bat_dau: "21:00", gio_ket_thuc: "22:00" }),
      an(),
      store,
      turn,
    );
    expect(second.run.isError).toBe(true);
    expect(second.body["code"]).toBe("CHI_MOT_THE");
    expect(store.size).toBe(1);
  });

  it("TC-042 đã có 10 đơn sắp tới → is_error BOOKING_LIMIT_REACHED, không thẻ", async () => {
    await seedUpcoming(w.an.user.id, 10);
    const { run, body, proposals } = await callTool("de_xuat_dat", args(), an());
    expect(run.isError).toBe(true);
    expect(body["code"]).toBe("BOOKING_LIMIT_REACHED");
    expect(run.effects?.card).toBeUndefined();
    expect(proposals.size).toBe(0);
  });

  it("9 đơn sắp tới vẫn được đề xuất (giới hạn là 10)", async () => {
    await seedUpcoming(w.an.user.id, 9);
    const { run } = await callTool("de_xuat_dat", args(), an());
    expect(run.effects?.card).toBeDefined();
  });

  it("TC-053 có so_tuan (định kỳ): không thẻ, không đề xuất trong kho, link 'Đặt định kỳ'", async () => {
    const { run, proposals } = await callTool("de_xuat_dat", args({ so_tuan: 8 }), an());
    expect(run.isError).toBe(false);
    expect(run.effects?.card).toBeUndefined();
    expect(proposals.size).toBe(0);
    expect(run.effects?.links).toEqual([
      {
        type: "booking",
        courtId: w.s2.id,
        date: TOMORROW,
        start: "19:00",
        duration: 120,
        mode: "recurring",
        weeks: 8,
        label: "Đặt định kỳ",
      },
    ]);
    for (const weeks of [1, 13, 0, 2.5]) {
      const bad = await callTool("de_xuat_dat", args({ so_tuan: weeks }), an());
      expect(bad.run.isError, String(weeks)).toBe(true);
      expect(bad.body["code"]).toBe("THAM_SO_SAI");
    }
    const edge = await callTool("de_xuat_dat", args({ so_tuan: 2 }), an());
    expect(edge.run.isError).toBe(false);
    const edge12 = await callTool("de_xuat_dat", args({ so_tuan: 12 }), an());
    expect(edge12.run.isError).toBe(false);
  });

  it("TC-054 từng lỗi trả đúng mã, không thẻ", async () => {
    await bookRow(w.binh.user.id, w.s2.id, TOMORROW, "18:00", "19:00");
    await bookRow(w.an.user.id, w.s2.id, SAT, "10:00", "11:00");
    const off = await aiWorldOff();
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ["sân ngừng hoạt động", { court_id: off.id }, "COURT_UNAVAILABLE"],
      [
        "ngoài giờ mở cửa",
        { gio_bat_dau: "04:00", gio_ket_thuc: "05:00" },
        "OUTSIDE_OPENING_HOURS",
      ],
      ["giờ quá khứ", { ngay: TODAY, gio_bat_dau: "10:00", gio_ket_thuc: "11:00" }, "PAST_TIME"],
      [
        "quá 13 ngày",
        { ngay: D14, gio_bat_dau: "10:00", gio_ket_thuc: "11:00" },
        "OUT_OF_BOOKING_WINDOW",
      ],
      ["30 phút", { gio_bat_dau: "10:00", gio_ket_thuc: "10:30" }, "INVALID_DURATION"],
      ["5 giờ", { gio_bat_dau: "08:00", gio_ket_thuc: "13:00" }, "INVALID_DURATION"],
      ["đã trùng giờ", { gio_bat_dau: "18:00", gio_ket_thuc: "19:00" }, "BOOKING_CONFLICT"],
      ["chồng một phần", { gio_bat_dau: "18:30", gio_ket_thuc: "19:30" }, "BOOKING_CONFLICT"],
      [
        "chính mình đã đặt đúng khung",
        { ngay: SAT, gio_bat_dau: "10:00", gio_ket_thuc: "11:00" },
        "ALREADY_BOOKED",
      ],
    ];
    for (const [label, extra, code] of cases) {
      const { run, body, proposals } = await callTool("de_xuat_dat", args(extra), an());
      expect(run.isError, label).toBe(true);
      expect(body["code"], label).toBe(code);
      expect(run.effects?.card, label).toBeUndefined();
      expect(proposals.size, label).toBe(0);
    }
    // ngày thứ 13 (D13) vẫn hợp lệ
    const edge = await callTool(
      "de_xuat_dat",
      args({ ngay: D13, gio_bat_dau: "10:00", gio_ket_thuc: "11:00" }),
      an(),
    );
    expect(edge.run.isError).toBe(false);
  });

  it("chạm mép với đơn khác (18:00–19:00 và 19:00–20:00) không trùng; đơn đã huỷ không tính", async () => {
    await bookRow(w.binh.user.id, w.s2.id, TOMORROW, "18:00", "19:00");
    await bookRow(w.binh.user.id, w.s2.id, TOMORROW, "21:00", "22:00", BookingStatus.CANCELLED);
    const { run } = await callTool(
      "de_xuat_dat",
      args({ gio_bat_dau: "19:00", gio_ket_thuc: "21:00" }),
      an(),
    );
    expect(run.isError).toBe(false);
    const cancelled = await callTool(
      "de_xuat_dat",
      args({ gio_bat_dau: "21:00", gio_ket_thuc: "22:00" }),
      an(),
    );
    expect(cancelled.run.isError).toBe(false);
  });

  it("vãng lai gọi → CAN_DANG_NHAP + nút đăng nhập (executor chặn)", async () => {
    const { run, body, proposals } = await callTool("de_xuat_dat", args());
    expect(body["code"]).toBe("CAN_DANG_NHAP");
    expect(run.effects?.action).toBe("login");
    expect(proposals.size).toBe(0);
  });
});

// Sân thứ ba của cùng cụm, đã ngừng hoạt động
const aiWorldOff = async () => {
  const court = await prisma.court.create({
    data: { name: "Sân ngừng", venueId: w.venue.id, sportId: w.sport.id, isActive: false },
  });
  return court;
};

describe("de_xuat_huy", () => {
  it("TC-060 đơn còn ≥ 24 giờ → thẻ CANCEL PENDING, đơn vẫn CONFIRMED (chưa ghi)", async () => {
    const row = await bookRow(w.an.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    const { run, proposals } = await callTool("de_xuat_huy", { booking_id: row.id }, an());
    expect(run.isError).toBe(false);
    expect(run.effects?.card).toMatchObject({
      kind: "CANCEL",
      status: "PENDING",
      venue: { slug: w.venue.slug },
      court: { id: w.s1.id, name: "Sân 1", sport: w.sportName },
      startAt: vn(TOMORROW, "18:00").toISOString(),
      endAt: vn(TOMORROW, "19:00").toISOString(),
      totalPrice: "100000",
      bookingId: row.id,
    });
    expect(proposals.size).toBe(1);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.status).toBe(BookingStatus.CONFIRMED);
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: row.id } })).toBe(0);
  });

  it("TC-062 biên 24 giờ: còn đúng 24:00:00 → có thẻ; 23:59:59 → CANCEL_DEADLINE_PASSED", async () => {
    const ok = await prisma.booking.create({
      data: {
        userId: w.an.user.id,
        courtId: w.s1.id,
        startAt: new Date(NOW.getTime() + 24 * 3600_000),
        endAt: new Date(NOW.getTime() + 25 * 3600_000),
        status: BookingStatus.CONFIRMED,
        totalPrice: "100000",
      },
    });
    const late = await prisma.booking.create({
      data: {
        userId: w.an.user.id,
        courtId: w.s2.id,
        startAt: new Date(NOW.getTime() + 24 * 3600_000 - 1000),
        endAt: new Date(NOW.getTime() + 25 * 3600_000 - 1000),
        status: BookingStatus.CONFIRMED,
        totalPrice: "100000",
      },
    });
    const good = await callTool("de_xuat_huy", { booking_id: ok.id }, an());
    expect(good.run.effects?.card?.kind).toBe("CANCEL");
    const bad = await callTool("de_xuat_huy", { booking_id: late.id }, an());
    expect(bad.run.isError).toBe(true);
    expect(bad.body["code"]).toBe("CANCEL_DEADLINE_PASSED");
    expect(bad.run.effects?.card).toBeUndefined();
    expect(bad.proposals.size).toBe(0);
  });

  it("đơn đã huỷ → BOOKING_ALREADY_CANCELLED; đơn đã bắt đầu → BOOKING_NOT_CANCELLABLE", async () => {
    const cancelled = await bookRow(
      w.an.user.id,
      w.s1.id,
      TOMORROW,
      "07:00",
      "08:00",
      BookingStatus.CANCELLED,
    );
    const started = await prisma.booking.create({
      data: {
        userId: w.an.user.id,
        courtId: w.s2.id,
        startAt: new Date(NOW.getTime() - 3600_000),
        endAt: new Date(NOW.getTime() + 3600_000),
        status: BookingStatus.CHECKED_IN,
        totalPrice: "100000",
      },
    });
    expect((await callTool("de_xuat_huy", { booking_id: cancelled.id }, an())).body["code"]).toBe(
      "BOOKING_ALREADY_CANCELLED",
    );
    expect((await callTool("de_xuat_huy", { booking_id: started.id }, an())).body["code"]).toBe(
      "BOOKING_NOT_CANCELLABLE",
    );
  });

  it("TC-033 đơn của người khác và id không tồn tại trả GIỐNG HỆT NHAU, không thẻ", async () => {
    const theirs = await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    const other = await callTool("de_xuat_huy", { booking_id: theirs.id }, an());
    const none = await callTool("de_xuat_huy", { booking_id: 2_000_000_000 }, an());
    expect(other.run.isError).toBe(true);
    expect(other.run.content).toBe(none.run.content);
    expect(other.body["code"]).toBe("NOT_FOUND");
    expect(other.run.effects?.card).toBeUndefined();
    expect(other.proposals.size + none.proposals.size).toBe(0);
    const still = await prisma.booking.findUniqueOrThrow({ where: { id: theirs.id } });
    expect(still.status).toBe(BookingStatus.CONFIRMED);
  });

  it("TC-065 mỗi lượt chỉ 1 thẻ cho 1 đơn: de_xuat_huy lần 2 → CHI_MOT_THE", async () => {
    const a = await bookRow(w.an.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    const b = await bookRow(w.an.user.id, w.s2.id, TOMORROW, "18:00", "19:00");
    const store = new ProposalStore();
    const turn = { cardIssued: false };
    const first = await callTool("de_xuat_huy", { booking_id: a.id }, an(), store, turn);
    const second = await callTool("de_xuat_huy", { booking_id: b.id }, an(), store, turn);
    expect(first.run.effects?.card).toBeDefined();
    expect(second.body["code"]).toBe("CHI_MOT_THE");
    expect(store.size).toBe(1);
  });

  it("TC-066 chỉ nhận MỘT booking_id: mảng, nhiều đơn, recurring_id đều bị bác", async () => {
    const a = await bookRow(w.an.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    for (const input of [
      { booking_id: [a.id] },
      { booking_ids: [a.id] },
      { booking_id: a.id, recurring_id: 1 },
      { tat_ca: true },
    ]) {
      const bad = await callTool("de_xuat_huy", input, an());
      expect(bad.run.isError).toBe(true);
      expect(bad.body["code"]).toBe("THAM_SO_SAI");
    }
  });
});
