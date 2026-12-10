import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { createRateLimiter } from "../../middlewares/rateLimit";
import {
  type AiWorld,
  TOMORROW,
  aiWorld,
  bookInput,
  bookRow,
  cardVia,
  createHarness,
  freezeNow,
  vn,
} from "../../../test/aiFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { resetMail } from "../../../test/emailFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { isSharedAccount, resetSharedAccountCache } from "../chat/chat.shared";
import { textStep, toolUseBlock, toolUseStep } from "./model/fake";
import { bookingRateKey } from "../bookings/booking.rateLimit";
import { customerCancelRateKey } from "../me/me.rateLimit";

// Giới hạn dùng chung với trang đặt sân / Đơn của tôi (TC-055, TC-056, TC-069). Cần MySQL test.
let w: AiWorld;

const small = (
  limit: number,
  keyGenerator: Parameters<typeof createRateLimiter>[0]["keyGenerator"],
) =>
  createRateLimiter({
    windowMs: 15 * 60_000,
    limit,
    message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    ...(keyGenerator ? { keyGenerator } : {}),
  });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  await resetMail();
  w = await aiWorld();
});
afterEach(async () => {
  vi.useRealTimers();
  resetSharedAccountCache();
  await prisma.aiUsageDay.deleteMany({});
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("TC-056 confirm ĐẶT chung bộ đếm bookingLimiter với POST /api/bookings", () => {
  it("đủ hạn mức bằng POST /api/bookings thì confirm → 429, đề xuất về PENDING (hết cửa sổ thì bấm lại được)", async () => {
    const limiter = small(3, bookingRateKey);
    const h = createHarness({ bookingLimiter: limiter });
    const card = await cardVia(
      h,
      w.an.cookie,
      "de_xuat_dat",
      bookInput(w.s1.id, TOMORROW, "19:00", "21:00"),
    );
    // 3 request tới POST /api/bookings (kể cả bị từ chối) đã dùng hết hạn mức của An
    for (let i = 0; i < 3; i++) {
      const res = await h.send("post", "/api/bookings", w.an.cookie, {
        courtId: w.s2.id,
        startAt: vn(TOMORROW, `${8 + i}:00`.padStart(5, "0")).toISOString(),
        endAt: vn(TOMORROW, `${9 + i}:00`.padStart(5, "0")).toISOString(),
      });
      expect(res.status).toBe(201);
    }
    const limited = await h.confirm(w.an.cookie, card.id);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(await prisma.booking.count({ where: { userId: w.an.user.id, courtId: w.s1.id } })).toBe(
      0,
    );
    // thẻ chưa bị đóng: người khác vẫn dùng bộ đếm riêng của họ
    expect(h.runtime.proposals.find(card.id, w.an.user.id, new Date())?.status).toBe("PENDING");
  });

  it("ngược lại: confirm cũng tính vào bộ đếm của POST /api/bookings (dùng chung instance)", async () => {
    const limiter = small(2, bookingRateKey);
    const h = createHarness({ bookingLimiter: limiter });
    const c1 = await cardVia(
      h,
      w.an.cookie,
      "de_xuat_dat",
      bookInput(w.s1.id, TOMORROW, "08:00", "09:00"),
    );
    const c2 = await cardVia(
      h,
      w.an.cookie,
      "de_xuat_dat",
      bookInput(w.s1.id, TOMORROW, "10:00", "11:00"),
    );
    expect((await h.confirm(w.an.cookie, c1.id)).status).toBe(200);
    expect((await h.confirm(w.an.cookie, c2.id)).status).toBe(200);
    const res = await h.send("post", "/api/bookings", w.an.cookie, {
      courtId: w.s2.id,
      startAt: vn(TOMORROW, "08:00").toISOString(),
      endAt: vn(TOMORROW, "09:00").toISOString(),
    });
    expect(res.status).toBe(429);
  });
});

describe("TC-069 confirm HUỶ chung bộ đếm customerCancelLimiter với Đơn của tôi", () => {
  it("huỷ ở /api/me/bookings/:id/cancel cũng tính; hết hạn mức → confirm 429, thẻ về PENDING, đơn vẫn CONFIRMED", async () => {
    const limiter = small(2, customerCancelRateKey);
    const h = createHarness({ cancelLimiter: limiter });
    const target = await bookRow(w.an.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    const spare = [
      await bookRow(w.an.user.id, w.s2.id, TOMORROW, "18:00", "19:00"),
      await bookRow(w.an.user.id, w.s2.id, TOMORROW, "20:00", "21:00"),
    ];
    const card = await cardVia(h, w.an.cookie, "de_xuat_huy", { booking_id: target.id });
    for (const row of spare) {
      expect(
        (await h.send("post", `/api/me/bookings/${row.id}/cancel`, w.an.cookie, {})).status,
      ).toBe(200);
    }
    const limited = await h.confirm(w.an.cookie, card.id);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "CONFIRMED",
    );
    expect(h.runtime.proposals.find(card.id, w.an.user.id, new Date())?.status).toBe("PENDING");
  });
});

describe("TC-055 tài khoản demo dùng chung: quy tắc như trang đặt sân", () => {
  it("khách demo đặt qua thẻ: cùng thành công, cùng lỗi trùng giờ, cùng giới hạn 10 đơn, không đường vòng", async () => {
    await isSharedAccount(w.an.user.id, Date.now(), [w.an.user.email], []);
    const h = createHarness();
    // thành công
    const card = await cardVia(
      h,
      w.an.cookie,
      "de_xuat_dat",
      bookInput(w.s1.id, TOMORROW, "19:00", "21:00"),
    );
    const ok = await h.confirm(w.an.cookie, card.id);
    expect(ok.status).toBe(200);
    // trùng giờ: cùng mã với POST /api/bookings
    const conflictCard = await cardVia(
      h,
      w.an.cookie,
      "de_xuat_dat",
      bookInput(w.s2.id, TOMORROW, "19:00", "21:00"),
    );
    await bookRow(w.binh.user.id, w.s2.id, TOMORROW, "19:00", "21:00");
    const viaCard = await h.confirm(w.an.cookie, conflictCard.id);
    const direct = await h.send("post", "/api/bookings", w.an.cookie, {
      courtId: w.s2.id,
      startAt: vn(TOMORROW, "19:00").toISOString(),
      endAt: vn(TOMORROW, "21:00").toISOString(),
    });
    expect(viaCard.status).toBe(direct.status);
    expect(viaCard.body.error.code).toBe(direct.body.error.code);
    expect(direct.status).toBe(409);
    // giới hạn 10 đơn
    for (let i = 0; i < 9; i++) {
      await bookRow(
        w.an.user.id,
        w.s2.id,
        "2026-12-14",
        `${String(6 + i).padStart(2, "0")}:00`,
        `${String(7 + i).padStart(2, "0")}:00`,
      );
    }
    // đã đủ 10 đơn (1 + 9): lúc đề xuất không tạo thẻ, giống trang đặt sân (BOOKING_LIMIT_REACHED)
    h.fake.load([
      toolUseStep([toolUseBlock("de_xuat_dat", bookInput(w.s1.id, TOMORROW, "08:00", "09:00"))]),
      textStep("Bạn đã đủ 10 đơn sắp tới."),
    ]);
    const asked = await h.ask(w.an.cookie, "đặt thêm");
    expect(asked.body.data.card).toBeNull();
    const direct10 = await h.send("post", "/api/bookings", w.an.cookie, {
      courtId: w.s1.id,
      startAt: vn(TOMORROW, "08:00").toISOString(),
      endAt: vn(TOMORROW, "09:00").toISOString(),
    });
    expect(direct10.status).toBe(422);
    expect(direct10.body.error.code).toBe("BOOKING_LIMIT_REACHED");
  });
});
