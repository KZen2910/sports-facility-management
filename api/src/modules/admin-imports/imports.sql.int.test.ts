import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  confirmReq,
  fOk,
  importWorld,
  previewReq,
  resetVenue,
  templateReq,
} from "../../../test/importFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { previewStore } from "./imports.store";
import { readXlsx } from "./xlsxReader";

// excel-import TC-G01 (quét log SQL: xem trước / tải mẫu không ghi, không khoá dòng) và TC-F02 (Khách gọi
// preview với body lớn: bộ đọc xlsx KHÔNG được gọi, tức là không đọc body). Đọc câu SQL thật bằng client có
// log "query" (cùng cách exports.queries.int.test.ts).
const { queries, logged } = vi.hoisted(() => ({
  queries: [] as string[],
  logged: [] as string[],
}));

vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const { PrismaClient } = await vi.importActual<typeof import("../../generated/prisma/client")>(
    "../../generated/prisma/client",
  );
  const client = new PrismaClient({
    adapter: original.createAdapter(),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (e: Prisma.QueryEvent) => {
    queries.push(e.query);
    logged.push(e.query);
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

vi.mock("./xlsxReader", async (importOriginal) => {
  const original = await importOriginal<typeof import("./xlsxReader")>();
  return { ...original, readXlsx: vi.fn(original.readXlsx) };
});

let w: ImportWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  await resetVenue(w.venue, w.pick.id);
  vi.mocked(readXlsx).mockClear();
  queries.length = 0;
  logged.length = 0;
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const WRITE_OR_LOCK =
  /\b(INSERT|UPDATE|DELETE|REPLACE|TRUNCATE|ALTER|DROP)\b|\bFOR\s+(UPDATE|SHARE)\b|LOCK\s+IN\s+SHARE\s+MODE/i;

describe("excel-import TC-G01: xem trước và tải mẫu chỉ đọc", () => {
  it("log SQL của tải mẫu + xem trước F-OK không có INSERT / UPDATE / DELETE / FOR UPDATE / FOR SHARE", async () => {
    const tpl = await templateReq(w.QL.cookie, w.venue.id);
    expect(tpl.status).toBe(200);
    const res = await previewReq(w.QL.cookie, w.venue.id, fOk(w.pick.name));
    expect(res.status).toBe(200);
    expect(res.body.data.previewId).toMatch(/^[A-Za-z0-9_-]{22}$/);

    const sql = queries.filter((q) => !/^\s*(BEGIN|COMMIT|ROLLBACK|SET)\b/i.test(q));
    expect(
      sql.some((q) => /\bSELECT\b/i.test(q) && /courts/i.test(q)),
      "có đọc bảng courts",
    ).toBe(true);
    expect(sql.filter((q) => WRITE_OR_LOCK.test(q))).toEqual([]);
  });

  it("đối chứng: xác nhận nhập thì CÓ ghi và CÓ khoá dòng (bộ quét không bị mù)", async () => {
    const res = await previewReq(w.QL.cookie, w.venue.id, fOk(w.pick.name));
    const id = res.body.data.previewId as string;
    queries.length = 0;
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    expect(queries.filter((q) => WRITE_OR_LOCK.test(q)).length).toBeGreaterThan(0);
    expect(queries.some((q) => /\bFOR\s+UPDATE\b/i.test(q))).toBe(true);
  });
});

describe("excel-import TC-F02: Khách gọi preview với body 5 MB", () => {
  it("403 FORBIDDEN, bộ đọc xlsx không được gọi, không câu SQL nào chạm bảng courts / price_rules", async () => {
    const big = Buffer.alloc(5 * 1024 * 1024, 1);
    const res = await previewReq(w.KH.cookie, w.venue.id, big);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect(readXlsx).not.toHaveBeenCalled();
    expect(logged.filter((q) => /\b(courts|price_rules)\b/i.test(q))).toEqual([]);

    const ok = await previewReq(w.QL.cookie, w.venue.id, fOk(w.pick.name));
    expect(ok.status).toBe(200);
    expect(readXlsx).toHaveBeenCalledTimes(1); // đối chứng: Quản lý thì có đọc
  });
});
