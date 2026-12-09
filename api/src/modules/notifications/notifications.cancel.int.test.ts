import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { mkB, mkSeries, postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  HOUR,
  type LogSpies,
  MY_BOOKINGS,
  N0,
  NBSP,
  VENUES,
  emailLogLines,
  emailWorld,
  hrefsOf,
  mailsTo,
  outbox,
  plus,
  resetMail,
  settled,
  spyLogs,
  vn,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { postRecurring, seriesBody, cancelSeries as mrc } from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { drain } from "./dispatcher";
import { notify } from "./notify";

// ux-power BR-14: email huỷ một đơn gửi TRỄ 45 giây (notifyAfter → scheduleDelayed). File này kiểm nội
// dung / số thư / hạn mức sau khi huỷ nên cho hẹn giờ chạy NGAY; việc gửi trễ có test riêng ở
// notifications.undo.int.test.ts.
vi.mock("./delayed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./delayed")>()),
  scheduleDelayed: (run: () => void) => {
    run();
    return "scheduled";
  },
}));

// email TC-005..TC-011, TC-014, TC-016, TC-031, TC-032, TC-055 (tích hợp): sự kiện 3–6.

let w: EmailWorld;
let logs: LogSpies;
const REASON = "Sân bảo trì mặt sân";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  w = await emailWorld();
});

beforeEach(async () => {
  vi.setSystemTime(N0);
  await resetMail();
  vi.restoreAllMocks();
  logs = spyLogs();
});

afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// D1: KA, A1, Thứ Bảy 28/11 18:00–19:30, 270.000 ₫ (đặt sân trên sân / ngày riêng để không trùng)
let dayOffset = 0;
const mkD1 = (over: Partial<Parameters<typeof mkB>[0]> = {}) =>
  mkB({
    userId: w.KA.user.id,
    courtId: w.A1.id,
    startAt: plus(vn("2026-11-28", "06:00"), (dayOffset++ % 16) * HOUR),
    minutes: 60,
    price: 270_000,
    ...over,
  });
const series8 = (userId: number, courtId: number, date: string, start: string) =>
  mkSeries({ userId, courtId, date, start, weeks: 8, minutes: 60 });

