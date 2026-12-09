import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  getOptions,
  mkB,
  mkD123,
  moveBody,
  moveWorld,
  postMove,
  vn,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd GET /api/admin/bookings/:id/move-options: TC-049..TC-058.

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

type Slot = { startAt: string; status: string; totalPrice: string | null };
type Court = { id: number; name: string; slots: Slot[] };

describe("TC-049, TC-050: sân và các giờ bắt đầu", () => {
  it("chỉ sân cùng cụm, cùng môn, đang hoạt động; mốc 30 phút, giờ cuối 20:30", async () => {
    const d = await mkD123(w);
    const res = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10" });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    const data = res.body.data;
    const ids = (data.courts as Court[]).map((c) => c.id).sort((a, b) => a - b);
    expect(ids).toEqual([w.A1.id, w.A2.id, w.A5.id].sort((a, b) => a - b)); // không A3, A4, B1
    expect(data).toMatchObject({
      date: "2026-12-10",
      openTime: "06:00",
      closeTime: "22:00",
      slotMinutes: 30,
      booking: { id: d.id, durationMinutes: 90, totalPrice: "300000", courtId: w.A1.id },
    });
    const slots = (data.courts as Court[])[0]!.slots;
    expect(slots[0]?.startAt).toBe(vn("2026-12-10", "06:00").toISOString());
    expect(slots[slots.length - 1]?.startAt).toBe(vn("2026-12-10", "20:30").toISOString());
    expect(slots).toHaveLength(30);
    expect(res.body.meta.serverTime).toBe(N0.toISOString());
  });
});

describe("TC-051..TC-053: tình trạng và giá từng giờ", () => {
  it("CURRENT / PAST / BUSY / FREE; bỏ qua chính đơn và đơn huỷ; giá khớp POST; không lộ đơn khác", async () => {
    const d = await mkD123(w);
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-09", "19:00"),
      minutes: 60,
    });
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-09", "20:00"),
      minutes: 60,
      status: BookingStatus.CANCELLED,
    });
    vi.setSystemTime(vn("2026-12-09", "09:00"));
    const res = await getOptions(w.QL.cookie, d.id, { date: "2026-12-09" });
    expect(res.status).toBe(200);
    const byCourt = new Map((res.body.data.courts as Court[]).map((c) => [c.id, c.slots]));
    const at = (courtId: number, time: string) =>
      byCourt.get(courtId)?.find((s) => s.startAt === vn("2026-12-09", time).toISOString());
    expect(at(w.A1.id, "18:00")?.status).toBe("CURRENT");
    expect(at(w.A1.id, "18:30")?.status).toBe("FREE"); // chồng chính đơn → vẫn FREE
    expect(at(w.A2.id, "18:30")?.status).toBe("BUSY"); // 18:30 – 20:00 chồng 19:00 – 20:00
    expect(at(w.A2.id, "20:00")?.status).toBe("FREE"); // đơn huỷ không tính
    expect(at(w.A2.id, "09:00")?.status).toBe("PAST"); // slot ≤ now
    expect(at(w.A2.id, "09:30")?.status).toBe("FREE");
    // chỉ BUSY, không có tên / SĐT / mã đơn của đơn khác
    expect(JSON.stringify(res.body)).not.toMatch(/Đặng|0912345678|email|userId/);
    expect(Object.keys(at(w.A2.id, "18:30") ?? {}).sort()).toEqual([
      "startAt",
      "status",
      "totalPrice",
    ]);

    // TC-052: giá slot = giá POST sẽ tính
    const price = at(w.A2.id, "20:00")?.totalPrice;
    expect(price).toBe("300000");
    const move = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, { courtId: w.A2.id, date: "2026-12-09", time: "20:00" }, price ?? ""),
    );
    expect(move.status).toBe(200);
  });

  it("TC-052: slot thiếu bảng giá → totalPrice null", async () => {
    const d = await mkD123(w);
    await prisma.priceRule.deleteMany({ where: { courtId: w.A5.id, dayOfWeek: 4 } });
    const res = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10" }); // Thứ Năm
    const a5 = (res.body.data.courts as Court[]).find((c) => c.id === w.A5.id);
    expect(a5?.slots.every((s) => s.totalPrice === null)).toBe(true);
    const a2 = (res.body.data.courts as Court[]).find((c) => c.id === w.A2.id);
    expect(a2?.slots.every((s) => s.totalPrice === "300000")).toBe(true);
    await prisma.priceRule.create({
      data: {
        courtId: w.A5.id,
        dayOfWeek: 4,
        startTime: "00:00",
        endTime: "24:00",
        pricePerHour: 200_000,
      },
    });
  });
});

