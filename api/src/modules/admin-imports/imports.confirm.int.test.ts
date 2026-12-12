import { deleteBookings } from "../../../test/bookingCleanup";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  THREE,
  TWO,
  TWO_NEW,
  confirmReq,
  courtRow,
  emptyVenue,
  fMax,
  fOk,
  importApp,
  importWorld,
  previewId,
  previewReq,
  priceRows,
  resetVenue,
  venueSnapshot,
} from "../../../test/importFixtures";
import { makeFile } from "../../../test/importXlsx";
import { at, postBooking, rulesOf } from "../../../test/pricingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { publishSlots } from "../browse/slots.events";
import { createPreviewStore, previewStore } from "./imports.store";

// excel-import TC-H01..H20 (Int): xác nhận nhập. Mỗi test bắt đầu từ cụm V7 nguyên vẹn (resetVenue).

vi.mock("../browse/slots.events", async (original) => {
  const actual = await original<typeof import("../browse/slots.events")>();
  return { ...actual, publishSlots: vi.fn(actual.publishSlots) };
});

let w: ImportWorld;
const STALE = "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  vi.mocked(publishSlots).mockClear();
  await resetVenue(w.venue, w.pick.id);
  await deleteBookings({ where: { court: { venueId: w.venue.id } } });
  await prisma.sport.updateMany({ where: { id: w.pick.id }, data: { isActive: true } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const ok = () => fOk(w.pick.name);
const idOf = (file: Uint8Array, cookie = w.QL.cookie, venueId = w.venue.id) =>
  previewId(cookie, venueId, file);
const courtIds = () => [w.venue.c1.id, w.venue.c2.id];
const countRules = (venueId = w.venue.id) =>
  prisma.priceRule.count({ where: { court: { venueId } } });

describe("excel-import TC-H01..H05: ghi đúng, một lần", () => {
  it("TC-H01: F-OK ghi đúng, Sân 2 giữ nguyên (cùng id, cùng khung)", async () => {
    const s2Before = await rulesOf([w.venue.c2.id]);
    const s2IdsBefore = (
      await prisma.priceRule.findMany({ where: { courtId: w.venue.c2.id }, select: { id: true } })
    ).map((r) => r.id);
    const id = await idOf(ok());
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      venueId: w.venue.id,
      courtsCreated: 1,
      courtsReplaced: 2,
      rulesWritten: 28,
    });
    const s3 = await prisma.court.findFirst({ where: { venueId: w.venue.id, name: "Sân 3" } });
    expect(s3).toMatchObject({ isActive: true, sportId: w.pick.id });
    expect((await rulesOf([w.venue.c1.id])).length).toBe(14);
    expect(await rulesOf([s3?.id ?? 0])).toHaveLength(14);
    expect(await rulesOf([w.venue.c2.id])).toEqual(s2Before);
    expect(
      (
        await prisma.priceRule.findMany({ where: { courtId: w.venue.c2.id }, select: { id: true } })
      ).map((r) => r.id),
    ).toEqual(s2IdsBefore);
  });

  it("TC-H02: giá lưu đúng từng chữ số, không phần lẻ", async () => {
    const file = makeFile({
      courts: [],
      prices: [
        ["Sân 1", "Thứ 2", "06:00", "10:00", 10000],
        ["Sân 1", "Thứ 2", "10:00", "17:00", 300000],
        ["Sân 1", "Thứ 2", "17:00", "23:00", 10000000],
      ],
    });
    expect((await confirmReq(w.QL.cookie, { previewId: await idOf(file) })).status).toBe(200);
    const rules = await prisma.priceRule.findMany({
      where: { courtId: w.venue.c1.id },
      orderBy: { startTime: "asc" },
    });
    expect(rules.map((r) => r.pricePerHour.toString())).toEqual(["10000", "300000", "10000000"]);
  });

  it("TC-H03: đơn cũ giữ giá, đơn đặt sau nhận giá mới", async () => {
    const before = await postBooking(w.KH.cookie, w.venue.c1.id, at(1, 8), at(1, 9, 0));
    expect(before.status).toBe(201);
    const id = await idOf(ok());
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    const after = await postBooking(w.KH.cookie, w.venue.c1.id, at(2, 8), at(2, 9, 0));
    expect(after.status).toBe(201);
    const rows = await prisma.booking.findMany({
      where: { courtId: w.venue.c1.id },
      // Theo thứ tự tạo (không theo startAt): thứ Hai và thứ Ba gần nhất đổi chỗ nhau tuỳ hôm nay là thứ mấy
      orderBy: { id: "asc" },
    });
    expect(rows.map((b) => b.totalPrice.toString())).toEqual(["200000", "180000"]);
  });

  it("TC-H04: publishSlots đúng 1 lần {venue} sau commit; không gọi khi 409 / 410", async () => {
    const id = await idOf(ok());
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    expect(publishSlots).toHaveBeenCalledTimes(1);
    expect(publishSlots).toHaveBeenCalledWith({ kind: "venue", venueId: w.venue.id });
    vi.mocked(publishSlots).mockClear();
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(410);
    expect(publishSlots).not.toHaveBeenCalled();
    await resetVenue(w.venue, w.pick.id);
    const id2 = await idOf(ok());
    await prisma.court.create({ data: { venueId: w.venue.id, name: "Sân 3", sportId: w.pick.id } });
    expect((await confirmReq(w.QL.cookie, { previewId: id2 })).status).toBe(409);
    expect(publishSlots).not.toHaveBeenCalled();
  });

  it("TC-H05: xác nhận hai lần cùng previewId → lần 2 là 410, không nhân đôi", async () => {
    const id = await idOf(ok());
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    const rules = await countRules();
    const courts = await prisma.court.count({ where: { venueId: w.venue.id } });
    const again = await confirmReq(w.QL.cookie, { previewId: id });
    expect(again.status).toBe(410);
    expect(again.body.error).toEqual({
      code: "IMPORT_PREVIEW_EXPIRED",
      message: "Bản xem trước đã hết hạn, vui lòng tải lại file",
    });
    expect(await countRules()).toBe(rules);
    expect(await prisma.court.count({ where: { venueId: w.venue.id } })).toBe(courts);
  });
});

