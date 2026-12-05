import http from "node:http";
import type { AddressInfo } from "node:net";
import cookieParser from "cookie-parser";
import express from "express";
import type { Test } from "supertest";
import request from "supertest";
import { app } from "../src/app";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler";
import { createAdminExportRouter } from "../src/modules/admin-exports/exports.routes";
import { type Prisma } from "../src/generated/prisma/client";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { addDaysToDateString, vietnamDayStartUtc } from "../src/utils/time";
import { createCustomer } from "./bookingFixtures";
import { bookingData, dashboardWorld, DAY, MINUTE } from "./dashboardFixtures";
import { binaryParser } from "./xlsx";
import { createSport, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp excel-export. "Bây giờ" = Thứ Bảy 05/12/2026 10:00 giờ VN (design mục 6).
export const NOW_EXPORT = new Date("2026-12-05T03:00:00.000Z");

export const exportWorld = async () => {
  const w = await dashboardWorld();
  const sport2 = await createSport({ name: `QA Cầu lông ${uid()}` });
  const sport3 = await createSport({ name: `QA Bóng đá ${uid()}` }); // đang hoạt động, chưa có sân con
  const A4 = await w.court(w.A.id, "Sân 4");
  await prisma.court.update({ where: { id: A4.id }, data: { sportId: sport2.id } });
  const QL2 = await createCustomer({ role: Role.ADMIN, name: "Quản lý Hai" });
  const QL3 = await createCustomer({ role: Role.ADMIN, name: "Quản lý Ba" });
  return { ...w, sport2, sport3, A4, QL2, QL3 };
};
export type ExportWorld = Awaited<ReturnType<typeof exportWorld>>;

// App nhỏ chỉ có router xuất với limiter / khoá / giới hạn do test chọn (maxRows, batchSize, timeoutMs, hooks)
export const exportApp = (options: Parameters<typeof createAdminExportRouter>[0] = {}) => {
  const small = express();
  small.use(express.json());
  small.use(cookieParser());
  small.use("/api/admin/exports", createAdminExportRouter(options));
  small.use(notFoundHandler);
  small.use(errorHandler);
  return small;
};

// GET /api/admin/exports/bookings, trả Buffer ở res.body khi 200
export const getExport = (
  cookie: string | undefined,
  query: Record<string, unknown> | string = {},
  target: express.Express = app,
): Test => {
  const req = request(target).get("/api/admin/exports/bookings").query(query);
  if (cookie) req.set("Cookie", cookie);
  return req.buffer(true).parse((res, cb) => {
    // JSON (lỗi) → parse như thường; còn lại là nhị phân
    const type = String(res.headers["content-type"] ?? "");
    if (type.includes("application/json")) {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => cb(null, JSON.parse(text)));
      return;
    }
    binaryParser(res as unknown as NodeJS.ReadableStream, cb);
  });
};

export const D1 = "2026-12-01";
export const D31 = "2026-12-31";

// Một đơn ở ngày VN `date` lúc `hhmm`
export type Spec = {
  userId: number;
  courtId: number;
  date: string;
  time?: string;
  minutes?: number;
  status?: BookingStatus;
  price?: number;
};

export const startOf = (date: string, hhmm = "18:00"): Date => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return new Date(vietnamDayStartUtc(date).getTime() + (h * 60 + m) * MINUTE);
};

export const bookingRow = (s: Spec): Prisma.BookingCreateManyInput =>
  bookingData({
    userId: s.userId,
    courtId: s.courtId,
    startAt: startOf(s.date, s.time),
    minutes: s.minutes ?? 60,
    status: s.status ?? BookingStatus.CONFIRMED,
    price: s.price ?? 100_000,
    createdAt: new Date(startOf(s.date, s.time).getTime() - 3 * DAY),
  });

export const insertBookings = async (rows: Prisma.BookingCreateManyInput[]) => {
  for (let i = 0; i < rows.length; i += 5_000) {
    await prisma.booking.createMany({ data: rows.slice(i, i + 5_000) });
  }
};

