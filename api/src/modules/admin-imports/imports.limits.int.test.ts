import http from "node:http";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { listen } from "../../../test/exportFixtures";
import {
  type ImportWorld,
  confirmReq,
  fOk,
  importApp,
  importWorld,
  previewId,
  previewReq,
  resetVenue,
  templateReq,
} from "../../../test/importFixtures";
import { cleanupVenueData, createUserWithCookie } from "../../../test/venueFixtures";
import { sleep } from "../../../test/pricingFixtures";
import { XLSX_MIME } from "../admin-exports/xlsxWriter";
import { createImportLock } from "./imports.lock";
import { createImportLimiter } from "./imports.rateLimit";
import { previewStore } from "./imports.store";

// excel-import TC-J01..J05 (Int): rate limit, khoá đọc 1 / tài khoản và 2 toàn hệ thống.
// Không giả Date: limiter đo cửa sổ bằng đồng hồ thật.

let w: ImportWorld;
const MIB = 1024 * 1024;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  await resetVenue(w.venue, w.pick.id);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const file = () => fOk(w.pick.name);

describe("excel-import TC-J01..J03: rate limit theo tài khoản", () => {
  it("TC-J01: xem trước và xác nhận chung một bộ đếm; template không tiêu lượt; tài khoản khác không bị ảnh hưởng", async () => {
    const small = importApp({ limiter: createImportLimiter(3) });
    const first = await previewReq(w.QL.cookie, w.venue.id, file(), small);
    expect(first.status).toBe(200);
    expect((await previewReq(w.QL.cookie, w.venue.id, file(), small)).status).toBe(200);
    const id = (await previewReq(w.QL.cookie, w.venue.id, file(), small)).body.data
      .previewId as string;
    for (let i = 0; i < 5; i++)
      expect((await templateReq(w.QL.cookie, w.venue.id, small)).status).toBe(200);
    const limited = await confirmReq(w.QL.cookie, { previewId: id }, small);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toEqual({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút",
    });
    expect((await previewReq(w.QL2.cookie, w.venue.id, file(), small)).status).toBe(200);
  });

  it("TC-J02: mọi kết quả đều tiêu lượt (413, 415, 422, 410)", async () => {
    const small = importApp({ limiter: createImportLimiter(5) });
    const big = Buffer.alloc(2 * MIB, 3);
    expect((await previewReq(w.QL.cookie, w.venue.id, big, small)).status).toBe(413);
    expect((await previewReq(w.QL.cookie, w.venue.id, big, small)).status).toBe(413);
    const wrong = await request(small)
      .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
      .set("Cookie", w.QL.cookie)
      .set("Content-Type", "text/csv")
      .send("a");
    expect(wrong.status).toBe(415);
    expect(
      (await previewReq(w.QL.cookie, w.venue.id, Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), small))
        .status,
    ).toBe(422);
    expect((await confirmReq(w.QL.cookie, { previewId: "A".repeat(22) }, small)).status).toBe(410);
    const sixth = await previewReq(w.QL.cookie, w.venue.id, file(), small);
    expect(sixth.status).toBe(429);
  });

  it("TC-J02: lỗi 409 (IMPORT_STALE) cũng tiêu lượt; lượt thứ 6 → 429", async () => {
    const small = importApp({ limiter: createImportLimiter(5) });
    // bản xem trước lấy qua app mặc định (không tính vào limiter của `small`)
    const id = await previewId(w.QL.cookie, w.venue.id, file());
    await prisma.court.create({ data: { venueId: w.venue.id, name: "Sân 3", sportId: w.pick.id } });
    const big = Buffer.alloc(2 * MIB, 3);
    expect((await previewReq(w.QL.cookie, w.venue.id, big, small)).status).toBe(413);
    expect((await previewReq(w.QL.cookie, w.venue.id, big, small)).status).toBe(413);
    const wrong = await request(small)
      .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
      .set("Cookie", w.QL.cookie)
      .set("Content-Type", "text/csv")
      .send("a");
    expect(wrong.status).toBe(415);
    expect(
      (await previewReq(w.QL.cookie, w.venue.id, Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), small))
        .status,
    ).toBe(422);
    const stale = await confirmReq(w.QL.cookie, { previewId: id }, small);
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("IMPORT_STALE");
    expect((await previewReq(w.QL.cookie, w.venue.id, file(), small)).status).toBe(429);
  });

  it("TC-J03: limiter thật 20 lượt: lượt 21 là 429", async () => {
    const small = importApp({ limiter: createImportLimiter(20) });
    const bad = (cookie: string) =>
      request(small)
        .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
        .set("Cookie", cookie)
        .set("Content-Type", XLSX_MIME)
        .send(Buffer.from("rác"));
    const admin = await createUserWithCookie(Role.ADMIN);
    for (let i = 0; i < 20; i++) expect((await bad(admin.cookie)).status).toBe(415);
    expect((await bad(admin.cookie)).status).toBe(429);
  });
});

