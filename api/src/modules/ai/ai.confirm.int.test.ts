import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import {
  type AiWorld,
  NOW,
  SAT,
  TOMORROW,
  aiWorld,
  bookInput,
  bookRow,
  cardVia,
  createHarness,
  directBookProposal,
  freezeNow,
  noOverlap,
  vn,
} from "../../../test/aiFixtures";
import { createCustomer, rule, setRules } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { mailsTo, resetMail, settled } from "../../../test/emailFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import * as bookingService from "../bookings/booking.service";
import { publishSlots } from "../browse/slots.events";

// Bấm nút trên thẻ: POST /api/ai/proposals/:id/confirm và /dismiss (TC-036..041, 042, 044, 046, 047,
// 050..052, 057, 061, 064, 067, 070, 098). Confirm gọi lại createBooking / cancelBooking có sẵn.
// Cần MySQL test. KHÔNG gọi Anthropic thật.
vi.mock("../browse/slots.events", async (importOriginal) => {
  const original = await importOriginal<typeof import("../browse/slots.events")>();
  return { ...original, publishSlots: vi.fn(original.publishSlots) };
});
vi.mock("../bookings/booking.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("../bookings/booking.service")>();
  return { ...original, createBooking: vi.fn(original.createBooking) };
});

let w: AiWorld;
const published = vi.mocked(publishSlots);
const EXPIRED_BODY = {
  error: { code: "PROPOSAL_EXPIRED", message: "Đề xuất đã hết hạn, bạn hỏi lại nhé" },
};
const UNKNOWN = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const slot = (court: { id: number }, from = "19:00", to = "21:00", date = TOMORROW) =>
  bookInput(court.id, date, from, to);
