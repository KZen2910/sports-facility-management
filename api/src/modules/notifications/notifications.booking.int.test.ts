import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { createCustomer, postBookingBody, seedUpcoming } from "../../../test/bookingFixtures";
import { mkB } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  MY_BOOKINGS,
  N0,
  NBSP,
  clearLogs,
  emailLogLines,
  emailWorld,
  hrefsOf,
  resetMail,
  settled,
  slotBody,
  spyLogs,
  type LogSpies,
  vn,
} from "../../../test/emailFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import QRCode from "qrcode";
import { env } from "../../config/env";
import { verifyCheckInCode } from "../check-in-codes/checkInCode";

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

// email TC-001..TC-004, TC-021, TC-023 (tích hợp): sự kiện 1, 2 và các trường hợp không gửi.

let w: EmailWorld;
let logs: LogSpies;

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

describe("email TC-001 – đặt một lần → đúng 1 thư (design 8.1)", () => {
  it("201; to là chuỗi địa chỉ KA, tiêu đề, nội dung HTML + text, link", async () => {
    const res = await postBookingBody(w.KA.cookie, slotBody(w.A1.id, "2026-11-28", "18:00"));
    expect(res.status).toBe(201);
    const id = res.body.data.id as number;
    const mails = await settled();
    expect(mails).toHaveLength(1);
    const mail = mails[0];
    if (!mail) throw new Error("không có thư");
    expect(mail.to).toBe(w.KA.user.email);
    expect(Object.keys(mail).sort()).toEqual([
      "attachments",
      "from",
      "html",
      "messageId",
      "subject",
      "text",
      "to",
    ]);
    expect(mail.from).toBe(env.SMTP_FROM);
    expect(mail.subject).toBe(`Xác nhận đặt sân – Đơn #${id} – 28/11/2026`);
    for (const part of [
      "Chào bạn,",
      `#${id}`,
      "CLB Pickleball Sao Mai",
      "Sân 1",
      w.sport.name,
      "Thứ Bảy 28/11/2026, 18:00 – 19:30",
      `270.000${NBSP}₫`,
      "Thanh toán tại sân",
      "18:00 27/11/2026",
    ]) {
      expect(mail.html).toContain(part);
      expect(mail.text).toContain(part);
    }
    // Không chèn họ tên khách ở bất cứ đâu (M-2)
    expect(mail.html).not.toContain("Nguyễn Văn An");
    expect(mail.text).not.toContain("Nguyễn Văn An");
    expect(hrefsOf(mail.html)).toEqual([MY_BOOKINGS]);
    expect(mail.text).toContain(MY_BOOKINGS);
    expect(mail.messageId).toMatch(/^<email-booking-confirmed-\d+-[0-9a-f-]{36}@sfm\.local>$/);
    expect(emailLogLines(logs)).toEqual([
      `[email] kind=BOOKING_CONFIRMED ref=booking:${id} result=sent attempts=1 to=t***@test.local`,
    ]);
  });

  it("TC-021 – đơn 00:30 VN (17:30Z hôm trước): ngày VN ở tiêu đề và nội dung", async () => {
    // Cụm 06–23 → dùng giờ 06:30 thay 00:30 không kiểm được qua nửa đêm UTC; ghi giờ mở cửa 00–24
    await prisma.venue.update({
      where: { id: w.B.id },
      data: { openTime: "00:00", closeTime: "24:00" },
    });
    await prisma.priceRule.updateMany({
      where: { courtId: w.B1.id },
      data: { startTime: "00:00", endTime: "24:00" },
    });
    const res = await postBookingBody(w.KB.cookie, slotBody(w.B1.id, "2026-11-29", "00:30"));
    expect(res.status).toBe(201);
    const [mail] = await settled();
    expect(mail?.subject).toBe(`Xác nhận đặt sân – Đơn #${res.body.data.id} – 29/11/2026`);
    expect(mail?.text).toContain("Chủ nhật 29/11/2026, 00:30 – 02:00");
    expect(mail?.text).toContain("00:30 28/11/2026");
  });

  it("TC-023b – đổi bảng giá trước khi thư được dựng: vẫn là totalPrice đã lưu", async () => {
    const res = await postBookingBody(w.KA.cookie, slotBody(w.A1.id, "2026-11-30", "18:00"));
    expect(res.status).toBe(201);
    await prisma.priceRule.updateMany({
      where: { courtId: w.A1.id },
      data: { pricePerHour: new Prisma.Decimal(999_000) },
    });
    try {
      const [mail] = await settled();
      expect(mail?.text).toContain(`270.000${NBSP}₫`);
    } finally {
      await prisma.priceRule.updateMany({
        where: { courtId: w.A1.id },
        data: { pricePerHour: new Prisma.Decimal(180_000) },
      });
    }
  });
});

