import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { mkB, mkSeries } from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  HOUR,
  type LogSpies,
  N0,
  emailLogLines,
  emailWorld,
  plus,
  resetMail,
  settled,
  spyLogs,
  vn,
} from "../../../test/emailFixtures";
import { CS } from "../../../test/peopleFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// email TC-012, TC-013, TC-029, TC-014 (phần CS) – sự kiện 7: ngừng khách kèm huỷ đơn sắp tới.

let w: EmailWorld;
let logs: LogSpies;
const REASON = "Vi phạm nội quy";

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

// Khách mới có 3 đơn lẻ (2 ở A, 1 ở B) + chuỗi 4 buổi sắp tới ở A2
const customerWith7 = async (name = "Nguyễn Văn An") => {
  const k = await createCustomer({ name, phone: "0901234567" });
  const single = (courtId: number, date: string, time: string) =>
    mkB({ userId: k.user.id, courtId, startAt: vn(date, time), minutes: 60, price: 180_000 });
  const a1 = await single(w.A1.id, "2026-11-27", "08:00");
  const b1 = await single(w.B1.id, "2026-11-28", "09:00");
  const a2 = await single(w.A1.id, "2026-11-30", "10:00");
  const { ids } = await mkSeries({
    userId: k.user.id,
    courtId: w.A2.id,
    date: "2026-12-01",
    start: "19:00",
    minutes: 60,
    weeks: 4,
  });
  return { k, singles: [a1.id, b1.id, a2.id], seriesIds: ids };
};

const deactivate = (id: number, extra: Record<string, unknown> = {}) =>
  CS(w.QL.cookie, id, { isActive: false, cancelUpcoming: true, reason: REASON, ...extra });

describe("email TC-012 – ngừng khách kèm huỷ → 1 thư tổng hợp (design 8.9)", () => {
  it("cancelledCount 7; 7 dòng theo startAt, cụm + sân, lý do, không link nào", async () => {
    const { k, singles, seriesIds } = await customerWith7();
    const res = await deactivate(k.user.id);
    expect(res.status).toBe(200);
    expect(res.body.data.cancelledCount).toBe(7);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    const mail = mails[0];
    expect(mail?.to).toBe(k.user.email);
    expect(mail?.subject).toBe("Sân đã huỷ 7 đơn của bạn");
    const rows = (mail?.text ?? "").split("\n").filter((l) => /^- .* · #\d+ · /.test(l));
    expect(rows).toHaveLength(7);
    // theo startAt: A 27/11, B 28/11, A 30/11, rồi 4 buổi chuỗi
    expect(rows.map((r) => Number(/#(\d+)/.exec(r)?.[1]))).toEqual([...singles, ...seriesIds]);
    expect(rows[0]).toContain("CLB Pickleball Sao Mai – Sân 1");
    expect(rows[1]).toContain("Nhà thi đấu Bình Minh – Sân B1");
    expect(mail?.text).toContain(`Lý do: ${REASON}`);
    expect(mail?.text).toContain("Vui lòng liên hệ sân");
    for (const part of [mail?.html ?? "", mail?.text ?? ""]) {
      expect(part).not.toContain("/account/bookings");
      expect(part).not.toContain("href");
      expect(part).not.toContain("/venues");
    }
    expect(JSON.stringify(mail)).not.toContain("Lê Quản Lý");
  });

  it("TC-029 – nhiều cụm: mỗi cụm một dòng 'tên – địa chỉ', theo thứ tự xuất hiện [Q-QA-03]", async () => {
    const { k } = await customerWith7();
    expect((await deactivate(k.user.id)).status).toBe(200);
    const [mail] = await settled();
    expect(mail?.text).toContain(
      "Mọi thắc mắc vui lòng liên hệ sân:\n- CLB Pickleball Sao Mai – 12 Lê Lợi, Quận 1\n- Nhà thi đấu Bình Minh – 5 Trần Phú, Quận 5",
    );
  });
});

describe("email TC-013 – ngừng khách không có đơn bị huỷ → 0 thư (design 8.9)", () => {
  it("(a) không chọn huỷ, (b) cancelledCount 0, (c) mở lại", async () => {
    const a = await customerWith7();
    expect((await CS(w.QL.cookie, a.k.user.id, { isActive: false })).status).toBe(200);
    const b = await createCustomer();
    const res = await deactivate(b.user.id);
    expect(res.status).toBe(200);
    expect(res.body.data.cancelledCount).toBe(0);
    expect((await CS(w.QL.cookie, a.k.user.id, { isActive: true })).status).toBe(200);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });
});

describe("email TC-014 (CS) – không phải Quản lý → 403, 0 thư", () => {
  it("nhân viên / khách gọi CS", async () => {
    const { k } = await customerWith7();
    expect(
      (await CS(w.NV.cookie, k.user.id, { isActive: false, cancelUpcoming: true, reason: REASON }))
        .status,
    ).toBe(403);
    expect(
      (await CS(w.KB.cookie, k.user.id, { isActive: false, cancelUpcoming: true, reason: REASON }))
        .status,
    ).toBe(403);
    expect(await settled()).toEqual([]);
  });
});

describe("email TC-045 (phần CS) – thư ngừng KB chỉ có đơn của KB", () => {
  it("đơn của khách khác cùng sân không nằm trong thư", async () => {
    const other = await customerWith7("Khách khác");
    const kb = await createCustomer({ name: "Trần Thị Bình" });
    const own = await mkB({
      userId: kb.user.id,
      courtId: w.B1.id,
      startAt: plus(vn("2026-11-29", "06:00"), HOUR),
      minutes: 60,
    });
    expect((await deactivate(kb.user.id)).status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe(kb.user.email);
    expect(mails[0]?.subject).toBe("Sân đã huỷ 1 đơn của bạn");
    expect(mails[0]?.text).toContain(`#${own.id}`);
    for (const id of [...other.singles, ...other.seriesIds]) {
      expect(mails[0]?.text).not.toMatch(new RegExp(`#${id}\\b`));
    }
  });
});