const bookingsOf = (userId: number) => prisma.booking.findMany({ where: { userId } });
const courtIds = () => [w.s1.id, w.s2.id];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  await resetMail();
  published.mockClear();
  w = await aiWorld();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.mocked(bookingService.createBooking).mockClear();
  await prisma.aiUsageDay.deleteMany({});
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("xác nhận ĐẶT", () => {
  it("TC-036 200: thẻ DONE + bookingId; đúng 1 đơn CONFIRMED của An, giá = giá trên thẻ; email; publishSlots sau commit", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    expect(await bookingsOf(w.an.user.id)).toHaveLength(0);
    published.mockClear();

    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const { card: done, booking } = res.body.data;
    expect(done).toMatchObject({
      id: card.id,
      kind: "BOOK",
      status: "DONE",
      bookingId: booking.id,
    });
    expect(booking).toMatchObject({
      courtId: w.s1.id,
      totalPrice: "360000",
      status: "CONFIRMED",
      startAt: vn(TOMORROW, "19:00").toISOString(),
    });
    const rows = await bookingsOf(w.an.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: BookingStatus.CONFIRMED });
    expect(rows[0]?.totalPrice.toString()).toBe(card.totalPrice);
    expect(rows[0]?.recurringId).toBeNull();
    expect(await noOverlap(courtIds())).toBe(true);

    // email xác nhận như đặt thường; lưới giờ real-time cập nhật đúng 1 lần
    await settled();
    expect(mailsTo(w.an.user.email)).toHaveLength(1);
    expect(published).toHaveBeenCalledTimes(1);
    expect(published).toHaveBeenCalledWith({ kind: "bookings", bookingIds: [booking.id] });
    // createBooking nhận đúng expectedPrice = giá trên thẻ
    expect(bookingService.createBooking).toHaveBeenCalledWith(
      w.an.user.id,
      expect.objectContaining({ courtId: w.s1.id, expectedPrice: "360000" }),
      expect.any(Date),
    );
  });

  it("TC-037 người khác đặt trước đúng khung → 409 BOOKING_CONFLICT, không đơn của An, đề xuất CLOSED (confirm lại 410)", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "19:00", "21:00");
    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: "BOOKING_CONFLICT",
      message: "Khung giờ này đã có người đặt, vui lòng chọn giờ khác",
    });
    expect(await bookingsOf(w.an.user.id)).toHaveLength(0);
    const again = await h.confirm(w.an.cookie, card.id);
    expect(again.status).toBe(410);
    expect(again.body).toEqual(EXPIRED_BODY);
    expect(await noOverlap(courtIds())).toBe(true);
  });

  it("TC-038 biên: đơn khác đã HUỶ cùng khung và đơn kết thúc đúng 19:00 không tính là trùng", async () => {
    const h = createHarness();
    await bookRow(w.binh.user.id, w.s1.id, TOMORROW, "19:00", "21:00", BookingStatus.CANCELLED);
    await bookRow(w.binh.user.id, w.s2.id, TOMORROW, "17:00", "19:00");
    const c1 = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    const c2 = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s2));
    expect((await h.confirm(w.an.cookie, c1.id)).status).toBe(200);
    expect((await h.confirm(w.an.cookie, c2.id)).status).toBe(200);
    expect(await noOverlap(courtIds())).toBe(true);
  });

  it("TC-040 / TC-041 giá đổi: 409 PRICE_CHANGED (giá mới + thẻ mới, về PENDING, +10 phút), bấm lại → đặt đúng giá mới", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    expect(card.totalPrice).toBe("360000");
    // Quản lý đổi bảng giá sau khi thẻ hiện: 17:00–23:00 thành 250.000 / giờ
    await prisma.priceRule.deleteMany({ where: { courtId: w.s1.id } });
    await setRules(w.s1.id, [rule("06:00", "17:00", 120_000), rule("17:00", "23:00", 250_000)]);
    vi.setSystemTime(new Date(NOW.getTime() + 4 * 60_000));

    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PRICE_CHANGED");
    expect(res.body.error.details.totalPrice).toBe("500000");
    expect(res.body.error.details.card).toMatchObject({
      id: card.id,
      status: "PENDING",
      totalPrice: "500000",
      expiresAt: new Date(NOW.getTime() + 4 * 60_000 + 10 * 60_000).toISOString(),
    });
    expect(await bookingsOf(w.an.user.id)).toHaveLength(0);

    const retry = await h.confirm(w.an.cookie, card.id);
    expect(retry.status).toBe(200);
    expect(retry.body.data.booking.totalPrice).toBe("500000");
    expect(retry.body.data.card.status).toBe("DONE");
    expect(await bookingsOf(w.an.user.id)).toHaveLength(1);
  });

  it("TC-042 thẻ tạo khi 9 đơn; An đặt thêm đơn thứ 10 trước khi bấm → 422 BOOKING_LIMIT_REACHED, CLOSED, không tạo đơn", async () => {
    for (let i = 0; i < 9; i++)
      await bookRow(
        w.an.user.id,
        w.s2.id,
        SAT,
        `${String(6 + i).padStart(2, "0")}:00`,
        `${String(7 + i).padStart(2, "0")}:00`,
      );
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    await bookRow(w.an.user.id, w.s2.id, SAT, "16:00", "17:00"); // đơn thứ 10
    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("BOOKING_LIMIT_REACHED");
    expect(await bookingsOf(w.an.user.id)).toHaveLength(10);
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(410);
  });

  it("TC-044 bấm lần 2 SAU khi đã DONE → 200 đúng kết quả cũ, không đơn mới, không email lần 2", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    const first = await h.confirm(w.an.cookie, card.id);
    const second = await h.confirm(w.an.cookie, card.id);
    expect(second.status).toBe(200);
    expect(second.body.data.card.bookingId).toBe(first.body.data.card.bookingId);
    expect(second.body.data).toEqual(first.body.data);
    expect(await bookingsOf(w.an.user.id)).toHaveLength(1);
    await settled();
    expect(mailsTo(w.an.user.email)).toHaveLength(1);
    expect(bookingService.createBooking).toHaveBeenCalledTimes(1);
  });

  it("TC-046 quá 10 phút → 410 PROPOSAL_EXPIRED cùng body với đề xuất không tồn tại; không tạo đơn", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    vi.setSystemTime(new Date(NOW.getTime() + 10 * 60_000 - 1));
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(200); // còn hiệu lực tới 9:59.999

    const other = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s2));
    vi.setSystemTime(new Date(Date.now() + 10 * 60_000)); // đúng mốc expiresAt: đã hết hạn
    const late = await h.confirm(w.an.cookie, other.id);
    const unknown = await h.confirm(w.an.cookie, UNKNOWN);
    expect(late.status).toBe(410);
    expect(late.body).toEqual(EXPIRED_BODY);
    expect(unknown.body).toEqual(late.body);
    expect(await bookingsOf(w.an.user.id)).toHaveLength(1);
  });

  it("TC-057 hệ thống bận (SERVER_BUSY) → 503, đề xuất về PENDING, không đơn dở; bấm lại được", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    vi.mocked(bookingService.createBooking).mockRejectedValueOnce(
      new AppError(503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"),
    );
    const busy = await h.confirm(w.an.cookie, card.id);
    expect(busy.status).toBe(503);
    expect(busy.body.error.code).toBe("SERVER_BUSY");
    expect(await bookingsOf(w.an.user.id)).toHaveLength(0);
    // lỗi lạ (không phải AppError) cũng không làm kẹt đề xuất
    vi.mocked(bookingService.createBooking).mockRejectedValueOnce(new Error("lỗi lạ"));
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(500);
    const retry = await h.confirm(w.an.cookie, card.id);
    expect(retry.status).toBe(200);
    expect(await bookingsOf(w.an.user.id)).toHaveLength(1);
  });

  it("tài khoản ngừng hoạt động sau khi hiện thẻ → 401 SESSION_EXPIRED, không đơn", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    await prisma.user.update({ where: { id: w.an.user.id }, data: { isActive: false } });
    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(401);
    expect(await bookingsOf(w.an.user.id)).toHaveLength(0);
  });
});

