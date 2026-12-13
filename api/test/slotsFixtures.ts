import { deleteBookings } from "./bookingCleanup";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { publicHub } from "../src/lib/realtime/public-hub";
import { type StreamHandle, openStreamAt } from "./sse";
import { createCustomer } from "./bookingFixtures";
import { createUser } from "./db";
import { cookieFor, createCourt, createSport, createVenue } from "./venueFixtures";

// Dữ liệu và công cụ cho test int của realtime-slots (test-cases.md "Dữ liệu dùng chung").
// "Bây giờ" giả: thứ Năm 10/12/2026 09:00 giờ VN; D = 12/12/2026 (thứ Bảy). Chỉ giả Date.

export const SLOTS_NOW = new Date("2026-12-10T02:00:00.000Z");
export const D = "2026-12-12";
export const vnAt = (date: string, hhmm: string): Date => new Date(`${date}T${hhmm}:00.000+07:00`);
export const slotBody = (courtId: number, date: string, start: string, end: string) => ({
  courtId,
  startAt: vnAt(date, start).toISOString(),
  endAt: vnAt(date, end).toISOString(),
});

export const slotsWorld = async () => {
  const pickleball = await createSport();
  const other = await createSport();
  const venueA = await createVenue();
  const venueB = await createVenue();
  const venueN = await createVenue({ isActive: false });
  const a1 = await createCourt(venueA.id, pickleball.id, { name: "Sân 1" });
  const a2 = await createCourt(venueA.id, pickleball.id, { name: "Sân 2" });
  const b1 = await createCourt(venueB.id, pickleball.id, { name: "Sân 1" });
  const onlyOther = await createVenue();
  const o1 = await createCourt(onlyOther.id, other.id, { name: "Sân 1" });
  await createCourt(venueN.id, pickleball.id, { name: "Sân 1" });
  const admin = await createUser({ role: Role.ADMIN });
  return {
    pickleball,
    other,
    venueA,
    venueB,
    venueN,
    onlyOther,
    a1,
    a2,
    b1,
    o1,
    admin,
    adminCookie: await cookieFor(admin),
  };
};
export type SlotsWorld = Awaited<ReturnType<typeof slotsWorld>>;

// Xoá đơn và chuỗi của các sân trong world giữa các test
export const wipeWorldBookings = async (w: SlotsWorld) => {
  const courts = { courtId: { in: [w.a1.id, w.a2.id, w.b1.id, w.o1.id] } };
  await deleteBookings({ where: courts });
  await prisma.recurringBooking.deleteMany({ where: courts });
};

export const newCustomer = (name = "Khách A") => createCustomer({ name });

export const streamPath = (slug: string) => `/api/venues/${slug}/availability/stream`;

// Mở và chờ `ready`
export const listen = async (
  url: string,
  slug: string,
  opened: StreamHandle[],
  headers: Record<string, string> = {},
): Promise<StreamHandle> => {
  const s = await openStreamAt(url, streamPath(slug), undefined, headers);
  opened.push(s);
  if (s.status === 200) await s.waitFor((e) => e.event === "ready");
  return s;
};

const SLOTS_RE = /event: slots\ndata: (.*)\n\n/g;
// Các khung `slots` đã nhận, nguyên chuỗi data
export const slotsData = (s: StreamHandle): string[] =>
  [...s.raw().matchAll(SLOTS_RE)].map((m) => m[1] ?? "");

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Chờ khung đầu, đợi thêm `settle` ms rồi trả TOÀN BỘ khung: "đúng một lần" = mảng dài 1
export const frames = async (s: StreamHandle, settle = 300): Promise<string[]> => {
  await vexpect(() => slotsData(s).length > 0);
  await sleep(settle);
  return slotsData(s);
};

export const noFrames = async (s: StreamHandle, settle = 400): Promise<void> => {
  await sleep(settle);
  if (slotsData(s).length > 0) throw new Error(`nhận khung không mong đợi: ${slotsData(s)}`);
};

export const vexpect = async (pred: () => boolean, ms = 3000): Promise<void> => {
  // performance.now: Date bị giả (đóng băng) trong test
  const start = performance.now();
  while (!pred()) {
    if (performance.now() - start > ms) throw new Error("hết giờ chờ điều kiện");
    await sleep(10);
  }
};

export const hubIdle = (): Promise<void> => vexpect(() => publicHub.size() === 0);

// Dựng máy chủ thật từ một app Express riêng (test limiter nhỏ): trả server và url
export const startExpress = async (
  expressApp: Express,
): Promise<{ server: Server; url: string }> => {
  const server = expressApp.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}` };
};
