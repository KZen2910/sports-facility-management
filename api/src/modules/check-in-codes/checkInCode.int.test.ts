import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { ensureTestDatabase } from "../../../test/db";
import {
  ITEM_KEYS,
  N0,
  TODAY,
  TOMORROW,
  type StaffWorld,
  mkD101,
  mkStaffBooking,
  postCheckIn,
  staffRowOf,
  staffWorld,
  vn,
} from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createStaffCheckInLimiter, createStaffLimiter } from "../staff/staff.rateLimit";
import { createStaffRouter } from "../staff/staff.routes";
import { signCheckInCode } from "./checkInCode";

// ui-polish đợt 6, ADR-0015: mã QR check-in. GET /api/me/bookings/:id/check-in-code (khách, chủ đơn)
// và POST /api/staff/check-in-codes/verify (nhân viên / quản lý, trong phạm vi cụm).

let w: StaffWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await staffWorld();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const getCode = (cookie: string | undefined, id: number | string) => {
  const req = request(app).get(`/api/me/bookings/${id}/check-in-code`);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

const verify = (cookie: string | undefined, body?: unknown) => {
  const req = request(app).post("/api/staff/check-in-codes/verify");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body as object);
};

const codeOf = async (bookingId: number): Promise<string> => {
  const res = await getCode(w.KA.cookie, bookingId);
  expect(res.status).toBe(200);
  return (res.body as { data: { code: string } }).data.code;
};

describe("GET /api/me/bookings/:id/check-in-code", () => {
  it("200 cho chủ đơn CONFIRMED chưa kết thúc: code ký đúng, expiresAt = endAt, no-store", async () => {
    const b = await mkD101(w);
    const res = await getCode(w.KA.cookie, b.id);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      data: {
        code: signCheckInCode(b.id, Math.floor(b.endAt.getTime() / 1000), env.CHECKIN_QR_SECRET),
        expiresAt: b.endAt.toISOString(),
      },
    });
  });

  it("đơn đang diễn ra (đã qua giờ bắt đầu, chưa tới giờ kết thúc) vẫn cấp mã", async () => {
    const b = await mkD101(w, { startAt: vn(TODAY, "17:00") }); // 17:00–18:30, bây giờ 17:45
    expect((await getCode(w.KA.cookie, b.id)).status).toBe(200);
  });

  it("đơn của khách khác và đơn không tồn tại → cùng 404 NOT_FOUND", async () => {
    const b = await mkD101(w);
    const other = await getCode(w.KB.cookie, b.id);
    const missing = await getCode(w.KA.cookie, 2_000_000_000);
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe("NOT_FOUND");
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual(other.body);
  });

  it("đã huỷ / đã check-in / đã kết thúc / chờ xác nhận → 409 CHECK_IN_CODE_UNAVAILABLE", async () => {
    const cases = [
      await mkD101(w, { status: BookingStatus.CANCELLED }),
      await mkD101(w, { status: BookingStatus.CHECKED_IN }),
      await mkD101(w, { status: BookingStatus.PENDING }),
      await mkD101(w, { startAt: vn(TODAY, "15:00") }), // kết thúc 16:30, đã qua
    ];
    for (const b of cases) {
      const res = await getCode(w.KA.cookie, b.id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CHECK_IN_CODE_UNAVAILABLE");
    }
  });

  it("đúng ranh giới giờ kết thúc: trước 1 ms còn mã, đúng endAt thì 409", async () => {
    const b = await mkD101(w);
    vi.setSystemTime(new Date(b.endAt.getTime() - 1));
    expect((await getCode(w.KA.cookie, b.id)).status).toBe(200);
    vi.setSystemTime(b.endAt);
    expect((await getCode(w.KA.cookie, b.id)).status).toBe(409);
  });

  it("id sai → 400; chưa đăng nhập → 401; nhân viên / quản lý → 403", async () => {
    const b = await mkD101(w);
    for (const id of ["abc", "0", "1.5"]) {
      expect((await getCode(w.KA.cookie, id)).status).toBe(400);
    }
    expect((await getCode(undefined, b.id)).status).toBe(401);
    expect((await getCode(w.NV.cookie, b.id)).status).toBe(403);
    expect((await getCode(w.QL.cookie, b.id)).status).toBe(403);
  });
});