describe("xác nhận HUỶ", () => {
  const farBooking = (userId: number, courtId: number) =>
    bookRow(userId, courtId, TOMORROW, "18:00", "19:00"); // còn ~28 giờ

  it("TC-061 200: thẻ DONE, đơn CANCELLED, lịch sử CANCEL (CUSTOMER), cancelled_by đúng, có undo", async () => {
    const row = await farBooking(w.an.user.id, w.s1.id);
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_huy", { booking_id: row.id });
    expect(card).toMatchObject({ kind: "CANCEL", status: "PENDING", bookingId: row.id });
    published.mockClear();

    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(200);
    expect(res.body.data.card).toMatchObject({ status: "DONE", kind: "CANCEL", bookingId: row.id });
    expect(res.body.data.booking).toMatchObject({
      id: row.id,
      status: "CANCELLED",
      cancellable: false,
    });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: row.id } });
    expect(after).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "CUSTOMER",
      cancelledById: null,
    });
    const events = await prisma.bookingStatusEvent.findMany({ where: { bookingId: row.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "CANCEL",
      actorRole: Role.CUSTOMER,
      actorId: w.an.user.id,
      fromStatus: "CONFIRMED",
      toStatus: "CANCELLED",
    });
    const { undo } = res.body.data;
    expect(undo.eventId).toBe(events[0]?.id);
    expect(undo.undoUntil).toBe(new Date(NOW.getTime() + 15_000).toISOString());
    expect(published).toHaveBeenCalledWith({ kind: "bookings", bookingIds: [row.id] });
    await settled();
    // email huỷ gửi trễ để còn hoàn tác; tới hạn thì gửi đúng 1 lần
    expect(mailsTo(w.an.user.email).length).toBeLessThanOrEqual(1);
  });

  it("TC-064 thẻ tạo lúc còn 24h05, bấm khi còn 23h56 → 422 CANCEL_DEADLINE_PASSED, đơn vẫn CONFIRMED, CLOSED", async () => {
    const row = await prisma.booking.create({
      data: {
        userId: w.an.user.id,
        courtId: w.s1.id,
        startAt: new Date(NOW.getTime() + (24 * 60 + 5) * 60_000),
        endAt: new Date(NOW.getTime() + (25 * 60 + 5) * 60_000),
        status: "CONFIRMED",
        totalPrice: "100000",
      },
    });
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_huy", { booking_id: row.id });
    vi.setSystemTime(new Date(NOW.getTime() + 9 * 60_000));
    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("CANCEL_DEADLINE_PASSED");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      "CONFIRMED",
    );
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: row.id } })).toBe(0);
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(410);
  });

  it("TC-067 đơn đã bị huỷ ở nơi khác → 409 BOOKING_ALREADY_CANCELLED; đơn bị xoá → 404 NOT_FOUND; thẻ CLOSED", async () => {
    const h = createHarness();
    const a = await farBooking(w.an.user.id, w.s1.id);
    const b = await farBooking(w.an.user.id, w.s2.id);
    const cardA = await cardVia(h, w.an.cookie, "de_xuat_huy", { booking_id: a.id });
    const cardB = await cardVia(h, w.an.cookie, "de_xuat_huy", { booking_id: b.id });
    const other = await h.send("post", `/api/me/bookings/${a.id}/cancel`, w.an.cookie, {});
    expect(other.status).toBe(200);
    const resA = await h.confirm(w.an.cookie, cardA.id);
    expect(resA.status).toBe(409);
    expect(resA.body.error).toMatchObject({
      code: "BOOKING_ALREADY_CANCELLED",
      message: "Đơn này đã được huỷ trước đó",
    });
    await prisma.booking.delete({ where: { id: b.id } });
    const resB = await h.confirm(w.an.cookie, cardB.id);
    expect(resB.status).toBe(404);
    expect(resB.body.error.code).toBe("NOT_FOUND");
    expect((await h.confirm(w.an.cookie, cardA.id)).status).toBe(410);
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: a.id } })).toBe(1); // chỉ lần huỷ ở nơi khác
  });

  it("TC-070 'Giữ đơn' (dismiss thẻ huỷ) rồi confirm → 204 rồi 410; đơn vẫn CONFIRMED", async () => {
    const row = await farBooking(w.an.user.id, w.s1.id);
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_huy", { booking_id: row.id });
    expect((await h.dismiss(w.an.cookie, card.id)).status).toBe(204);
    const res = await h.confirm(w.an.cookie, card.id);
    expect(res.status).toBe(410);
    expect(res.body).toEqual(EXPIRED_BODY);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      "CONFIRMED",
    );
  });
});

