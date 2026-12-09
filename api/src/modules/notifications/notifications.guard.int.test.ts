import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  DAY,
  type EmailWorld,
  type LogSpies,
  MINUTE,
  N0,
  clearLogs,
  emailLogLines,
  emailWorld,
  mailsTo,
  plus,
  resetMail,
  settled,
  slotBody,
  spyLogs,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { CS } from "../../../test/peopleFixtures";
import { mkB, mkSeries, postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { cleanupVenueData, uid } from "../../../test/venueFixtures";
import { setRecipientGuardForTest } from "./dispatcher";
import { createRecipientGuard } from "./recipientGuard";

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

// email TC-044, TC-076, TC-077 (tích hợp): kiểm người nhận – địa chỉ sai dạng, demo.local khi
// production, hạn mức 20 email / người nhận / 24 giờ, 10 / tài khoản, tổng; thư do Quản lý gây ra
// không bị chặn (TC-080b). Thao tác đặt / huỷ luôn thành công.

let w: EmailWorld;
let logs: LogSpies;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  w = await emailWorld();
  logs = spyLogs();
});

beforeEach(async () => {
  vi.setSystemTime(N0);
  await resetMail();
  clearLogs(logs);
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

let hour = 6;
const nextSlot = (date = "2026-11-28") =>
  slotBody(w.A1.id, date, `${String((hour++ % 17) + 6).padStart(2, "0")}:00`, 60);

describe("email TC-044 – users.email sai dạng → skipped invalid_recipient", () => {
  it.each([
    (id: string) => `test-ka-${id}@test.local\r\nBcc: evil@x.com`,
    (id: string) => `test-ka-${id}@test.local,evil@x.com`,
    (id: string) => `test-"KA" <ka-${id}@test.local>`,
    (id: string) => `test-ka-${id}@@test`,
  ])("%#: đặt sân 201, 0 thư, log đã che không có CR / LF", async (make) => {
    const k = await createCustomer();
    await prisma.user.update({ where: { id: k.user.id }, data: { email: make(uid()) } });
    const res = await postBookingBody(k.cookie, nextSlot());
    expect(res.status).toBe(201);
    expect(await settled()).toEqual([]);
    const lines = emailLogLines(logs);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/result=skipped reason=invalid_recipient to=t\*\*\*@\S+$/);
    expect(lines[0]).not.toMatch(/[\r\n]/);
    expect(lines[0]).not.toContain("evil");
  });
});

describe("email TC-076 – production: tài khoản @demo.local không nhận email (TL-7)", () => {
  it("đặt 201, huỷ 200, 0 thư, log skipped demo_domain", async () => {
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "production" }));
    const k = await createCustomer();
    const email = `test-x-${uid()}@demo.local`;
    await prisma.user.update({ where: { id: k.user.id }, data: { email } });
    const b = await postBookingBody(k.cookie, nextSlot("2026-11-29"));
    expect(b.status).toBe(201);
    expect((await cancelMine(k.cookie, b.body.data.id)).status).toBe(200);
    expect(await settled()).toEqual([]);
    const lines = emailLogLines(logs);
    expect(lines).toHaveLength(2);
    for (const l of lines)
      expect(l).toMatch(/result=skipped reason=demo_domain to=t\*\*\*@demo\.local$/);
  });
});