// Tải lên chậm: gửi header + khúc đầu của body, giữ kết nối mở. Khoá đọc đã được lấy từ lúc này.
const slowUpload = (port: number, cookie: string, venueId: number) => {
  let status = 0;
  let text = "";
  let finished!: () => void;
  const done = new Promise<void>((resolve) => (finished = resolve));
  const req = http.request(
    {
      host: "127.0.0.1",
      port,
      path: `/api/admin/imports/venues/${venueId}/preview`,
      method: "POST",
      headers: { "Content-Type": XLSX_MIME, "Transfer-Encoding": "chunked", Cookie: cookie },
    },
    (res) => {
      status = res.statusCode ?? 0;
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => finished());
    },
  );
  req.on("error", () => finished());
  req.write(Buffer.from("PK"));
  return {
    finish: async () => {
      req.end();
      await done;
      return { status, text };
    },
  };
};

const waitUntil = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(20);
  expect(cond()).toBe(true);
};

describe("excel-import TC-J04, J05: khoá đọc", () => {
  it("TC-J04: 2 xem trước cùng tài khoản → lần 2 là 429 IMPORT_IN_PROGRESS; xong thì xem trước tiếp được", async () => {
    const lock = createImportLock();
    const small = importApp({ lock });
    const server = await listen(small);
    try {
      const slow = slowUpload(server.port, w.QL.cookie, w.venue.id);
      await waitUntil(() => lock.size === 1);
      const second = await previewReq(w.QL.cookie, w.venue.id, file(), small);
      expect(second.status).toBe(429);
      expect(second.body.error).toEqual({
        code: "IMPORT_IN_PROGRESS",
        message: "Đang đọc một file khác, vui lòng chờ",
      });
      await slow.finish();
      await waitUntil(() => lock.size === 0);
      expect((await previewReq(w.QL.cookie, w.venue.id, file(), small)).status).toBe(200);
    } finally {
      await server.close();
    }
  });

  it("TC-J05: trần 2 toàn hệ thống: tài khoản thứ 3 nhận 503 SERVER_BUSY, sau đó lại dùng được", async () => {
    const lock = createImportLock();
    const small = importApp({ lock });
    const server = await listen(small);
    const third = await createUserWithCookie(Role.ADMIN);
    try {
      const a = slowUpload(server.port, w.QL.cookie, w.venue.id);
      const b = slowUpload(server.port, w.QL2.cookie, w.venue.id);
      await waitUntil(() => lock.size === 2);
      const busy = await previewReq(third.cookie, w.venue.id, file(), small);
      expect(busy.status).toBe(503);
      expect(busy.body.error.code).toBe("SERVER_BUSY");
      await Promise.all([a.finish(), b.finish()]);
      await waitUntil(() => lock.size === 0);
      expect((await previewReq(third.cookie, w.venue.id, file(), small)).status).toBe(200);
    } finally {
      await server.close();
    }
  });

  it("client đóng kết nối khi đang tải lên → khoá được nhả", async () => {
    const lock = createImportLock();
    const server = await listen(importApp({ lock }));
    try {
      const req = http.request({
        host: "127.0.0.1",
        port: server.port,
        path: `/api/admin/imports/venues/${w.venue.id}/preview`,
        method: "POST",
        headers: { "Content-Type": XLSX_MIME, "Transfer-Encoding": "chunked", Cookie: w.QL.cookie },
      });
      req.on("error", () => undefined);
      req.write("PK");
      await waitUntil(() => lock.size === 1);
      req.destroy();
      await waitUntil(() => lock.size === 0);
    } finally {
      await server.close();
    }
  });
});