describe("excel-import TC-H06, H07: hết hạn và không có", () => {
  it("TC-H06: +29:59 còn dùng được, +30:00 hết hạn (đồng hồ của kho)", async () => {
    let now = 1_000_000;
    const store = createPreviewStore({ now: () => now });
    const small = importApp({ store });
    try {
      const a = await previewId(w.QL.cookie, w.venue.id, ok(), small);
      now += 30 * 60_000 - 1000;
      expect((await confirmReq(w.QL.cookie, { previewId: a }, small)).status).toBe(200);
      await resetVenue(w.venue, w.pick.id);
      const b = await previewId(w.QL.cookie, w.venue.id, ok(), small);
      now += 30 * 60_000;
      const before = await venueSnapshot(w.venue.id);
      const res = await confirmReq(w.QL.cookie, { previewId: b }, small);
      expect(res.status).toBe(410);
      expect(await venueSnapshot(w.venue.id)).toEqual(before);
    } finally {
      store.stop();
    }
  });

  it("TC-H07: previewId chưa từng có, hoặc kho đã bị xoá → 410", async () => {
    expect((await confirmReq(w.QL.cookie, { previewId: "A".repeat(22) })).status).toBe(410);
    const id = await idOf(ok());
    previewStore.reset();
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.status).toBe(410);
  });
});

describe("excel-import TC-H08..H12, H14, H20: dữ liệu đổi sau xem trước → 409 IMPORT_STALE", () => {
  const expectStale = async (id: string) => {
    const before = await venueSnapshot(w.venue.id);
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: "IMPORT_STALE", message: STALE });
    expect(await venueSnapshot(w.venue.id)).toEqual(before);
    // entry đã bị xoá
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(410);
  };

  it("TC-H08: có người tạo 'Sân 3' qua API sau khi xem trước", async () => {
    const id = await idOf(ok());
    const created = await request(app)
      .post(`/api/admin/venues/${w.venue.id}/courts`)
      .set("Cookie", w.QL2.cookie)
      .send({ name: "Sân 3", sportId: w.pick.id });
    expect(created.status).toBe(201);
    await expectStale(id);
    expect(await prisma.priceRule.count({ where: { courtId: w.venue.c1.id } })).toBe(21);
  });

  it("TC-H09: đổi giờ mở cửa", async () => {
    const id = await idOf(ok());
    await prisma.venue.update({
      where: { id: w.venue.id },
      data: { openTime: "07:00", closeTime: "22:00" },
    });
    await expectStale(id);
  });

  it("TC-H10: sửa khung của sân BỊ THAY → 409; sân KHÔNG bị thay → vẫn 200", async () => {
    const a = await idOf(ok());
    await prisma.priceRule.updateMany({
      where: { courtId: w.venue.c1.id, dayOfWeek: 1, startTime: "06:00" },
      data: { pricePerHour: 123000 },
    });
    await expectStale(a);
    await resetVenue(w.venue, w.pick.id);
    const b = await idOf(ok());
    await prisma.priceRule.updateMany({
      where: { courtId: w.venue.c2.id, dayOfWeek: 1, startTime: "06:00" },
      data: { pricePerHour: 123000 },
    });
    expect((await confirmReq(w.QL.cookie, { previewId: b })).status).toBe(200);
  });

  it("TC-H11: đổi môn của Sân 1; ngừng môn của sân mới", async () => {
    const a = await idOf(ok());
    await prisma.court.update({ where: { id: w.venue.c1.id }, data: { sportId: w.badm.id } });
    await expectStale(a);
    await resetVenue(w.venue, w.pick.id);
    const b = await idOf(ok());
    await prisma.sport.update({ where: { id: w.pick.id }, data: { isActive: false } });
    await expectStale(b);
  });

  it("TC-H12: đơn đặt thêm và sân ngừng chỉ đổi cảnh báo → vẫn 200", async () => {
    const id = await idOf(ok());
    expect((await postBooking(w.KH.cookie, w.venue.c1.id, at(3, 8), at(3, 9, 0))).status).toBe(201);
    await prisma.court.update({ where: { id: w.venue.c2.id }, data: { isActive: false } });
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
  });

  it("TC-H14: có người tạo 'San 3' (khác dấu) sau khi xem trước → 409", async () => {
    const id = await idOf(ok());
    await prisma.court.create({ data: { venueId: w.venue.id, name: "San 3", sportId: w.pick.id } });
    await expectStale(id);
    expect(await prisma.court.count({ where: { venueId: w.venue.id, name: "Sân 3" } })).toBe(
      // utf8mb4_unicode_ci coi "San 3" = "Sân 3"
      1,
    );
  });

  it("TC-H20: hai quản lý xem trước hai file khác nhau; người sau bị 409", async () => {
    const a = await idOf(ok());
    const bFile = makeFile({ courts: [], prices: priceRows("Sân 1", TWO) });
    const b = await idOf(bFile, w.QL2.cookie);
    expect((await confirmReq(w.QL.cookie, { previewId: a })).status).toBe(200);
    const res = await confirmReq(w.QL2.cookie, { previewId: b });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("IMPORT_STALE");
  });
});

