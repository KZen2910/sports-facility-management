import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler";
import { XLSX_MIME } from "../src/modules/admin-exports/xlsxWriter";
import { createAdminImportRouter } from "../src/modules/admin-imports/imports.routes";
import { type CellSpec, makeFile } from "./importXlsx";
import { createUserWithCookie, createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp excel-import. Cụm "V7": mở 06:00 – 23:00, Sân 1 (21 khung = 7 ngày × 3),
// Sân 2 (14 khung = 7 ngày × 2), môn Pickleball + Cầu lông đang hoạt động, một môn đã ngừng.
// Cụm có slug "qa-..." và môn "QA ..." nên cleanupVenueData() dọn được.

export const DAY_LABEL = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
export type Slot = [string, string, number];
export const THREE: Slot[] = [
  ["06:00", "17:00", 200_000],
  ["17:00", "21:00", 300_000],
  ["21:00", "23:00", 250_000],
];
export const TWO: Slot[] = [
  ["06:00", "17:00", 150_000],
  ["17:00", "23:00", 250_000],
];
export const TWO_NEW: Slot[] = [
  ["06:00", "17:00", 180_000],
  ["17:00", "23:00", 280_000],
];

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 0];

const insertWeek = (courtId: number, slots: Slot[]) =>
  prisma.priceRule.createMany({
    data: ALL_DAYS.flatMap((dayOfWeek) =>
      slots.map(([startTime, endTime, price]) => ({
        courtId,
        dayOfWeek,
        startTime,
        endTime,
        pricePerHour: new Prisma.Decimal(price),
      })),
    ),
  });

export const importWorld = async () => {
  const pick = await createSport({ name: `QA Pickleball ${uid()}` });
  const badm = await createSport({ name: `QA Cầu lông ${uid()}` });
  const dead = await createSport({ name: `QA Bóng đá ${uid()}`, isActive: false });
  const QL = await createUserWithCookie(Role.ADMIN);
  const QL2 = await createUserWithCookie(Role.ADMIN);
  const KH = await createUserWithCookie(Role.CUSTOMER);
  const NV = await createUserWithCookie(Role.STAFF);
  const venue = await newVenue({ pick, slug: undefined });
  return {
    pick,
    badm,
    dead,
    QL,
    QL2,
    KH,
    NV,
    venue,
    newVenue: (o: object = {}) => newVenue({ pick, ...o }),
  };
};
export type ImportWorld = Awaited<ReturnType<typeof importWorld>>;

type VenueOptions = { pick: { id: number }; slug?: string; openTime?: string; closeTime?: string };
export const newVenue = async ({ pick, openTime, closeTime }: VenueOptions) => {
  const v = await createVenue({
    name: `QA Sao Mai ${uid()}`,
    openTime: openTime ?? "06:00",
    closeTime: closeTime ?? "23:00",
  });
  const c1 = await createCourt(v.id, pick.id, { name: "Sân 1", withPrices: false });
  const c2 = await createCourt(v.id, pick.id, { name: "Sân 2", withPrices: false });
  await insertWeek(c1.id, THREE);
  await insertWeek(c2.id, TWO);
  return { ...v, c1, c2 };
};

// Cụm chưa có sân con (V9)
export const emptyVenue = () => createVenue({ name: `QA Trống ${uid()}` });

// ----- Dựng file -----

export const priceRows = (court: string, slots: Slot[], days: number[] = ALL_DAYS): CellSpec[][] =>
  days.flatMap((d) => slots.map(([a, b, p]) => [court, DAY_LABEL[d] ?? "", a, b, p]));

export const courtRow = (name: string, sport: string): CellSpec[] => [name, sport];

// F-OK: thêm Sân 3 (Pickleball), thay bảng giá Sân 1 (14 khung) và Sân 3 (14 khung); Sân 2 giữ nguyên
export const fOk = (sportName: string): Uint8Array =>
  makeFile({
    courts: [courtRow("Sân 3", sportName)],
    prices: [...priceRows("Sân 1", TWO_NEW), ...priceRows("Sân 3", TWO_NEW)],
  });