describe("POST /api/staff/check-in-codes/verify", () => {
  it("nhân viên của cụm: 200 thẻ đơn (dạng lịch hôm nay + sân + cụm), không đổi dữ liệu, no-store", async () => {
    const b = await mkD101(w);
    const before = await staffRowOf(b.id);
    const res = await verify(w.NV.cookie, { code: await codeOf(b.id) });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const data = res.body.data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual([...ITEM_KEYS, "court", "venue"].sort());
    expect(data).toMatchObject({
      id: b.id,
      status: "CONFIRMED",
      startTime: "18:00",
      endTime: "19:30",
      customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
      court: { id: w.A1.id, name: "Sân 1" },
      venue: { slug: w.A.slug, name: w.A.name },
    });
    expect(res.body.meta.serverTime).toBe(N0.toISOString());
    expect(await staffRowOf(b.id)).toEqual(before);
  });

  it("admin xác minh được đơn ở cụm bất kỳ", async () => {
    const b = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TODAY, "18:00"),
    });
    const res = await verify(w.QL.cookie, { code: await codeOf(b.id) });
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(b.id);
  });

  it("nhân viên khác cụm hoặc chưa được gán cụm nào → 404 NOT_FOUND", async () => {
    const inC = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TODAY, "18:00"),
    });
    const res = await verify(w.NV.cookie, { code: await codeOf(inC.id) }); // NV không được gán cụm C
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    const inA = await mkD101(w);
    const noAssign = await verify(w.NV0.cookie, { code: await codeOf(inA.id) });
    expect(noAssign.status).toBe(404);
  });

  it("đơn đã huỷ sau khi phát mã: vẫn 200 với status CANCELLED, check-in bị chặn ở endpoint check-in", async () => {
    const b = await mkD101(w);
    const code = await codeOf(b.id);
    await prisma.booking.update({
      where: { id: b.id },
      data: { status: BookingStatus.CANCELLED, cancelledAt: N0 },
    });
    const res = await verify(w.NV.cookie, { code });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("CANCELLED");
    expect((await postCheckIn(w.NV.cookie, b.id)).status).toBe(409);
  });

  it("mã sai: sửa chữ ký, đổi id, sai định dạng, body sai → 400", async () => {
    const b = await mkD101(w);
    const code = await codeOf(b.id);
    const tampered = `${code.slice(0, -1)}${code.endsWith("A") ? "B" : "A"}`;
    const otherId = code.replace(`.${b.id}.`, `.${b.id + 1}.`);
    for (const bad of [tampered, otherId, "", "xyz", `${code}x`]) {
      const res = await verify(w.NV.cookie, { code: bad });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_CHECK_IN_CODE");
    }
    // Mã đúng định dạng nhưng ký bằng khoá khác (review bảo mật T2) → cùng 400
    const foreign = signCheckInCode(
      b.id,
      Math.floor(b.endAt.getTime() / 1000),
      "khoa-khac-khong-phai-cua-he-thong-0123456789",
    );
    const res = await verify(w.NV.cookie, { code: foreign });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_CHECK_IN_CODE");
    expect((await verify(w.NV.cookie, {})).status).toBe(400);
    expect((await verify(w.NV.cookie, { code: 123 })).status).toBe(400);
    expect((await verify(w.NV.cookie, { code: "x".repeat(101) })).status).toBe(400);
  });

  it("đơn ngày mai → 422 CHECK_IN_CODE_NOT_TODAY kèm ngày, không lộ tên khách; ngoài cụm vẫn 404", async () => {
    const tomorrow = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn(TOMORROW, "18:00"),
    });
    const res = await verify(w.NV.cookie, { code: await codeOf(tomorrow.id) });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("CHECK_IN_CODE_NOT_TODAY");
    expect(res.body.error.details).toEqual({ date: TOMORROW });
    expect(JSON.stringify(res.body)).not.toContain("Nguyễn Văn An");
    // Ngoài cụm: 404 trước khi xét ngày (không lộ đơn tồn tại ở cụm khác)
    const otherVenue = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TOMORROW, "18:00"),
    });
    const out = await verify(w.NV.cookie, { code: await codeOf(otherVenue.id) });
    expect(out.status).toBe(404);
  });

  it("mã hết hạn → 422 CHECK_IN_CODE_EXPIRED (đúng ranh giới endAt)", async () => {
    const b = await mkD101(w);
    const code = await codeOf(b.id);
    vi.setSystemTime(new Date(b.endAt.getTime() - 1000));
    expect((await verify(w.NV.cookie, { code })).status).toBe(200);
    vi.setSystemTime(b.endAt);
    const res = await verify(w.NV.cookie, { code });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("CHECK_IN_CODE_EXPIRED");
  });

  it("chưa đăng nhập → 401; khách → 403 (kể cả body sai)", async () => {
    const b = await mkD101(w);
    const code = await codeOf(b.id);
    expect((await verify(undefined, { code })).status).toBe(401);
    expect((await verify(w.KA.cookie, { code })).status).toBe(403);
    expect((await verify(w.KA.cookie, {})).status).toBe(403);
  });

  it("verify rồi check-in thật qua endpoint check-in cũ thành công", async () => {
    const b = await mkD101(w);
    const code = await codeOf(b.id);
    const scanned = await verify(w.NV.cookie, { code });
    expect(scanned.status).toBe(200);
    expect(scanned.body.data.checkedInAt).toBeNull();
    const done = await postCheckIn(w.NV.cookie, scanned.body.data.id as number);
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe("CHECKED_IN");
    // Quét lại: vẫn xác minh được (đọc trạng thái hiện tại), check-in lần hai bị chặn
    const again = await verify(w.NV.cookie, { code });
    expect(again.body.data.status).toBe("CHECKED_IN");
    expect((await postCheckIn(w.NV.cookie, b.id)).status).toBe(409);
  });
});

describe("rate limit của verify (dùng chung checkInLimiter)", () => {
  it("limit 2: lượt thứ 3 → 429; check-in cùng tài khoản đếm chung bộ đếm", async () => {
    const small = express();
    small.use(express.json());
    small.use(cookieParser());
    small.use(
      "/api/staff",
      createStaffRouter({
        limiter: createStaffLimiter(1000),
        checkInLimiter: createStaffCheckInLimiter(2),
      }),
    );
    small.use(notFoundHandler);
    small.use(errorHandler);
    const post = (path: string, body: object) =>
      request(small).post(path).set("Cookie", w.NV2.cookie).send(body);

    const b = await mkD101(w);
    const code = await codeOf(b.id);
    expect((await post("/api/staff/check-in-codes/verify", { code })).status).toBe(200);
    expect((await post("/api/staff/check-in-codes/verify", { code: "bad" })).status).toBe(400);
    const limited = await post("/api/staff/check-in-codes/verify", { code });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect((await post(`/api/staff/bookings/${b.id}/check-in`, {})).status).toBe(429);
  });
});