describe("email TC-005 – khách huỷ đơn → 1 thư (design 8.5)", () => {
  it("200; 'Đã huỷ đơn #id', Huỷ lúc, Không phát sinh phí, chỉ link Đặt sân khác", async () => {
    const d = await mkD1({ startAt: vn("2026-11-28", "18:00"), minutes: 90 });
    const res = await cancelMine(w.KA.cookie, d.id);
    expect(res.status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    const mail = mails[0];
    expect(mail?.to).toBe(w.KA.user.email);
    expect(mail?.subject).toBe(`Đã huỷ đơn #${d.id}`);
    for (const part of [
      `#${d.id}`,
      "CLB Pickleball Sao Mai",
      "Sân 1",
      "Thứ Bảy 28/11/2026, 18:00 – 19:30",
      `270.000${NBSP}₫`,
      "Huỷ lúc 10:15 25/11/2026",
      "Không phát sinh phí",
    ]) {
      expect(mail?.text).toContain(part);
    }
    expect(mail?.text).not.toContain("của lịch định kỳ");
    expect(hrefsOf(mail?.html ?? "")).toEqual([VENUES]);
  });
});

describe("email TC-006 – khách huỷ lẻ buổi 3/8 của chuỗi [TL-5]", () => {
  it("1 thư 'Đã huỷ đơn #id' + 'Buổi 3/8 của lịch định kỳ'; 7 buổi khác giữ nguyên", async () => {
    const { series, ids } = await series8(w.KA.user.id, w.A2.id, "2026-12-01", "18:00");
    const res = await cancelMine(w.KA.cookie, ids[2] as number);
    expect(res.status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.subject).toBe(`Đã huỷ đơn #${ids[2]}`);
    expect(mails[0]?.text).toContain("Buổi 3/8 của lịch định kỳ");
    const kept = await prisma.booking.count({
      where: { recurringId: series.id, status: BookingStatus.CONFIRMED },
    });
    expect(kept).toBe(7);
  });
});

describe("email TC-007 – khách huỷ bị từ chối → 0 thư (design 8.5)", () => {
  it("422 quá hạn, 409 đã huỷ, 404 đơn người khác / không có, 401, 403 Quản lý", async () => {
    const soon = await mkD1({ startAt: plus(N0, 2 * HOUR) });
    const cancelled = await mkD1({ status: BookingStatus.CANCELLED });
    const ofKB = await mkD1({ userId: w.KB.user.id });
    expect((await cancelMine(w.KA.cookie, soon.id)).body.error.code).toBe("CANCEL_DEADLINE_PASSED");
    expect((await cancelMine(w.KA.cookie, cancelled.id)).body.error.code).toBe(
      "BOOKING_ALREADY_CANCELLED",
    );
    expect((await cancelMine(w.KA.cookie, ofKB.id)).status).toBe(404);
    expect((await cancelMine(w.KA.cookie, 2_147_483_647)).status).toBe(404);
    expect((await cancelMine(undefined, ofKB.id)).status).toBe(401);
    expect((await cancelMine(w.QL.cookie, ofKB.id)).status).toBe(403);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });
});

describe("email TC-008 – khách huỷ cả chuỗi, buổi gần nhất < 24 giờ (design 8.7)", () => {
  it("1 thư 'Đã huỷ 5 buổi…', bảng đúng 5 buổi, câu 'vẫn giữ', 2 link", async () => {
    // N0' = 20:00 Thứ Tư 25/11 VN; chuỗi Thứ Năm 18:00 từ 12/11: 2 buổi đã qua, buổi 26/11 còn 22 giờ
    const now = vn("2026-11-25", "20:00");
    vi.setSystemTime(now);
    const { series, ids } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      date: "2026-11-12",
      start: "18:00",
      minutes: 90,
      weeks: 8,
    });
    const res = await mrc(w.KA.cookie, series.id);
    expect(res.status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    const text = mails[0]?.text ?? "";
    expect(mails[0]?.subject).toBe("Đã huỷ 5 buổi của lịch định kỳ");
    const rows = text.split("\n").filter((l) => l.startsWith("- Buổi"));
    expect(rows.map((r) => /#(\d+)/.exec(r)?.[1])).toEqual(ids.slice(3).map(String));
    expect(rows[0]).toContain("Buổi 4/8");
    expect(rows[0]).toContain("03/12/2026");
    expect(rows[4]).toContain("31/12/2026");
    expect(text).toContain("Buổi Thứ Năm 26/11/2026 vẫn giữ vì còn dưới 24 giờ");
    expect(hrefsOf(mails[0]?.html ?? "")).toEqual([MY_BOOKINGS, VENUES]);
  });
});

describe("email TC-009 – thư chuỗi chỉ liệt kê đúng các dòng câu UPDATE đã đổi (design 2.3)", () => {
  it("(a) NOTHING_TO_CANCEL → 0 thư", async () => {
    const { series } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      date: "2026-11-25",
      start: "20:00",
      minutes: 60,
      weeks: 2,
      statuses: [BookingStatus.CONFIRMED, BookingStatus.CANCELLED],
    });
    const res = await mrc(w.KA.cookie, series.id);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("NOTHING_TO_CANCEL");
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });

  it("(b) buổi 4 huỷ lẻ trước, buổi 5 đã check-in → không nằm trong thư chuỗi", async () => {
    const { series, ids } = await series8(w.KA.user.id, w.A1.id, "2026-12-02", "07:00");
    expect((await cancelMine(w.KA.cookie, ids[3] as number)).status).toBe(200);
    await prisma.booking.update({
      where: { id: ids[4] as number },
      data: { status: BookingStatus.CHECKED_IN, checkedInAt: N0 },
    });
    vi.setSystemTime(plus(N0, 1000));
    const res = await mrc(w.KA.cookie, series.id);
    expect(res.status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(2);
    const seriesMail = mails.find((m) => m.subject.includes("buổi của lịch định kỳ"));
    const listed = (seriesMail?.text ?? "")
      .split("\n")
      .filter((l) => l.startsWith("- Buổi"))
      .map((r) => Number(/#(\d+)/.exec(r)?.[1]));
    expect(listed).not.toContain(ids[3]);
    expect(listed).not.toContain(ids[4]);
    expect(listed).toHaveLength(res.body.meta.cancelledCount);
    expect(seriesMail?.subject).toBe(
      `Đã huỷ ${res.body.meta.cancelledCount} buổi của lịch định kỳ`,
    );
  });

  it("(c) id ứng viên bị huỷ ở LẦN KHÁC (khác cancelled_at) không lọt vào thư", async () => {
    const { series, ids } = await series8(w.KA.user.id, w.A2.id, "2026-12-03", "07:00");
    const t = plus(N0, 5000);
    // 7 buổi huỷ bởi "câu UPDATE này" (cancelled_at = t), buổi đầu huỷ lúc khác bởi chính khách
    await prisma.booking.updateMany({
      where: { id: { in: ids.slice(1) } },
      data: { status: BookingStatus.CANCELLED, cancelledAt: t, cancelledBy: CancelActor.CUSTOMER },
    });
    await prisma.booking.update({
      where: { id: ids[0] as number },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: plus(t, -1),
        cancelledBy: CancelActor.CUSTOMER,
      },
    });
    notify({
      kind: "SERIES_CANCELLED_BY_CUSTOMER",
      recurringId: series.id,
      candidateIds: ids,
      cancelledAt: t,
    });
    const [mail] = await settled();
    expect(mail?.subject).toBe("Đã huỷ 7 buổi của lịch định kỳ");
    expect(mail?.text).not.toContain(`#${ids[0]} `);
    expect(mail?.text).not.toMatch(new RegExp(`#${ids[0]}\\b`));
  });
});

describe("email TC-010 – Quản lý huỷ hộ → 1 thư tới khách (BR-08, Q8, TL-1)", () => {
  it("tiêu đề, lý do nguyên văn, liên hệ cụm, không tên / email / SĐT Quản lý, 2 link", async () => {
    const d = await mkD1();
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    expect(res.status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    const mail = mails[0];
    expect(mail?.to).toBe(w.KA.user.email);
    expect(mailsTo(w.QL.user.email)).toEqual([]);
    expect(mail?.subject).toBe(`Sân đã huỷ đơn #${d.id} của bạn`);
    expect(mail?.text).toContain(`Lý do: ${REASON}`);
    expect(mail?.text).toContain(
      "Mọi thắc mắc vui lòng liên hệ sân CLB Pickleball Sao Mai – 12 Lê Lợi, Quận 1",
    );
    const all = JSON.stringify(mail);
    for (const leak of ["Lê Quản Lý", w.QL.user.email, "0911222333", "0901234567"]) {
      expect(all).not.toContain(leak);
    }
    expect(hrefsOf(mail?.html ?? "")).toEqual([MY_BOOKINGS, VENUES]);
  });
});

describe("email TC-011 – Quản lý huỷ phần còn lại của chuỗi", () => {
  it("3 buổi đã qua, 5 còn lại → 1 thư 'Sân đã huỷ 5 buổi định kỳ của bạn'", async () => {
    const { series, ids } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      date: "2026-11-04",
      start: "19:00",
      minutes: 60,
      weeks: 8,
    });
    const res = await postCancelSeries(w.QL.cookie, series.id, { reason: REASON });
    expect(res.status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.subject).toBe("Sân đã huỷ 5 buổi định kỳ của bạn");
    const rows = (mails[0]?.text ?? "").split("\n").filter((l) => l.startsWith("- Buổi"));
    expect(rows.map((r) => /#(\d+)/.exec(r)?.[1])).toEqual(ids.slice(3).map(String));
    expect(rows[0]).toContain("Buổi 4/8");
    expect(mails[0]?.text).toContain(`Lý do: ${REASON}`);
    expect(JSON.stringify(mails[0])).not.toContain("Lê Quản Lý");
  });
});

describe("email TC-014 – huỷ hộ bị từ chối → 0 thư", () => {
  it("403 NV / khách, 422 đơn đã qua, 409 đã huỷ, 422 NOTHING_TO_CANCEL, 400 lý do ngắn", async () => {
    const d = await mkD1();
    const past = await mkD1({ startAt: plus(N0, -2 * HOUR) });
    const cancelled = await mkD1({ status: BookingStatus.CANCELLED });
    const { series } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      date: "2026-11-18",
      start: "08:00",
      minutes: 60,
      weeks: 2,
    });
    expect((await postCancel(w.NV.cookie, d.id, { reason: REASON })).status).toBe(403);
    expect((await postCancel(w.KA.cookie, d.id, { reason: REASON })).status).toBe(403);
    expect((await postCancel(w.QL.cookie, past.id, { reason: REASON })).body.error.code).toBe(
      "BOOKING_NOT_CANCELLABLE",
    );
    expect((await postCancel(w.QL.cookie, cancelled.id, { reason: REASON })).body.error.code).toBe(
      "BOOKING_ALREADY_CANCELLED",
    );
    expect(
      (await postCancelSeries(w.QL.cookie, series.id, { reason: REASON })).body.error.code,
    ).toBe("NOTHING_TO_CANCEL");
    expect((await postCancel(w.QL.cookie, d.id, { reason: "ab" })).status).toBe(400);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });
});

describe("email TC-031 – khách đã ngừng (không kèm huỷ) bị huỷ hộ [Q-QA-04, điều chỉnh PM]", () => {
  it("1 thư tới khách, KHÔNG link nào, ghi 'Vui lòng liên hệ sân'", async () => {
    const d = await mkD1();
    await prisma.user.update({ where: { id: w.KA.user.id }, data: { isActive: false } });
    try {
      const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
      expect(res.status).toBe(200);
      const mails = await settled();
      expect(mails).toHaveLength(1);
      expect(mails[0]?.to).toBe(w.KA.user.email);
      expect(mails[0]?.subject).toBe(`Sân đã huỷ đơn #${d.id} của bạn`);
      expect(mails[0]?.html).not.toContain("href");
      expect(mails[0]?.text).not.toContain("http");
      expect(mails[0]?.text).toContain("Vui lòng liên hệ sân");

      // sự kiện 6 cùng quy tắc
      await resetMail();
      const { series } = await series8(w.KA.user.id, w.B1.id, "2026-12-05", "07:00");
      expect((await postCancelSeries(w.QL.cookie, series.id, { reason: REASON })).status).toBe(200);
      const [seriesMail] = await settled();
      expect(seriesMail?.html).not.toContain("href");
      expect(seriesMail?.text).toContain("Vui lòng liên hệ sân");
    } finally {
      await prisma.user.update({ where: { id: w.KA.user.id }, data: { isActive: true } });
    }
  });
});

describe("email TC-032 – Quản lý huỷ hộ buổi 3/8 của chuỗi [Q-QA-05]", () => {
  it("tiêu đề giữ nguyên, nội dung thêm 'Buổi 3/8 của lịch định kỳ'", async () => {
    const { ids } = await series8(w.KB.user.id, w.A1.id, "2026-12-04", "21:00");
    expect((await postCancel(w.QL.cookie, ids[2] as number, { reason: REASON })).status).toBe(200);
    const [mail] = await settled();
    expect(mail?.subject).toBe(`Sân đã huỷ đơn #${ids[2]} của bạn`);
    expect(mail?.text).toContain("Buổi 3/8 của lịch định kỳ");
  });
});

describe("email TC-016 – mỗi thao tác tối đa 1 thư, 1 dòng log kết quả cuối", () => {
  it("sự kiện 1–6 liên tiếp (7 ở people) → 6 thư, đẩy thêm thời gian không ra thư thứ hai", async () => {
    const { cookie } = await createCustomer();
    // 1
    const b = await request(app)
      .post("/api/bookings")
      .set("Cookie", cookie)
      .send({
        courtId: w.B1.id,
        startAt: vn("2026-12-07", "08:00").toISOString(),
        endAt: vn("2026-12-07", "09:00").toISOString(),
      });
    expect(b.status).toBe(201);
    // 2
    const r = await postRecurring(cookie, seriesBody(w.B1.id, "2026-12-08", "08:00", 60, 3));
    expect(r.status).toBe(201);
    // 3
    expect((await cancelMine(cookie, b.body.data.id)).status).toBe(200);
    // 4
    expect((await mrc(cookie, r.body.data.id)).status).toBe(200);
    // 5, 6
    const d = await mkD1();
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).status).toBe(200);
    const { series } = await series8(w.KB.user.id, w.B1.id, "2026-12-01", "10:00");
    expect((await postCancelSeries(w.QL.cookie, series.id, { reason: REASON })).status).toBe(200);
    await settled();
    vi.setSystemTime(plus(N0, 5 * 60_000));
    await drain();
    expect(outbox()).toHaveLength(6);
    const results = emailLogLines(logs).filter((l) => l.includes("result="));
    expect(results).toHaveLength(6);
    expect(new Set(outbox().map((m) => m.subject)).size).toBe(6);
  });
});