describe("email TC-002 – đặt không thành công → 0 thư (design 8.2)", () => {
  it("409 BOOKING_CONFLICT (trùng giờ người khác)", async () => {
    const ok = await postBookingBody(w.KA.cookie, slotBody(w.A2.id, "2026-12-01", "08:00"));
    expect(ok.status).toBe(201);
    await settled();
    await resetMail();
    clearLogs(logs);
    const res = await postBookingBody(w.KB.cookie, slotBody(w.A2.id, "2026-12-01", "08:30"));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("BOOKING_CONFLICT");
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });

  it("409 ALREADY_BOOKED (gửi lại cùng đơn)", async () => {
    const body = slotBody(w.A2.id, "2026-12-02", "08:00");
    expect((await postBookingBody(w.KA.cookie, body)).status).toBe(201);
    expect(await settled()).toHaveLength(1);
    await resetMail();
    clearLogs(logs);
    const again = await postBookingBody(w.KA.cookie, body);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_BOOKED");
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });

  it.each([
    ["422 ngoài giờ mở cửa", () => slotBody(w.A2.id, "2026-12-03", "22:30"), 422],
    ["400 body sai", () => ({ courtId: "abc" }), 400],
  ])("%s", async (_name, body, status) => {
    const res = await postBookingBody(w.KA.cookie, body());
    expect(res.status).toBe(status);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });

  it("422 BOOKING_LIMIT_REACHED (vượt 10 đơn sắp tới)", async () => {
    const { user, cookie } = await createCustomer();
    await seedUpcoming(user.id, 10, "2026-11-27");
    const res = await postBookingBody(cookie, slotBody(w.A2.id, "2026-12-04", "08:00"));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("BOOKING_LIMIT_REACHED");
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });

  it("422 sân ngừng hoạt động", async () => {
    await prisma.court.update({ where: { id: w.A2.id }, data: { isActive: false } });
    try {
      const res = await postBookingBody(w.KA.cookie, slotBody(w.A2.id, "2026-12-05", "08:00"));
      expect(res.status).toBe(422);
      expect(await settled()).toEqual([]);
    } finally {
      await prisma.court.update({ where: { id: w.A2.id }, data: { isActive: true } });
    }
  });

  it("401 không đăng nhập, 403 nhân viên đặt sân", async () => {
    const body = slotBody(w.A2.id, "2026-12-06", "08:00");
    expect((await postBookingBody(undefined, body)).status).toBe(401);
    expect((await postBookingBody(w.NV.cookie, body)).status).toBe(403);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });
});

describe("email TC-003 – đặt chuỗi 8 buổi → 1 thư tổng hợp (design 8.4)", () => {
  it("201; 1 thư, bảng 8 dòng theo startAt, tổng đúng, link Xem đơn của tôi", async () => {
    const res = await postRecurring(w.KA.cookie, seriesBody(w.A1.id, "2026-12-01", "18:00", 90, 8));
    expect(res.status).toBe(201);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    const mail = mails[0];
    expect(mail?.to).toBe(w.KA.user.email);
    expect(mail?.subject).toBe("Xác nhận đặt sân định kỳ – 8 buổi từ 01/12/2026");
    const text = mail?.text ?? "";
    expect(text).toContain("Thứ Ba hằng tuần, 18:00 – 19:30");
    expect(text).toContain("CLB Pickleball Sao Mai");
    expect(text).toContain("Sân 1");
    const ids = (
      await prisma.booking.findMany({
        where: { recurringId: res.body.data.id },
        orderBy: { startAt: "asc" },
        select: { id: true, totalPrice: true },
      })
    ).map((b) => b.id);
    const rows = text.split("\n").filter((l) => l.startsWith("- Buổi"));
    expect(rows).toHaveLength(8);
    rows.forEach((row, i) => {
      expect(row).toContain(`Buổi ${i + 1}/8`);
      expect(row).toContain(`#${ids[i]}`);
      expect(row).toContain(`270.000${NBSP}₫`);
    });
    expect(rows[0]).toContain("Thứ Ba 01/12/2026");
    expect(text).toContain(`Tổng tiền: 2.160.000${NBSP}₫`);
    expect(text).toContain("Thanh toán tại sân, theo từng buổi");
    expect(hrefsOf(mail?.html ?? "")).toEqual([MY_BOOKINGS]);
  });
});

// ADR-0015: ảnh QR check-in đính kèm inline (CID) kèm mã chữ trong email xác nhận
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const cidsOf = (html: string): string[] =>
  [...html.matchAll(/<img[^>]*src="cid:([^"]+)"/g)].map((m) => m[1] ?? "");

