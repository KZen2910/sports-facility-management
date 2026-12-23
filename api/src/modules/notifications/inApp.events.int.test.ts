import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { postBookingBody } from "../../../test/bookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { ensureTestDatabase } from "../../../test/db";
import {
  allLogLines,
  outbox,
  resetMail,
  spyLogs,
  type LogSpies,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import {
  mkB,
  mkD123,
  moveBody,
  N0,
  plus,
  postMove,
  postUndo,
  vn,
} from "../../../test/moveFixtures";
import {
  type NotificationWorld,
  countOf,
  inboxOf,
  notificationWorld,
  totalRows,
  wipeNotifications,
} from "../../../test/notificationFixtures";
import { CS, deactivateBody } from "../../../test/peopleFixtures";
import { cancelSeries, postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { postMeUndoCancel, postUndoCancel } from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { drain, setTransportForTest } from "./dispatcher";
import { notify } from "./notify";

// notification-center: tạo thông báo cho sự kiện đơn (bảng 2.6, ADR-0042). TC-1774..1789, 1792,
// 1799, 1811 (tích hợp, cần MySQL test). Hẹn giờ 45 giây được thay bằng bộ ghi có gộp theo khoá
// (như scheduleDelayed thật); quyết định gửi hay bỏ vẫn chạy thật từ DB.
const { pending } = vi.hoisted(() => ({ pending: new Map<string, { run: () => void }>() }));
vi.mock("./delayed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./delayed")>()),
  scheduleDelayed: (run: () => void, _ms: number, opts: { key?: string } = {}) => {
    pending.set(opts.key ?? `anon:${pending.size}`, { run });
    return "scheduled";
  },
}));

let w: NotificationWorld;
let logs: LogSpies;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const REASON = "Sân bảo trì";