describe("email TC-055 – response không đổi (test cũ các module giữ nguyên kỳ vọng – TC-100..104)", () => {
  it("MC / AC / ARC giữ dạng response như trước bước 12", async () => {
    const d = await mkD1();
    const mine = await cancelMine(w.KA.cookie, d.id);
    // ux-power 2.3: thêm `meta` (serverTime) và `data.undo`; các khoá cũ giữ nguyên
    expect(Object.keys(mine.body).sort()).toEqual(["data", "meta"]);
    expect(mine.body.data.status).toBe("CANCELLED");
    const d2 = await mkD1();
    const admin = await postCancel(w.QL.cookie, d2.id, { reason: REASON });
    expect(Object.keys(admin.body).sort()).toEqual(["data", "meta"]);
    const { series } = await series8(w.KA.user.id, w.A2.id, "2026-12-06", "21:00");
    const arc = await postCancelSeries(w.QL.cookie, series.id, { reason: REASON });
    expect(arc.body.data).toEqual({ recurringId: series.id, cancelledCount: 8 });
    // không có trường mới về email (chỉ các khoá đã có trước bước 12)
    for (const body of [mine.body, admin.body, arc.body]) {
      expect(Object.keys(body.data)).not.toContain("email");
      expect(Object.keys(body.data)).not.toContain("emailSent");
    }
    await settled();
  });
});