describe("email TC-077 – 20 email / người nhận / 24 giờ (design 8.13) [Q-QA-10]", () => {
  it("thư 21 → skipped recipient_limit, thao tác vẫn thành công; 24 giờ sau gửi lại được", async () => {
    // Một tài khoản gây 21 thư: nới hạn mức tài khoản (10, TC-079) để kiểm riêng hạn mức người nhận
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test", accountLimit: 1_000 }));
    const ka = await createCustomer();
    const kb = await createCustomer();
    // Đặt / huỷ xen kẽ: 11 đơn + 10 lần huỷ = 21 sự kiện; số đơn sắp tới không vượt 1
    let events = 0;
    let lastId = 0;
    for (let i = 0; events < 21; i++) {
      const b = await postBookingBody(
        ka.cookie,
        slotBody(w.A2.id, "2026-12-01", `${String(6 + (i % 16)).padStart(2, "0")}:00`, 60),
      );
      expect(b.status, JSON.stringify(b.body)).toBe(201);
      lastId = b.body.data.id;
      events++;
      if (events < 21) {
        expect((await cancelMine(ka.cookie, lastId)).status).toBe(200);
        events++;
      }
      vi.setSystemTime(plus(N0, events * MINUTE));
    }
    expect(
      (await postBookingBody(kb.cookie, slotBody(w.B1.id, "2026-12-01", "06:00", 60))).status,
    ).toBe(201);
    await settled();
    expect(mailsTo(ka.user.email)).toHaveLength(20);
    expect(mailsTo(kb.user.email)).toHaveLength(1);
    const limited = emailLogLines(logs).filter((l) => l.includes("reason=recipient_limit"));
    expect(limited).toHaveLength(1);
    expect(limited[0]).toContain(`ref=booking:${lastId}`);

    // Chưa đủ 24 giờ sau thư đầu → vẫn bị chặn; quá 24 giờ → gửi được
    vi.setSystemTime(plus(N0, DAY - 1));
    expect((await cancelMine(ka.cookie, lastId)).status).toBe(200);
    await settled();
    expect(mailsTo(ka.user.email)).toHaveLength(20);
    vi.setSystemTime(plus(N0, DAY + 1));
    const again = await postBookingBody(ka.cookie, slotBody(w.A2.id, "2026-12-02", "07:00", 60));
    expect(again.status).toBe(201);
    await settled();
    expect(mailsTo(ka.user.email)).toHaveLength(21);
  });
});

describe("email TC-074 – hạn mức tổng của cả hệ thống (M-2, tích hợp)", () => {
  it("vượt hạn mức tổng: đặt sân vẫn 201, 0 thư, log skipped global_limit", async () => {
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test", globalLimit: 1 }));
    const k1 = await createCustomer();
    const k2 = await createCustomer();
    expect((await postBookingBody(k1.cookie, nextSlot())).status).toBe(201);
    expect((await postBookingBody(k2.cookie, nextSlot())).status).toBe(201);
    const mails = await settled();
    expect(mails.map((m) => m.to)).toEqual([k1.user.email]);
    const lines = emailLogLines(logs);
    expect(lines).toHaveLength(3);
    // Cảnh báo người vận hành (warn, không có địa chỉ) + dòng skipped (warn, địa chỉ đã che)
    expect(lines.filter((l) => l.startsWith("[email] global_limit reached"))).toHaveLength(1);
    const skipped = lines.filter((l) => l.includes("reason=global_limit to="));
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toMatch(/result=skipped reason=global_limit to=t\*\*\*@test\.local$/);
    const warned = logs.warn.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(warned.some((l) => l.includes("reason=global_limit to="))).toBe(true);
  });
});

describe("email TC-073 – khoá đếm chuẩn hoá, thư gửi đúng địa chỉ gốc (M-2, tích hợp)", () => {
  it("hai tài khoản x.a+1@gmail.com / xa@googlemail.com chung hạn mức; `to` giữ nguyên", async () => {
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test", limit: 1 }));
    const id = uid();
    const a = await createCustomer();
    const b = await createCustomer();
    const emailA = `test-${id}.a+1@gmail.com`;
    const emailB = `test-${id}a@googlemail.com`;
    await prisma.user.update({ where: { id: a.user.id }, data: { email: emailA } });
    await prisma.user.update({ where: { id: b.user.id }, data: { email: emailB } });
    expect((await postBookingBody(a.cookie, nextSlot())).status).toBe(201);
    expect((await postBookingBody(b.cookie, nextSlot())).status).toBe(201);
    const mails = await settled();
    expect(mails.map((m) => m.to)).toEqual([emailA]);
    expect(emailLogLines(logs)[1]).toContain("result=skipped reason=recipient_limit");
  });
});

describe("email TC-079 – hạn mức tài khoản 10 / 24 giờ (M-2 bổ sung, tích hợp)", () => {
  it("thư 11 do cùng một tài khoản gây ra → skipped account_limit (warn), thao tác vẫn thành công", async () => {
    const ka = await createCustomer();
    // 6 đặt + 5 huỷ xen kẽ = 11 sự kiện của KA, số đơn sắp tới không vượt 1
    let events = 0;
    let lastId = 0;
    for (let i = 0; events < 11; i++) {
      const b = await postBookingBody(
        ka.cookie,
        slotBody(w.A2.id, "2026-12-03", `${String(6 + i).padStart(2, "0")}:00`, 60),
      );
      expect(b.status, JSON.stringify(b.body)).toBe(201);
      lastId = b.body.data.id;
      events++;
      if (events < 11) {
        expect((await cancelMine(ka.cookie, lastId)).status).toBe(200);
        events++;
      }
    }
    await settled();
    expect(mailsTo(ka.user.email)).toHaveLength(10);
    const warned = logs.warn.mock.calls.map((c) => String((c as unknown[])[0]));
    const limited = warned.filter((l) => l.includes("reason=account_limit"));
    expect(limited).toHaveLength(1);
    expect(limited[0]).toContain(`ref=booking:${lastId}`);
    expect(limited[0]).not.toContain(ka.user.email);
  });
});