const elapse = async () => {
  const runs = [...pending.values()];
  pending.clear();
  for (const p of runs) p.run();
  await drain();
};
const book = (courtId: number, date: string, time: string, cookie = w.KA.cookie) =>
  postBookingBody(cookie, {
    courtId,
    startAt: vn(date, time).toISOString(),
    endAt: plus(vn(date, time), 60 * 60_000).toISOString(),
  });
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await notificationWorld();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  pending.clear();
  await resetMail();
  vi.restoreAllMocks();
  logs = spyLogs();
  await wipeNotifications(w);
});
afterEach(async () => {
  vi.useRealTimers();
  await drain();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
  await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("đặt sân", () => {
  it("TC-1774, TC-1811: Quản lý + Nhân viên đúng cụm nhận 1 dòng; khách và cụm khác không; ảnh chụp không đổi", async () => {
    const res = await book(w.A1.id, "2026-12-10", "18:00");
    expect(res.status).toBe(201);
    const id = res.body.data.id as number;
    await drain();
    for (const admin of [w.QL, w.QL2]) {
      const rows = await inboxOf(admin.user.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        type: "BOOKING_CREATED",
        title: `Đơn mới #${id}`,
        href: `/admin/bookings?bookingId=${id}`,
        venueId: null,
        readAt: null,
      });
      expect(rows[0]?.body).toBe(`Nguyễn Văn An đặt Sân 1 · ${w.A.name}, 18:00–19:00 10/12/2026`);
    }
    const staff = await inboxOf(w.NV.user.id);
    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({ href: "/staff", venueId: w.A.id, ref: `booking:${id}` });
    expect(await countOf(w.NV2.user.id)).toBe(0);
    expect(await countOf(w.KA.user.id)).toBe(0);

    // Ảnh chụp lúc tạo: đổi tên khách / giá / tên sân sau đó không đổi dòng đã tạo (TC-1811)
    const before = await inboxOf(w.QL.user.id);
    await prisma.user.update({ where: { id: w.KA.user.id }, data: { name: "Tên khác" } });
    await prisma.booking.update({ where: { id }, data: { totalPrice: 1 } });
    await prisma.court.update({ where: { id: w.A1.id }, data: { name: "Sân đổi tên" } });
    expect(await inboxOf(w.QL.user.id)).toEqual(before);
    await prisma.court.update({ where: { id: w.A1.id }, data: { name: "Sân 1" } });
    await prisma.user.update({ where: { id: w.KA.user.id }, data: { name: "Nguyễn Văn An" } });
  });

  it("TC-1775: đặt chuỗi 4 buổi → mỗi người nhận đúng 1 dòng SERIES_CREATED", async () => {
    const res = await postRecurring(w.KA.cookie, seriesBody(w.A1.id, "2026-12-15", "18:00", 60, 4));
    expect(res.status).toBe(201);
    await drain();
    const rows = await inboxOf(w.QL.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "SERIES_CREATED", title: "Đơn định kỳ mới" });
    expect(rows[0]?.body).toContain("4 buổi");
    expect(rows[0]?.href).toMatch(/^\/admin\/bookings\?recurringId=\d+$/);
    expect(await countOf(w.NV.user.id)).toBe(1);
    expect(await countOf(w.KA.user.id)).toBe(0);
  });

  it("TC-1779: đặt trùng giờ (409) hoặc dữ liệu sai (400) → không ai nhận", async () => {
    expect((await book(w.A1.id, "2026-12-10", "18:00")).status).toBe(201);
    await drain();
    await wipeNotifications(w);
    const conflict = await book(w.A1.id, "2026-12-10", "18:00", w.KB.cookie);
    expect(conflict.status).toBe(409);
    expect((await postBookingBody(w.KA.cookie, { courtId: "x" })).status).toBe(400);
    await drain();
    expect(await totalRows(w)).toBe(0);
  });

  it("TC-1788: email tắt / khách tắt nhận email → thông báo trong web vẫn tạo", async () => {
    setTransportForTest(null);
    await book(w.A1.id, "2026-12-10", "18:00");
    await drain();
    expect(await countOf(w.QL.user.id)).toBe(1);
    await resetMail();
    await wipeNotifications(w);
    await prisma.user.update({
      where: { id: w.KA.user.id },
      data: { notifyBookingConfirmed: false },
    });
    await book(w.A1.id, "2026-12-10", "19:00");
    await drain();
    expect(outbox()).toHaveLength(0);
    expect(await countOf(w.QL.user.id)).toBe(1);
    await prisma.user.update({
      where: { id: w.KA.user.id },
      data: { notifyBookingConfirmed: true },
    });
  });

  it("TC-1778: tài khoản ngừng hoạt động không nhận", async () => {
    await prisma.user.updateMany({
      where: { id: { in: [w.QL2.user.id, w.NV.user.id] } },
      data: { isActive: false },
    });
    try {
      await book(w.A1.id, "2026-12-10", "18:00");
      await drain();
      expect(await countOf(w.QL2.user.id)).toBe(0);
      expect(await countOf(w.NV.user.id)).toBe(0);
      expect(await countOf(w.QL.user.id)).toBe(1);
    } finally {
      await prisma.user.updateMany({
        where: { id: { in: [w.QL2.user.id, w.NV.user.id] } },
        data: { isActive: true },
      });
    }
  });

  it("TC-1789: ghi thông báo lỗi → đặt sân vẫn 201, email vẫn gửi, log không lộ dữ liệu", async () => {
    vi.spyOn(prisma.notification, "create").mockImplementation((() => {
      throw new Error("db down Nguyễn Văn An an@gmail.com");
    }) as never);
    const res = await book(w.A1.id, "2026-12-10", "18:00");
    expect(res.status).toBe(201);
    await drain();
    expect(outbox()).toHaveLength(1);
    vi.restoreAllMocks();
    expect(await totalRows(w)).toBe(0);
    const lines = allLogLines(logs).filter((l) => l.startsWith("[inapp]"));
    expect(lines.some((l) => l.includes("result=failed"))).toBe(true);
    for (const line of lines) {
      expect(line).not.toContain("Nguyễn");
      expect(line).not.toContain("@");
    }
  });
});