describe("QR check-in trong email xác nhận (ADR-0015)", () => {
  it("đặt một lần: 1 ảnh PNG inline, cid khớp thẻ img, mã chữ đúng đơn và ký hợp lệ", async () => {
    const res = await postBookingBody(w.KB.cookie, slotBody(w.A2.id, "2026-12-05", "18:00"));
    expect(res.status).toBe(201);
    const id = res.body.data.id as number;
    const [mail] = await settled();
    const attachments = mail?.attachments ?? [];
    expect(attachments).toHaveLength(1);
    const att = attachments[0];
    expect(att?.contentType).toBe("image/png");
    expect(att?.content.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    expect(cidsOf(mail?.html ?? "")).toEqual([att?.cid]);
    const code = /SFC1\.[0-9A-Za-z._-]+/.exec(mail?.text ?? "")?.[0] ?? "";
    expect(mail?.html).toContain(code);
    const verified = verifyCheckInCode(code, env.CHECKIN_QR_SECRET, N0);
    expect(verified).toMatchObject({ ok: true, bookingId: id });
    // Mã không bị ghi vào log
    expect(logs.info.mock.calls.flat().join(" ")).not.toContain("SFC1.");
  });

  it("đặt chuỗi 8 buổi: mỗi buổi một ảnh + một mã, đúng id từng buổi, cid không trùng", async () => {
    const res = await postRecurring(w.KB.cookie, seriesBody(w.A2.id, "2026-12-01", "20:00", 90, 8));
    expect(res.status).toBe(201);
    const ids = (
      await prisma.booking.findMany({
        where: { recurringId: res.body.data.id },
        orderBy: { startAt: "asc" },
        select: { id: true },
      })
    ).map((b) => b.id);
    const [mail] = await settled();
    const attachments = mail?.attachments ?? [];
    expect(attachments).toHaveLength(8);
    expect(new Set(attachments.map((a) => a.cid)).size).toBe(8);
    expect(cidsOf(mail?.html ?? "")).toEqual(attachments.map((a) => a.cid));
    const codes = [...(mail?.text ?? "").matchAll(/^Mã: (SFC1\.\S+)$/gm)].map((m) => m[1] ?? "");
    expect(codes).toHaveLength(8);
    codes.forEach((code, i) => {
      expect(verifyCheckInCode(code, env.CHECKIN_QR_SECRET, N0)).toMatchObject({
        ok: true,
        bookingId: ids[i],
      });
    });
  });

  it("lỗi tạo ảnh QR → thư vẫn gửi, không đính kèm, không có thẻ img, log chỉ có tên lỗi", async () => {
    vi.spyOn(QRCode, "toBuffer").mockRejectedValue(new Error("boom SFC1.secret"));
    const res = await postBookingBody(w.KB.cookie, slotBody(w.A2.id, "2026-12-06", "18:00"));
    expect(res.status).toBe(201);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.attachments).toBeUndefined();
    expect(mails[0]?.html).not.toContain("<img");
    expect(mails[0]?.text).not.toContain("SFC1.");
    const logged = [...logs.warn.mock.calls, ...logs.info.mock.calls].flat().join(" ");
    expect(logged).toContain("[email] qr result=failed error=Error");
    expect(logged).not.toContain("boom");
    expect(logged).toContain("result=sent");
  });

  it("thư báo huỷ không có QR", async () => {
    const d = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-30", "09:00"),
      minutes: 60,
    });
    expect((await cancelMine(w.KA.cookie, d.id)).status).toBe(200);
    const [mail] = await settled();
    expect(mail?.attachments).toBeUndefined();
    expect(mail?.html).not.toContain("cid:");
  });
});

describe("email TC-004 – chuỗi lỗi → 0 thư, không buổi nào được tạo (design 8.4)", () => {
  it("409 BOOKING_CONFLICT (1 buổi trùng) rồi 409 ALREADY_BOOKED, 400 weeks=13", async () => {
    // KB giữ buổi thứ 3 của chuỗi Thứ Năm trên A2 (ghi thẳng: ngoài cửa sổ 14 ngày của đặt lẻ)
    await mkB({ userId: w.KB.user.id, courtId: w.A2.id, startAt: vn("2026-12-17", "18:00") });
    await resetMail();
    clearLogs(logs);
    const conflict = await postRecurring(
      w.KA.cookie,
      seriesBody(w.A2.id, "2026-12-03", "18:00", 90, 4),
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("BOOKING_CONFLICT");
    const bad = await postRecurring(
      w.KA.cookie,
      seriesBody(w.A2.id, "2026-12-03", "06:00", 60, 13),
    );
    expect(bad.status).toBe(400);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);

    const ok = await postRecurring(w.KB.cookie, seriesBody(w.B1.id, "2026-12-03", "09:00", 60, 2));
    expect(ok.status).toBe(201);
    expect(await settled()).toHaveLength(1);
    await resetMail();
    const again = await postRecurring(
      w.KB.cookie,
      seriesBody(w.B1.id, "2026-12-03", "09:00", 60, 2),
    );
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_BOOKED");
    expect(await settled()).toEqual([]);
  });

  it("422 RECURRING_VENUE_LIMIT_REACHED → 0 thư", async () => {
    const { cookie } = await createCustomer();
    expect(
      (await postRecurring(cookie, seriesBody(w.A1.id, "2026-12-04", "07:00", 60, 2))).status,
    ).toBe(201);
    await resetMail();
    const res = await postRecurring(cookie, seriesBody(w.A2.id, "2026-12-04", "07:00", 60, 2));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("RECURRING_VENUE_LIMIT_REACHED");
    expect(await settled()).toEqual([]);
  });
});
