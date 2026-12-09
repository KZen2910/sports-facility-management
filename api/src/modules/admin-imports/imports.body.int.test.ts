import http from "node:http";
import { gzipSync } from "node:zlib";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { listen } from "../../../test/exportFixtures";
import {
  type ImportWorld,
  fOk,
  importApp,
  importWorld,
  previewReq,
  resetVenue,
} from "../../../test/importFixtures";
import { cleanupVenueData, createUserWithCookie } from "../../../test/venueFixtures";
import { sleep } from "../../../test/pricingFixtures";
import { XLSX_MIME } from "../admin-exports/xlsxWriter";
import { createImportLock } from "./imports.lock";
import { DRAIN_MS } from "./imports.routes";
import { previewStore } from "./imports.store";

// excel-import TC-J19..J23 (Int): body tải lên chậm (hạn 10 giây tính từ lúc lấy khoá, TB-2),
// drainThenFail (review 4), Content-Encoding bị từ chối (review 9), 401 không bị giữ kết nối (T-3).

let w: ImportWorld;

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

type Reply = { status: number; text: string; closedAt: number; connection: string | undefined };

// Gửi body chunked, mỗi `everyMs` một khúc nhỏ (tối đa `chunks` khúc, rồi kết thúc nếu `end`)
const chunkedPost = (
  port: number,
  path: string,
  headers: Record<string, string>,
  plan: { chunks: number; everyMs: number; end: boolean },
) => {
  const began = Date.now();
  let resolveReply!: (r: Reply) => void;
  const reply = new Promise<Reply>((resolve) => (resolveReply = resolve));
  let status = 0;
  let text = "";
  let connection: string | undefined;
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    resolveReply({ status, text, closedAt: Date.now() - began, connection });
  };
  const req = http.request(
    {
      host: "127.0.0.1",
      port,
      path,
      method: "POST",
      headers: { "Transfer-Encoding": "chunked", ...headers },
    },
    (res) => {
      status = res.statusCode ?? 0;
      connection = res.headers["connection"];
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", settle);
      res.on("close", settle);
    },
  );
  req.on("error", settle);
  req.on("close", settle);
  let sent = 0;
  const timer = setInterval(() => {
    if (req.destroyed || settled) return clearInterval(timer);
    if (sent >= plan.chunks) {
      clearInterval(timer);
      if (plan.end) req.end();
      return;
    }
    sent++;
    req.write(sent === 1 ? "PK" : "x");
  }, plan.everyMs);
  req.write("PK");
  return {
    reply: reply.finally(() => clearInterval(timer)),
    destroy: () => req.destroy(),
  };
};

const waitUntil = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(20);
  expect(cond()).toBe(true);
};

const previewPath = () => `/api/admin/imports/venues/${w.venue.id}/preview`;

describe("excel-import TC-J19: body chậm không giữ khoá quá hạn (TB-2)", () => {
  it("body không xong trước hạn → 422 IMPORT_UNREADABLE, kết nối đóng, khoá nhả; xem trước tiếp được", async () => {
    const lock = createImportLock();
    const app = importApp({ lock, timeoutMs: 400 });
    const server = await listen(app);
    try {
      // 1 khúc nhỏ mỗi 100 ms trong 3 giây: nếu hạn không chạy thì khoá bị giữ cả 3 giây
      const slow = chunkedPost(
        server.port,
        previewPath(),
        { "Content-Type": XLSX_MIME, Cookie: w.QL.cookie },
        { chunks: 30, everyMs: 100, end: false },
      );
      await waitUntil(() => lock.size === 1);
      const reply = await slow.reply;
      expect(reply.status).toBe(422);
      expect(JSON.parse(reply.text).error.code).toBe("IMPORT_UNREADABLE");
      expect(reply.connection).toBe("close");
      expect(reply.closedAt).toBeLessThan(1500);
      await waitUntil(() => lock.size === 0);
      expect((await previewReq(w.QL.cookie, w.venue.id, fOk(w.pick.name), app)).status).toBe(200);
      expect(previewStore.size).toBe(1);
    } finally {
      await server.close();
    }
  });

  it("body xong trong hạn thì không bị ảnh hưởng (hạn mặc định 10 giây)", async () => {
    const lock = createImportLock();
    const app = importApp({ lock });
    const res = await previewReq(w.QL.cookie, w.venue.id, fOk(w.pick.name), app);
    expect(res.status).toBe(200);
    await waitUntil(() => lock.size === 0);
  });
});

describe("excel-import TC-J20, J21: drainThenFail", () => {
  it("TC-J20: khách (403) gửi body chunked chậm → vẫn nhận đủ JSON 403 trong ~2 giây, không ECONNRESET", async () => {
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const server = await listen(importApp());
    try {
      const slow = chunkedPost(
        server.port,
        previewPath(),
        { "Content-Type": XLSX_MIME, Cookie: customer.cookie, Connection: "close" },
        { chunks: 60, everyMs: 100, end: true },
      );
      const reply = await slow.reply;
      expect(reply.status).toBe(403);
      expect(JSON.parse(reply.text).error.code).toBe("FORBIDDEN");
      expect(reply.closedAt).toBeGreaterThanOrEqual(DRAIN_MS - 300);
      expect(reply.closedAt).toBeLessThan(DRAIN_MS + 1500);
    } finally {
      await server.close();
    }
  }, 15_000);

  it("TC-J21: body ngắn xong sớm → trả lỗi ngay khi rút xong (không chờ đủ DRAIN_MS), vẫn nhận đủ JSON", async () => {
    const customer = await createUserWithCookie(Role.CUSTOMER);
    const server = await listen(importApp());
    try {
      const slow = chunkedPost(
        server.port,
        previewPath(),
        { "Content-Type": XLSX_MIME, Cookie: customer.cookie, Connection: "close" },
        { chunks: 2, everyMs: 50, end: true },
      );
      const reply = await slow.reply;
      expect(reply.status).toBe(403);
      expect(JSON.parse(reply.text).error.code).toBe("FORBIDDEN");
      expect(reply.closedAt).toBeLessThan(1000);
    } finally {
      await server.close();
    }
  });

  it("TC-J22 (T-3): chưa đăng nhập (401) trả ngay, không rút body 2 giây", async () => {
    const server = await listen(importApp());
    try {
      const slow = chunkedPost(
        server.port,
        previewPath(),
        { "Content-Type": XLSX_MIME, Connection: "close" },
        { chunks: 60, everyMs: 100, end: false },
      );
      const reply = await slow.reply;
      expect(reply.status).toBe(401);
      expect(reply.closedAt).toBeLessThan(DRAIN_MS - 500);
      slow.destroy();
    } finally {
      await server.close();
    }
  });
});

describe("excel-import TC-J23: Content-Encoding (review 9)", () => {
  it("body gzip → 415 IMPORT_NOT_XLSX, không giải nén; không tạo bản xem trước", async () => {
    const app = importApp();
    const res = await request(app)
      .post(previewPath())
      .set("Cookie", w.QL.cookie)
      .set("Content-Type", XLSX_MIME)
      .set("Content-Encoding", "gzip")
      .send(gzipSync(Buffer.from(fOk(w.pick.name))));
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe("IMPORT_NOT_XLSX");
    expect(previewStore.size).toBe(0);
  });
});