describe("khách huỷ", () => {
  it("TC-1780, TC-1776: khách huỷ một đơn → chỉ sau hẹn giờ; khách không nhận thông báo của chính mình", async () => {
    const d = await mkD123(w);
    const res = await cancelMine(w.KA.cookie, d.id);
    expect(res.status).toBe(200);
    await drain();
    expect(await totalRows(w)).toBe(0);
    await elapse();
    const rows = await inboxOf(w.QL.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "BOOKING_CANCELLED", title: `Khách huỷ đơn #${d.id}` });
    expect(await countOf(w.NV.user.id)).toBe(1);
    expect(await countOf(w.KA.user.id)).toBe(0);
  });

  it("TC-1780b: huỷ rồi khôi phục trong cửa sổ hoàn tác → 0 dòng", async () => {
    const d = await mkD123(w);
    const res = await cancelMine(w.KA.cookie, d.id);
    const eventId = res.body.data.undo.eventId as number;
    expect((await postMeUndoCancel(w.KA.cookie, d.id, { eventId })).status).toBe(200);
    await elapse();
    expect(await totalRows(w)).toBe(0);
  });

  it("TC-1780c: huỷ cả chuỗi → nhận ngay, 1 dòng kèm số buổi", async () => {
    const created = await postRecurring(
      w.KA.cookie,
      seriesBody(w.A1.id, "2026-12-15", "18:00", 60, 4),
    );
    const id = created.body.data.id as number;
    await drain();
    await wipeNotifications(w);
    const res = await cancelSeries(w.KA.cookie, id);
    expect(res.status).toBe(200);
    await drain();
    const rows = await inboxOf(w.QL.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.type).toBe("SERIES_CANCELLED");
    expect(rows[0]?.body).toMatch(/huỷ \d+ buổi còn lại/);
  });
});

describe("Quản lý huỷ hộ", () => {
  it("TC-1781, TC-1776a: khách + Nhân viên + Quản lý khác nhận; người huỷ không nhận; cụm khác không", async () => {
    const d = await mkD123(w);
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).status).toBe(200);
    await drain();
    expect(await totalRows(w)).toBe(0); // chưa hết hẹn giờ
    await elapse();
    const own = await inboxOf(w.KA.user.id);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({
      type: "BOOKING_CANCELLED_BY_ADMIN",
      title: `Đơn #${d.id} đã bị huỷ`,
      href: "/account/bookings",
    });
    expect(own[0]?.body).toContain(`Lý do: ${REASON}`);
    expect((await inboxOf(w.QL2.user.id))[0]?.title).toBe(`Quản lý huỷ đơn #${d.id}`);
    expect(await countOf(w.NV.user.id)).toBe(1);
    expect(await countOf(w.QL.user.id)).toBe(0);
    expect(await countOf(w.NV2.user.id)).toBe(0);
  });

  it("TC-1782: huỷ hộ rồi hoàn tác → không ai nhận, không email", async () => {
    const d = await mkD123(w);
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    const eventId = res.body.data.undo.eventId as number;
    expect((await postUndoCancel(w.QL.cookie, d.id, { eventId })).status).toBe(200);
    await elapse();
    expect(await totalRows(w)).toBe(0);
    expect(outbox()).toHaveLength(0);
  });

  it("TC-1783: huỷ hộ cả chuỗi → mỗi người 1 dòng kèm số buổi", async () => {
    const created = await postRecurring(
      w.KA.cookie,
      seriesBody(w.A1.id, "2026-12-15", "18:00", 60, 4),
    );
    const id = created.body.data.id as number;
    await drain();
    await wipeNotifications(w);
    const res = await postCancelSeries(w.QL.cookie, id, { reason: REASON });
    expect(res.status).toBe(200);
    await drain();
    for (const user of [w.KA, w.NV, w.QL2]) expect(await countOf(user.user.id)).toBe(1);
    expect((await inboxOf(w.KA.user.id))[0]?.body).toMatch(/^\d+ buổi/);
    expect(await countOf(w.QL.user.id)).toBe(0);
  });

  it("TC-1784, TC-1792: huỷ hàng loạt khi ngừng khách → khách không nhận; mỗi cụm chỉ thấy số đơn của mình", async () => {
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-12", "18:00"),
    });
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-13", "18:00"),
    });
    await mkB({
      userId: w.KB.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-12-14", "18:00"),
    });
    const res = await CS(w.QL.cookie, w.KB.user.id, deactivateBody());
    expect(res.status).toBe(200);
    await drain();
    expect(await countOf(w.KB.user.id)).toBe(0);
    expect((await inboxOf(w.NV.user.id))[0]?.body).toContain("2 đơn");
    expect((await inboxOf(w.NV2.user.id))[0]?.body).toContain("1 đơn");
    expect((await inboxOf(w.QL2.user.id))[0]?.body).toContain("3 đơn");
    expect(await countOf(w.QL.user.id)).toBe(0);
    await prisma.user.update({ where: { id: w.KB.user.id }, data: { isActive: true } });
  });
});

