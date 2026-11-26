import { type MockInstance, vi } from "vitest";
import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import {
  drain,
  getMemoryTransport,
  resetNotificationsForTest,
} from "../src/modules/notifications/dispatcher";
import type { OutgoingMail } from "../src/modules/notifications/mailer";
import { createCustomer, rule, setRules } from "./bookingFixtures";
import { createCourt, createSport, createVenue, uid } from "./venueFixtures";
import { logger } from "../src/lib/logger";

// Dữ liệu dùng chung cho test tích hợp email (test-cases email, mục "Dữ liệu dùng chung").
// "Bây giờ" N0 = 10:15:00.000 Thứ Tư 25/11/2026 giờ VN. Test giả Date bằng
// vi.useFakeTimers({ toFake: ["Date"] }); hàng đợi email chạy bằng setImmediate (thật) và
// drain() cho mọi lần chờ thử lại hết giờ ngay (không chờ thật).

export const N0 = new Date("2026-11-25T03:15:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const NBSP = " ";
export const WEB = "http://localhost:3000";
export const MY_BOOKINGS = `${WEB}/account/bookings`;
export const VENUES = `${WEB}/venues`;

export const vn = (date: string, time: string): Date => new Date(`${date}T${time}:00+07:00`);
export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

// Body đặt sân [date time, +minutes) giờ VN
export const slotBody = (courtId: number, date: string, time: string, minutes = 90) => {
  const start = vn(date, time);
  return {
    courtId,
    startAt: start.toISOString(),
    endAt: plus(start, minutes * MINUTE).toISOString(),
  };
};

// Cụm A "CLB Pickleball Sao Mai" (A1 "Sân 1", 06–23 @180.000 → 90 phút = 270.000 ₫) và cụm B
// "Nhà thi đấu Bình Minh" (B1, 06–23 @100.000). Người dùng: KA, KB (khách), QL (Quản lý), NV.
export const emailWorld = async () => {
  const run = `QA${uid()}`;
  const sport = await createSport({ name: `QA Pickleball ${uid()}` });
  const A = await createVenue({ name: "CLB Pickleball Sao Mai", address: "12 Lê Lợi, Quận 1" });
  const B = await createVenue({ name: "Nhà thi đấu Bình Minh", address: "5 Trần Phú, Quận 5" });
  const A1 = await createCourt(A.id, sport.id, { name: "Sân 1", withPrices: false });
  const A2 = await createCourt(A.id, sport.id, { name: "Sân 2", withPrices: false });
  const B1 = await createCourt(B.id, sport.id, { name: "Sân B1", withPrices: false });
  await setRules(A1.id, [rule("06:00", "23:00", 180_000)]);
  await setRules(A2.id, [rule("06:00", "23:00", 180_000)]);
  await setRules(B1.id, [rule("06:00", "23:00", 100_000)]);
  const KA = await createCustomer({ name: "Nguyễn Văn An", phone: "0901234567" });
  const KB = await createCustomer({ name: "Trần Thị Bình", phone: "0907654321" });
  const QL = await createCustomer({ role: Role.ADMIN, name: "Lê Quản Lý", phone: "0911222333" });
  const NV = await createCustomer({
    role: Role.STAFF,
    name: "Phạm Nhân Viên",
    phone: "0988777666",
  });
  return { run, sport, A, B, A1, A2, B1, KA, KB, QL, NV };
};
export type EmailWorld = Awaited<ReturnType<typeof emailWorld>>;

export const outbox = (): OutgoingMail[] => getMemoryTransport().outbox;

// Chờ mọi việc email chạy nền xong (kể cả thử lại) rồi trả hộp thư
export const settled = async (): Promise<OutgoingMail[]> => {
  await drain();
  return outbox();
};

// Bắt log của logger pino (bước 14) để kiểm dòng [email]. Spy trên logger gốc: chỉ log của app,
// không gồm log request của pino-http (logger con).
export type LogSpies = { info: MockInstance; warn: MockInstance; error: MockInstance };
export const spyLogs = (): LogSpies => ({
  info: vi.spyOn(logger, "info"),
  warn: vi.spyOn(logger, "warn"),
  error: vi.spyOn(logger, "error"),
});
const logArgText = (a: unknown): string => {
  if (typeof a === "string") return a;
  if (a instanceof Error) return `${a.message} ${a.stack ?? ""}`;
  try {
    return JSON.stringify(a) ?? String(a);
  } catch {
    // Object vòng (req / res do pino-http truyền qua logger con – kế thừa spy của logger gốc).
    // Nội dung các object này đã có test redact riêng (src/lib/logger.test.ts).
    return String(a);
  }
};
// Xoá các lần gọi đã ghi (spyOn lần hai trả lại CÙNG spy, không tự xoá)
export const clearLogs = (spies: LogSpies): void => {
  spies.info.mockClear();
  spies.warn.mockClear();
  spies.error.mockClear();
};
export const allLogLines = (spies: LogSpies): string[] =>
  [spies.info, spies.warn, spies.error].flatMap((s) =>
    s.mock.calls.map((c) => (c as unknown[]).map(logArgText).join(" ")),
  );
export const emailLogLines = (spies: LogSpies): string[] =>
  allLogLines(spies).filter((l) => l.startsWith("[email]"));

// Mỗi test: hộp thư rỗng, hàng đợi rỗng, bộ đếm hạn mức mới
export const resetMail = async () => {
  await drain();
  resetNotificationsForTest();
};

// Thư gửi cho một địa chỉ
export const mailsTo = (email: string) => outbox().filter((m) => m.to === email);

export const hrefsOf = (html: string) =>
  [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? "");

export const bookingRow = (id: number) => prisma.booking.findUniqueOrThrow({ where: { id } });