describe("email TC-080b – thư do Quản lý gây ra (sự kiện 5, 6, 7) vẫn gửi khi đã chạm hạn mức", () => {
  it("hạn mức người nhận / tài khoản / tổng đều đã đầy: huỷ hộ đơn, huỷ hộ chuỗi, ngừng khách kèm huỷ vẫn có thư", async () => {
    setRecipientGuardForTest(
      createRecipientGuard({ nodeEnv: "test", limit: 1, accountLimit: 1, globalLimit: 1 }),
    );
    const ka = await createCustomer();
    // Thư của khách tự gây ra: cái đầu qua, cái sau bị chặn
    const first = await postBookingBody(ka.cookie, slotBody(w.A1.id, "2026-12-04", "06:00", 60));
    expect(first.status).toBe(201);
    expect((await cancelMine(ka.cookie, first.body.data.id)).status).toBe(200);
    await settled();
    expect(mailsTo(ka.user.email)).toHaveLength(1);

    // 5. Quản lý huỷ hộ đơn
    const d = await mkB({
      userId: ka.user.id,
      courtId: w.A1.id,
      startAt: plus(N0, 3 * DAY),
      minutes: 60,
    });
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Sân bảo trì" })).status).toBe(200);
    // 6. Quản lý huỷ hộ chuỗi
    const { series } = await mkSeries({
      userId: ka.user.id,
      courtId: w.A2.id,
      date: "2026-12-08",
      start: "06:00",
      minutes: 60,
      weeks: 2,
    });
    expect((await postCancelSeries(w.QL.cookie, series.id, { reason: "Sân bảo trì" })).status).toBe(
      200,
    );
    // 7. Ngừng khách kèm huỷ đơn sắp tới
    await mkB({
      userId: ka.user.id,
      courtId: w.A2.id,
      startAt: plus(N0, 4 * DAY),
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
    await settled();
    const subjects = mailsTo(ka.user.email).map((m) => m.subject);
    expect(subjects).toHaveLength(4);
    expect(subjects.slice(1)).toEqual([
      `Sân đã huỷ đơn #${d.id} của bạn`,
      "Sân đã huỷ 2 buổi định kỳ của bạn",
      "Sân đã huỷ 1 đơn của bạn",
    ]);
    // Hạn mức tổng (= 1) vẫn đầy vì thư đầu của KA → thư khách khác tự gây ra vẫn bị chặn: thư
    // Quản lý chỉ được miễn chứ không mở lại hạn mức cho khách.
    const kb = await createCustomer();
    expect(
      (await postBookingBody(kb.cookie, slotBody(w.B1.id, "2026-12-04", "07:00", 60))).status,
    ).toBe(201);
    await settled();
    expect(mailsTo(kb.user.email)).toHaveLength(0);
  });

  it("thư Quản lý không tiêu hạn mức của khách: sau 3 thư Quản lý, thư đầu của khách vẫn qua", async () => {
    setRecipientGuardForTest(
      createRecipientGuard({ nodeEnv: "test", limit: 1, accountLimit: 1, globalLimit: 1 }),
    );
    const ka = await createCustomer();
    for (let i = 0; i < 3; i++) {
      const d = await mkB({
        userId: ka.user.id,
        courtId: w.A1.id,
        startAt: plus(N0, 3 * DAY + i * 2 * 60 * MINUTE),
        minutes: 60,
      });
      expect((await postCancel(w.QL.cookie, d.id, { reason: "Sân bảo trì" })).status).toBe(200);
    }
    const b = await postBookingBody(ka.cookie, slotBody(w.B1.id, "2026-12-05", "06:00", 60));
    expect(b.status).toBe(201);
    await settled();
    expect(mailsTo(ka.user.email)).toHaveLength(4);
  });
});