describe("Quản lý dời đơn", () => {
  it("TC-1785: sau hẹn giờ khách + Nhân viên + Quản lý khác nhận; trước đó chưa có", async () => {
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-09", "19:00")));
    expect(res.status).toBe(200);
    await drain();
    expect(await totalRows(w)).toBe(0);
    await elapse();
    const own = (await inboxOf(w.KA.user.id))[0];
    expect(own).toMatchObject({
      type: "BOOKING_RESCHEDULED",
      title: `Đơn #${d.id} đã đổi lịch`,
      href: "/account/bookings",
    });
    expect(own?.body).toContain("Sân 1 18:00–19:30 → Sân 2 19:00–20:30, 09/12/2026");
    expect(await countOf(w.NV.user.id)).toBe(1);
    expect(await countOf(w.QL2.user.id)).toBe(1);
    expect(await countOf(w.QL.user.id)).toBe(0);
  });

  it("TC-1785b: dời sang cụm khác bị từ chối (422 COURT_NOT_IN_VENUE) → không ai nhận thông báo", async () => {
    const d = await mkD123(w);
    const moved = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.B1.id, "2026-12-09", "18:00"), "200000"),
    );
    expect(moved.status).toBe(422);
    expect(moved.body.error.code).toBe("COURT_NOT_IN_VENUE");
    await elapse();
    expect(await totalRows(w)).toBe(0);
  });

  it("TC-1786: dời 2 lần → 1 thông báo; dời về chỗ cũ → 0; dời rồi hoàn tác → 0", async () => {
    const d = await mkD123(w);
    await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    await elapse();
    expect(await countOf(w.KA.user.id)).toBe(1);

    const e = await mkD123(w, { courtId: w.A3.id });
    await wipeNotifications(w);
    await postMove(w.QL.cookie, e.id, moveBody(e, to(w.A3.id, "2026-12-09", "19:30")));
    await postMove(
      w.QL.cookie,
      e.id,
      moveBody(
        { courtId: w.A3.id, startAt: vn("2026-12-09", "19:30"), status: BookingStatus.CONFIRMED },
        to(w.A3.id, "2026-12-09", "18:00"),
      ),
    );
    await elapse();
    expect(await totalRows(w)).toBe(0);

    const f = await mkD123(w, { courtId: w.A4.id });
    const moved = await postMove(
      w.QL.cookie,
      f.id,
      moveBody(f, to(w.A4.id, "2026-12-10", "18:00")),
    );
    if (moved.status === 200) {
      await postUndo(w.QL.cookie, f.id, { moveId: moved.body.data.move.id });
      await elapse();
      expect(await totalRows(w)).toBe(0);
    }
  });

  it("TC-1777: hai Quản lý cùng dời trong cửa sổ hoàn tác → không ai trong hai người nhận, khách vẫn nhận", async () => {
    const d = await mkD123(w);
    await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    await postMove(
      w.QL2.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    await elapse();
    expect(await countOf(w.QL.user.id)).toBe(0);
    expect(await countOf(w.QL2.user.id)).toBe(0);
    expect(await countOf(w.KA.user.id)).toBe(1);
  });
});

describe("tranh chấp và quyền riêng tư", () => {
  it("TC-1787: hai việc cùng một thao tác chạy song song → mỗi người đúng 1 dòng, 1 thư", async () => {
    const d = await mkD123(w);
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    const statusEventId = res.body.data.undo.eventId as number;
    pending.clear();
    const event = { kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: d.id, statusEventId } as const;
    notify(event);
    notify(event);
    await drain();
    expect(await countOf(w.KA.user.id)).toBe(1);
    expect(await countOf(w.NV.user.id)).toBe(1);
    expect(outbox()).toHaveLength(1);
  });

  it("TC-1799: không dòng nào chứa email / số điện thoại của khách", async () => {
    const d = await mkD123(w);
    await book(w.A1.id, "2026-12-10", "18:00");
    await postCancel(w.QL.cookie, d.id, { reason: REASON });
    await elapse();
    const rows = await prisma.notification.findMany({
      where: { userId: { in: [w.QL.user.id, w.QL2.user.id, w.NV.user.id, w.KA.user.id] } },
    });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const text = `${row.title} ${row.body} ${row.href}`;
      expect(text).not.toContain("@");
      expect(text).not.toContain(w.KA.user.email);
      expect(text).not.toContain("0901234567");
    }
  });
});