// Đơn rải trên nhiều sân / ngày, đủ 4 trạng thái, không trùng giờ cùng sân
export const spreadBookings = (
  userId: number,
  courts: readonly number[],
  from: string,
  days: number,
  perDay: number,
): Prisma.BookingCreateManyInput[] => {
  const statuses = [
    BookingStatus.CONFIRMED,
    BookingStatus.CHECKED_IN,
    BookingStatus.PENDING,
    BookingStatus.CANCELLED,
  ];
  const rows: Prisma.BookingCreateManyInput[] = [];
  for (let d = 0; d < days; d++) {
    const date = addDaysToDateString(from, d);
    for (let k = 0; k < perDay; k++) {
      const courtId = courts[(d + k) % courts.length];
      if (courtId === undefined) continue;
      rows.push(
        bookingRow({
          userId,
          courtId,
          date,
          time: `${String(6 + k).padStart(2, "0")}:00`,
          minutes: k % 2 === 0 ? 60 : 90,
          status: statuses[(d + k) % statuses.length],
          price: 100_000 + ((d * 7 + k * 3) % 10) * 10_000,
        }),
      );
    }
  }
  return rows;
};

// ----- Client HTTP thô cho test luồng (supertest gom hết thân nên không thấy "bị ngắt giữa chừng") -----

export type RawResult = {
  status: number;
  headers: http.IncomingHttpHeaders;
  bytes: Buffer;
  // true khi kết nối bị ngắt trước khi thân kết thúc (res 'aborted' / lỗi ECONNRESET)
  broken: boolean;
  error?: string;
};

export const listen = (target: express.Express) =>
  new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
    const server = target.listen(0, () => {
      resolve({
        port: (server.address() as AddressInfo).port,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });

type RawOptions = {
  agent?: http.Agent;
  // gọi khi nhận mỗi chunk; trả về true để NGẮT kết nối (client huỷ)
  onChunk?: (total: number, res: http.IncomingMessage) => boolean | void;
  // không đọc thân (giữ stream đang mở) cho tới khi gọi .resume()
  paused?: boolean;
};

export type RawRequest = {
  done: Promise<RawResult>;
  req: http.ClientRequest;
  response: Promise<http.IncomingMessage>;
};

export const rawGet = (
  port: number,
  path: string,
  cookie: string,
  options: RawOptions = {},
): RawRequest => {
  let resolveResponse: (r: http.IncomingMessage) => void = () => {};
  const response = new Promise<http.IncomingMessage>((r) => (resolveResponse = r));
  let req!: http.ClientRequest;
  const done = new Promise<RawResult>((resolve) => {
    const chunks: Buffer[] = [];
    let status = 0;
    let headers: http.IncomingHttpHeaders = {};
    let finished = false;
    const finish = (broken: boolean, error?: string) => {
      if (finished) return;
      finished = true;
      resolve({
        status,
        headers,
        bytes: Buffer.concat(chunks),
        broken,
        ...(error ? { error } : {}),
      });
    };
    req = http.get(
      {
        host: "127.0.0.1",
        port,
        path,
        headers: { Cookie: cookie },
        ...(options.agent ? { agent: options.agent } : {}),
      },
      (res) => {
        status = res.statusCode ?? 0;
        headers = res.headers;
        resolveResponse(res);
        let total = 0;
        if (options.paused) res.pause();
        res.on("data", (c: Buffer) => {
          chunks.push(c);
          total += c.length;
          if (options.onChunk?.(total, res)) req.destroy();
        });
        res.on("end", () => finish(!res.complete));
        res.on("aborted", () => finish(true, "aborted"));
        res.on("error", (e) => finish(true, (e as NodeJS.ErrnoException).code ?? e.message));
        res.on("close", () => finish(!res.complete));
      },
    );
    req.on("error", (e) => finish(true, (e as NodeJS.ErrnoException).code ?? e.message));
  });
  return { done, req, response };
};

export const queryString = (q: Record<string, string | number>) =>
  "?" + new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString();

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Cổng chặn: hook `await gate.wait()` cho tới khi test gọi gate.open()
export const makeGate = () => {
  let open!: () => void;
  const promise = new Promise<void>((r) => (open = r));
  return { wait: () => promise, open };
};

export const waitFor = async (cond: () => boolean, ms = 3000): Promise<void> => {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error("waitFor: quá thời gian");
    await sleep(10);
  }
};