// F-MAX: 50 sân mới × 40 khung = 2.000 khung
export const fMax = (sportName: string, prefix = "Sân mới"): Uint8Array => {
  const names = Array.from({ length: 50 }, (_, i) => `${prefix} ${i + 1}`);
  const slots: Slot[] = Array.from({ length: 6 }, (_, i) => [
    `${String(6 + i * 2).padStart(2, "0")}:00`,
    `${String(8 + i * 2).padStart(2, "0")}:00`,
    100_000 + i * 10_000,
  ]);
  const prices: CellSpec[][] = [];
  for (const name of names) {
    // 40 khung / sân: 7 ngày × 6 khung = 42, bỏ 2 → 40
    prices.push(...priceRows(name, slots).slice(0, 40));
  }
  return makeFile({ courts: names.map((n) => courtRow(n, sportName)), prices });
};

// ----- HTTP -----

export const importApp = (options: Parameters<typeof createAdminImportRouter>[0] = {}) => {
  const small = express();
  small.use(express.json());
  small.use(cookieParser());
  small.use("/api/admin/imports", createAdminImportRouter(options));
  small.use(notFoundHandler);
  small.use(errorHandler);
  return small;
};

type Target = express.Express;

export const previewReq = (
  cookie: string | undefined,
  venueId: number | string,
  file: Uint8Array | Buffer,
  target: Target = app,
) => {
  const req = request(target)
    .post(`/api/admin/imports/venues/${venueId}/preview`)
    .set("Content-Type", XLSX_MIME);
  if (cookie) req.set("Cookie", cookie);
  return req.send(Buffer.from(file));
};

export const confirmReq = (cookie: string | undefined, body: unknown, target: Target = app) => {
  const req = request(target).post("/api/admin/imports/confirm");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body as object);
};

export const templateReq = (
  cookie: string | undefined,
  venueId: number | string,
  target: Target = app,
) => {
  const req = request(target).get(`/api/admin/imports/venues/${venueId}/template`);
  if (cookie) req.set("Cookie", cookie);
  return req.buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on("data", (c: Buffer) => chunks.push(c));
    res.on("end", () => {
      const body = Buffer.concat(chunks);
      const type = String(res.headers["content-type"] ?? "");
      cb(null, type.includes("application/json") ? JSON.parse(body.toString("utf8")) : body);
    });
  });
};

// preview rồi trả previewId (kiểm có)
export const previewId = async (
  cookie: string,
  venueId: number,
  file: Uint8Array,
  target: Target = app,
): Promise<string> => {
  const res = await previewReq(cookie, venueId, file, target);
  const id = (res.body as { data?: { previewId?: string | null } }).data?.previewId;
  if (res.status !== 200 || typeof id !== "string") {
    throw new Error(
      `preview không trả previewId: ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`,
    );
  }
  return id;
};

// Trạng thái DB của một cụm để so "không đổi": sân + khung (bỏ id khung)
export const venueSnapshot = async (venueId: number) => {
  const courts = await prisma.court.findMany({ where: { venueId }, orderBy: { name: "asc" } });
  const rules = await prisma.priceRule.findMany({
    where: { courtId: { in: courts.map((c) => c.id) } },
    orderBy: [{ courtId: "asc" }, { dayOfWeek: "asc" }, { startTime: "asc" }],
  });
  return {
    courts: courts.map((c) => ({
      id: c.id,
      name: c.name,
      sportId: c.sportId,
      isActive: c.isActive,
    })),
    rules: rules.map((r) => ({
      courtId: r.courtId,
      dayOfWeek: r.dayOfWeek,
      startTime: r.startTime,
      endTime: r.endTime,
      price: r.pricePerHour.toString(),
    })),
  };
};

// Đưa cụm "V7" về trạng thái ban đầu sau test có ghi: xoá sân thêm, khôi phục môn / trạng thái / khung giá
export const resetVenue = async (
  v: { id: number; c1: { id: number }; c2: { id: number } },
  sportId: number,
) => {
  await prisma.priceRule.deleteMany({ where: { court: { venueId: v.id } } });
  await prisma.court.deleteMany({ where: { venueId: v.id, id: { notIn: [v.c1.id, v.c2.id] } } });
  await prisma.court.updateMany({ where: { venueId: v.id }, data: { isActive: true, sportId } });
  await prisma.venue.update({
    where: { id: v.id },
    data: { openTime: "06:00", closeTime: "23:00", isActive: true },
  });
  await insertWeek(v.c1.id, THREE);
  await insertWeek(v.c2.id, TWO);
};