describe("TC-054: số câu SQL cố định", () => {
  it("nhiều sân / nhiều đơn không làm tăng số câu; tối đa 4 câu dữ liệu", async () => {
    const d = await mkD123(w);
    // Đếm lời gọi delegate Prisma của dữ liệu (bỏ `user`: requireAuth đọc phiên một câu)
    const spies = (["booking", "court", "priceRule"] as const).flatMap((name) =>
      (["findMany", "findUnique", "findFirst", "count"] as const).map((m) =>
        vi.spyOn(prisma[name] as unknown as Record<string, () => unknown>, m),
      ),
    );
    const count = () => spies.reduce((n, s) => n + s.mock.calls.length, 0);
    const small = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10" });
    expect(small.status).toBe(200);
    const smallCount = count();
    for (let i = 0; i < 20; i++) {
      await mkB({
        userId: w.KB.user.id,
        courtId: i % 2 ? w.A2.id : w.A5.id,
        startAt: vn("2026-12-10", `${String(6 + (i % 14)).padStart(2, "0")}:00`),
        minutes: 60,
      });
    }
    spies.forEach((s) => s.mockClear());
    const big = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10" });
    expect(big.status).toBe(200);
    expect(count()).toBe(smallCount);
    expect(smallCount).toBe(4);
    vi.restoreAllMocks();
  });
});

describe("TC-055..TC-058: lỗi và trường hợp biên", () => {
  it("TC-055: đơn không tồn tại → 404; CHECKED_IN → 422; ngày +85 → 422; ngày sai → 400", async () => {
    const d = await mkD123(w);
    expect((await getOptions(w.QL.cookie, 2_000_000_000, { date: "2026-12-10" })).status).toBe(404);
    const done = await mkD123(w, {
      status: BookingStatus.CHECKED_IN,
      startAt: vn("2026-12-11", "18:00"),
    });
    const nm = await getOptions(w.QL.cookie, done.id, { date: "2026-12-10" });
    expect(nm.status).toBe(422);
    expect(nm.body.error.code).toBe("BOOKING_NOT_MOVABLE");
    const far = await getOptions(w.QL.cookie, d.id, { date: "2027-03-02" });
    expect(far.status).toBe(422);
    expect(far.body.error.code).toBe("OUT_OF_MOVE_WINDOW");
    expect((await getOptions(w.QL.cookie, d.id, { date: "2027-03-01" })).status).toBe(200);
    expect((await getOptions(w.QL.cookie, d.id, { date: "2026-12-06" })).status).toBe(422);
    expect((await getOptions(w.QL.cookie, d.id, { date: "10/12/2026" })).status).toBe(400);
    expect((await getOptions(w.QL.cookie, d.id, {})).status).toBe(400);
  });

  it("TC-056: cụm đã ngừng → 200 với courts: []", async () => {
    const d = await mkD123(w);
    await prisma.venue.update({ where: { id: w.A.id }, data: { isActive: false } });
    try {
      const res = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10" });
      expect(res.status).toBe(200);
      expect(res.body.data.courts).toEqual([]);
    } finally {
      await prisma.venue.update({ where: { id: w.A.id }, data: { isActive: true } });
    }
  });

  it("TC-057: đơn lúc 06:30 VN thuộc đúng ngày VN, BUSY đúng (không phụ thuộc UTC)", async () => {
    const d = await mkD123(w);
    await mkB({ userId: w.KB.user.id, courtId: w.A2.id, startAt: vn("2026-12-10", "06:30") });
    const res = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10", courtId: w.A2.id });
    const slots = (res.body.data.courts as Court[])[0]!.slots;
    const status = (time: string) =>
      slots.find((s) => s.startAt === vn("2026-12-10", time).toISOString())?.status;
    expect(status("06:00")).toBe("BUSY"); // 06:00 – 07:30 chồng 06:30 – 08:00
    expect(status("08:00")).toBe("FREE");
    // ngày liền trước (UTC cùng ngày 10/12 lúc 23:30 UTC 09/12): không có BUSY
    const prev = await getOptions(w.QL.cookie, d.id, { date: "2026-12-09", courtId: w.A2.id });
    const prevSlots = (prev.body.data.courts as Court[])[0]!.slots;
    expect(prevSlots.some((s) => s.status === "BUSY")).toBe(false);
  });

  it("TC-058 (Q-QA-3): courtId khác cụm / khác môn / ngừng → 200 courts: []; sân hợp lệ → chỉ sân đó", async () => {
    const d = await mkD123(w);
    for (const id of [w.B1.id, w.A3.id, w.A4.id]) {
      const res = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10", courtId: id });
      expect(res.status).toBe(200);
      expect(res.body.data.courts).toEqual([]);
    }
    const ok = await getOptions(w.QL.cookie, d.id, { date: "2026-12-10", courtId: w.A2.id });
    expect((ok.body.data.courts as Court[]).map((c) => c.id)).toEqual([w.A2.id]);
  });
});