describe("excel-import TC-H15..H19: các trường hợp riêng", () => {
  it("TC-H15: cụm ngừng hoạt động vẫn nhập được", async () => {
    await prisma.venue.update({ where: { id: w.venue.id }, data: { isActive: false } });
    const id = await idOf(ok());
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
  });

  it("TC-H16: cụm chưa có sân con → bỏ câu khoá courts, tạo sân + khung", async () => {
    const v9 = await emptyVenue();
    const file = makeFile({
      courts: [courtRow("Sân 1", w.pick.name)],
      prices: priceRows("Sân 1", TWO_NEW),
    });
    const id = await idOf(file, w.QL.cookie, v9.id);
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ courtsCreated: 1, courtsReplaced: 1, rulesWritten: 14 });
    expect(await countRules(v9.id)).toBe(14);
  });

  it("TC-H17: F-MAX (50 sân mới, 2.000 khung) ghi đủ, đúng từng sân", async () => {
    const id = await idOf(fMax(w.pick.name));
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ courtsCreated: 50, rulesWritten: 2000 });
    const courts = await prisma.court.findMany({
      where: { venueId: w.venue.id, name: { startsWith: "Sân mới" } },
      include: { _count: { select: { priceRules: true } } },
    });
    expect(courts).toHaveLength(50);
    expect(courts.every((c) => c._count.priceRules === 40)).toBe(true);
    expect(await countRules()).toBe(35 + 2000);
  });

  it("TC-H18: sân ngoài file không bị đổi tên / môn / trạng thái, không bị xoá", async () => {
    await prisma.court.update({ where: { id: w.venue.c2.id }, data: { isActive: false } });
    const id = await idOf(ok());
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    const s2 = await prisma.court.findUnique({ where: { id: w.venue.c2.id } });
    expect(s2).toMatchObject({ name: "Sân 2", isActive: false, sportId: w.pick.id });
    expect(await prisma.court.count({ where: { venueId: w.venue.id } })).toBe(3);
  });

  it("TC-H19: môn viết HOA vẫn khớp, sân tạo với sportId đúng", async () => {
    const file = makeFile({
      courts: [courtRow("Sân 3", w.badm.name.toUpperCase())],
      prices: priceRows("Sân 3", TWO_NEW, [1]),
    });
    const id = await idOf(file);
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    const s3 = await prisma.court.findFirst({ where: { venueId: w.venue.id, name: "Sân 3" } });
    expect(s3?.sportId).toBe(w.badm.id);
  });

  it("sân mới không có dòng giá → tạo sân, 0 khung (QA-3)", async () => {
    const id = await idOf(makeFile({ courts: [courtRow("Sân 3", w.pick.name)], prices: [] }));
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.body.data).toMatchObject({ courtsCreated: 1, courtsReplaced: 0, rulesWritten: 0 });
  });

  it("file hợp lệ nhưng chỉ lặp lại dữ liệu hiện có không tạo previewId (NO_CHANGES)", async () => {
    const res = await previewReq(
      w.QL.cookie,
      w.venue.id,
      makeFile({ courts: [courtRow("Sân 1", w.pick.name)], prices: priceRows("Sân 1", THREE) }),
    );
    expect(res.body.data.previewId).toBeNull();
    expect(courtIds()).toHaveLength(2);
  });
});
