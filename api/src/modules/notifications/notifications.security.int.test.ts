import nodemailer from "nodemailer";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { mkB, mkSeries, postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  N0,
  VENUES,
  MY_BOOKINGS,
  emailWorld,
  hrefsOf,
  outbox,
  resetMail,
  settled,
  slotBody,
  vn,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { CS } from "../../../test/peopleFixtures";
import { cancelSeries as mrc } from "../../../test/recurringFixtures";
import { cleanupVenueData, createCourt, createVenue } from "../../../test/venueFixtures";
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

// email TC-017, TC-028, TC-040, TC-041, TC-043, TC-045 (tích hợp): người nhận chỉ từ DB, không lộ
// dữ liệu người khác, escape HTML, không chèn header được (BR-05, BR-08, BR-09).

let w: EmailWorld;
const XSS_REASON = "<b>Sân</b> <script>alert(1)</script>";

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
});

afterAll(async () => {
  vi.useRealTimers();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

let hour = 6;
const nextStart = (date = "2026-11-29") => vn(date, `${String(hour++).padStart(2, "0")}:00`);

describe("email TC-017 – người nhận chỉ lấy từ DB (BR-05)", () => {
  it("trường thừa email / to / bcc trong body: không thư nào tới evil@x.com", async () => {
    const k = await createCustomer();
    const res = await postBookingBody(k.cookie, {
      ...slotBody(w.A1.id, "2026-11-28", "08:00", 60),
      email: "evil@x.com",
      to: "evil@x.com",
      bcc: "evil@x.com",
    });
    expect([201, 400]).toContain(res.status);
    const mails = await settled();
    expect(mails.every((m) => m.to === k.user.email)).toBe(true);
    expect(JSON.stringify(mails)).not.toContain("evil@x.com");
    const d = await mkB({ userId: k.user.id, courtId: w.A1.id, startAt: nextStart(), minutes: 60 });
    const admin = await postCancel(w.QL.cookie, d.id, { reason: "Lý do hợp lệ", to: "evil@x.com" });
    expect([200, 400]).toContain(admin.status);
    expect(JSON.stringify(await settled())).not.toContain("evil@x.com");
  });

  it("to = users.email đọc LÚC GỬI (sau commit), không lấy từ request", async () => {
    const k = await createCustomer();
    const d = await mkB({ userId: k.user.id, courtId: w.A1.id, startAt: nextStart(), minutes: 60 });
    const changed = `test-changed-${d.id}@test.local`;
    await prisma.user.update({ where: { id: k.user.id }, data: { email: changed } });
    notify({ kind: "BOOKING_CONFIRMED", bookingId: d.id });
    const [mail] = await settled();
    expect(mail?.to).toBe(changed);
  });
});

describe("email TC-028 – không lộ dữ liệu người khác (BR-08, Q8)", () => {
  it("sự kiện 1, 5, 6, 7: không tên / email / SĐT của QL, NV, KB; không SĐT, hash, token của KA", async () => {
    const ka = await createCustomer({ name: "Nguyễn Văn An", phone: "0901234567" });
    expect(
      (await postBookingBody(ka.cookie, slotBody(w.A1.id, "2026-11-28", "20:00", 60))).status,
    ).toBe(201);
    const d = await mkB({
      userId: ka.user.id,
      courtId: w.A1.id,
      startAt: nextStart(),
      minutes: 60,
    });
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Sân bảo trì" })).status).toBe(200);
    const { series } = await mkSeries({
      userId: ka.user.id,
      courtId: w.A2.id,
      date: "2026-12-01",
      start: "06:00",
      minutes: 60,
      weeks: 2,
    });
    expect((await postCancelSeries(w.QL.cookie, series.id, { reason: "Sân bảo trì" })).status).toBe(
      200,
    );
    await mkB({
      userId: ka.user.id,
      courtId: w.A2.id,
      startAt: nextStart("2026-11-30"),
      minutes: 60,
    });
    expect(
      (
        await CS(w.QL.cookie, ka.user.id, {
          isActive: false,
          cancelUpcoming: true,
          reason: "Sân bảo trì",
        })
      ).status,
    ).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(4);
    const all = JSON.stringify(mails);
    for (const leak of [
      "Lê Quản Lý",
      w.QL.user.email,
      "0911222333",
      "Phạm Nhân Viên",
      w.NV.user.email,
      "0988777666",
      "Trần Thị Bình",
      w.KB.user.email,
      "0907654321",
      "0901234567",
      ka.user.passwordHash,
      ka.cookie.split("=")[1] ?? "x",
      "passwordHash",
      "tokenVersion",
    ]) {
      expect(all).not.toContain(leak);
    }
    expect(mails.every((m) => m.to === ka.user.email)).toBe(true);
  });
});

describe("email TC-040 – lý do có HTML / script được escape (design 8.8, AC-04.5)", () => {
  const assertEscaped = (mail: { html: string; text: string; subject: string } | undefined) => {
    expect(mail?.html).toContain("&lt;b&gt;Sân&lt;/b&gt; &lt;script&gt;alert(1)&lt;/script&gt;");
    expect(mail?.html).not.toContain("<script");
    expect(mail?.html).not.toContain("<b>Sân");
    expect(mail?.text).toContain(XSS_REASON);
    expect(mail?.subject).not.toContain("script");
    expect(JSON.stringify(mail)).not.toContain("Lê Quản Lý");
  };

  it("AC (huỷ hộ một đơn)", async () => {
    const k = await createCustomer();
    const d = await mkB({ userId: k.user.id, courtId: w.A1.id, startAt: nextStart(), minutes: 60 });
    expect((await postCancel(w.QL.cookie, d.id, { reason: XSS_REASON })).status).toBe(200);
    assertEscaped((await settled())[0]);
  });

  it("ARC (huỷ phần còn lại của chuỗi)", async () => {
    const k = await createCustomer();
    const { series } = await mkSeries({
      userId: k.user.id,
      courtId: w.B1.id,
      date: "2026-12-02",
      start: "07:00",
      minutes: 60,
      weeks: 2,
    });
    expect((await postCancelSeries(w.QL.cookie, series.id, { reason: XSS_REASON })).status).toBe(
      200,
    );
    assertEscaped((await settled())[0]);
  });

  it("CS (ngừng khách kèm huỷ)", async () => {
    const k = await createCustomer();
    await mkB({
      userId: k.user.id,
      courtId: w.B1.id,
      startAt: nextStart("2026-11-30"),
      minutes: 60,
    });
    expect(
      (
        await CS(w.QL.cookie, k.user.id, {
          isActive: false,
          cancelUpcoming: true,
          reason: XSS_REASON,
        })
      ).status,
    ).toBe(200);
    assertEscaped((await settled())[0]);
  });
});

describe("email TC-041 – escape mọi dữ liệu người dùng (BR-09)", () => {
  it("tên khách, cụm, sân, địa chỉ có HTML: không thẻ nào lọt vào, tên khách không vào thư, href cố định", async () => {
    const venue = await createVenue({
      name: "Sao & Mai's <i>x</i>",
      address: '<a href="javascript:alert(1)">x</a>',
    });
    const court = await createCourt(venue.id, w.sport.id, { name: 'Sân "1"' });
    const k = await createCustomer({ name: 'An "><img src=x onerror=alert(1)>' });
    const b = await postBookingBody(k.cookie, slotBody(court.id, "2026-11-28", "09:00", 60));
    expect(b.status).toBe(201);
    const d = await mkB({
      userId: k.user.id,
      courtId: court.id,
      startAt: nextStart(),
      minutes: 60,
    });
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Lý do bình thường" })).status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(2);
    for (const mail of mails) {
      // Chỉ cho phép ảnh QR do hệ thống đính kèm: mỗi thẻ <img> đúng mẫu cố định (src="cid:..." của
      // một ảnh đính kèm, kích thước, alt, style), không thuộc tính lạ; số thẻ = số ảnh đính kèm
      const imgs = (mail.html.match(/<img\b[^>]*>/gi) ?? []).map((t) => t.replace(/\s+/g, " "));
      const cids = (mail.attachments ?? []).map((a) => a.cid);
      expect(imgs).toHaveLength(cids.length);
      for (const tag of imgs) {
        const m = tag.match(
          /^<img src="cid:(qr-\d+-[0-9a-f-]{36}@sfc)" width="200" height="200" alt="Mã QR check-in" style="[^"<>]*" \/>$/,
        );
        expect(m, tag).not.toBeNull();
        expect(cids).toContain(m?.[1]);
      }
      expect(mail.html).not.toContain("onerror");
      expect(mail.html).not.toContain("<i>x");
      expect(mail.html).not.toContain('<a href="javascript');
      expect(mail.html).toContain("Sao &amp; Mai&#39;s &lt;i&gt;x&lt;/i&gt;");
      expect(mail.html).toContain("Sân &quot;1&quot;");
      // Họ tên khách không vào thư (lời chào "Chào bạn," – M-2), dạng thô hay đã escape
      expect(mail.html).not.toContain("onerror");
      expect(mail.text).not.toContain("onerror");
      for (const href of hrefsOf(mail.html)) expect([MY_BOOKINGS, VENUES]).toContain(href);
    }
  });
});

describe("email TC-043 – chèn header bằng xuống dòng (design 8.12)", () => {
  it("tên khách và lý do có \\r\\nBcc: → 1 người nhận, tiêu đề cố định, thư thô không có header lạ", async () => {
    const k = await createCustomer();
    // Schema đăng ký / lý do chặn ký tự điều khiển → ghi thẳng bằng SQL
    await prisma.user.update({
      where: { id: k.user.id },
      data: { name: "An\r\nBcc: evil@x.com" },
    });
    const b = await postBookingBody(k.cookie, slotBody(w.A2.id, "2026-11-28", "09:00", 60));
    expect(b.status).toBe(201);
    const d = await mkB({
      userId: k.user.id,
      courtId: w.A2.id,
      startAt: nextStart(),
      minutes: 60,
      status: BookingStatus.CANCELLED,
      cancelledAt: N0,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: w.QL.user.id,
      cancelReason: "x\r\nBcc: evil@x.com\r\nSubject: hacked",
    });
    notify({ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: d.id });
    const mails = await settled();
    expect(mails).toHaveLength(2);
    expect(mails.map((m) => m.subject)).toEqual([
      `Xác nhận đặt sân – Đơn #${b.body.data.id} – 28/11/2026`,
      `Sân đã huỷ đơn #${d.id} của bạn`,
    ]);
    // Dựng thư thô bằng Nodemailer (không mạng) để kiểm phần header
    const stream = nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
      newline: "\r\n",
    });
    for (const mail of mails) {
      expect(mail.to).toBe(k.user.email);
      expect(Object.keys(mail)).not.toContain("bcc");
      const info = await stream.sendMail({ ...mail });
      const raw = (info.message as Buffer).toString("utf8");
      const headers = raw.split("\r\n\r\n")[0] ?? "";
      expect(headers).not.toMatch(/^Bcc:/im);
      expect(headers).not.toMatch(/^Cc:/im);
      expect(headers).not.toMatch(/^Subject: hacked/im);
      expect(headers.match(/^To:/gim)).toHaveLength(1);
      expect(raw).not.toMatch(/^Bcc: evil/m);
    }
    expect(JSON.stringify(outbox().map((m) => m.to))).not.toContain("evil");
  });
});

describe("email TC-045 – dữ liệu người khác (BR-05, BR-08)", () => {
  it("KB gọi MC / MRC trên đơn / chuỗi của KA → 404, 0 thư; QL huỷ hộ đơn KA → thư chỉ tới KA", async () => {
    const ka = await createCustomer();
    const kb = await createCustomer();
    const d = await mkB({
      userId: ka.user.id,
      courtId: w.B1.id,
      startAt: nextStart(),
      minutes: 60,
    });
    const { series } = await mkSeries({
      userId: ka.user.id,
      courtId: w.B1.id,
      date: "2026-12-03",
      start: "08:00",
      minutes: 60,
      weeks: 2,
    });
    expect((await cancelMine(kb.cookie, d.id)).status).toBe(404);
    expect((await mrc(kb.cookie, series.id)).status).toBe(404);
    expect(await settled()).toEqual([]);
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Lý do hợp lệ" })).status).toBe(200);
    const mails = await settled();
    expect(mails.map((m) => m.to)).toEqual([ka.user.email]);
  });
});