describe("dismiss và quyền", () => {
  it("TC-047 dismiss rồi confirm → 410; dismiss lần 2 và id lạ → 204; dismiss thẻ đã DONE → 409 PROPOSAL_BUSY", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    expect((await h.dismiss(w.an.cookie, card.id)).status).toBe(204);
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(410);
    expect((await h.dismiss(w.an.cookie, card.id)).status).toBe(204);
    expect((await h.dismiss(w.an.cookie, UNKNOWN)).status).toBe(204);
    const done = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s2));
    expect((await h.confirm(w.an.cookie, done.id)).status).toBe(200);
    const busy = await h.dismiss(w.an.cookie, done.id);
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe("PROPOSAL_BUSY");
    expect(await bookingsOf(w.an.user.id)).toHaveLength(1);
  });

  it("TC-050 không cookie 401; Nhân viên / Quản lý 403; không tạo đơn", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    const staff = await createCustomer({ role: Role.STAFF });
    const admin = await createCustomer({ role: Role.ADMIN });
    expect((await h.confirm(undefined, card.id)).status).toBe(401);
    expect((await h.confirm(staff.cookie, card.id)).status).toBe(403);
    expect((await h.confirm(admin.cookie, card.id)).status).toBe(403);
    expect((await h.dismiss(undefined, card.id)).status).toBe(401);
    expect((await h.dismiss(staff.cookie, card.id)).status).toBe(403);
    expect(await prisma.booking.count({ where: { courtId: { in: courtIds() } } })).toBe(0);
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(200); // thẻ vẫn còn nguyên
  });

  it("TC-051 Bình confirm / dismiss thẻ của An: 410 giống hệt hết hạn; dismiss 204 nhưng thẻ An VẪN PENDING", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    const stolen = await h.confirm(w.binh.cookie, card.id);
    expect(stolen.status).toBe(410);
    expect(stolen.body).toEqual(EXPIRED_BODY);
    expect((await h.confirm(w.binh.cookie, UNKNOWN)).body).toEqual(stolen.body);
    expect((await h.dismiss(w.binh.cookie, card.id)).status).toBe(204);
    expect(await bookingsOf(w.binh.user.id)).toHaveLength(0);
    const mine = await h.confirm(w.an.cookie, card.id);
    expect(mine.status).toBe(200);
    expect(mine.body.data.booking.courtId).toBe(w.s1.id);
  });

  it("TC-052 :id không phải UUID → 400; body có trường lạ → 400 (thẻ không bị ảnh hưởng)", async () => {
    const h = createHarness();
    const card = await cardVia(h, w.an.cookie, "de_xuat_dat", slot(w.s1));
    for (const id of ["khong-phai-uuid", "123", "7c9e6679-7425-40de-944b"]) {
      const res = await h.confirm(w.an.cookie, id);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    const extra = await h.confirm(w.an.cookie, card.id, { expectedPrice: "1", userId: 1 });
    expect(extra.status).toBe(400);
    expect(extra.body.error.code).toBe("BAD_REQUEST");
    expect(await bookingsOf(w.an.user.id)).toHaveLength(0);
    expect((await h.confirm(w.an.cookie, card.id)).status).toBe(200);
  });

  it("TC-098 confirm không cần AI bật: AI tắt hoặc hết ngân sách vẫn xác nhận được, không gọi mô hình, không trừ lượt", async () => {
    for (const opts of [{ client: null }, { budgetMicroUsd: 0 }] as const) {
      const h = createHarness(opts);
      const price = "360000";
      const p = directBookProposal(
        h,
        w.an.user.id,
        { venue: w.venue, sportName: w.sportName },
        opts === undefined ? w.s1 : "client" in opts ? w.s1 : w.s2,
        TOMORROW,
        "19:00",
        "21:00",
        price,
      );
      const res = await h.confirm(w.an.cookie, p.id);
      expect(res.status).toBe(200);
      expect(h.fake.callCount).toBe(0);
    }
    expect(await bookingsOf(w.an.user.id)).toHaveLength(2);
  });
});
