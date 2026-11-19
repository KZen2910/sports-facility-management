import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  MAX_DAYS_AHEAD,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  ACTIVE_RECURRING_LIMIT,
  DAILY_RECURRING_LIMIT,
  DAILY_RECURRING_WINDOW_HOURS,
  RECURRING_DEFAULT_WEEKS,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  SLOT_MINUTES,
  UPCOMING_BOOKING_LIMIT,
  WEEKS_INVALID_MESSAGE,
} from "./constants";
import { toInstantRange } from "./options";
import { bookingFormSchema, recurringFormSchema } from "./schema";

// booking TC-124 (design 4.3, bắt buộc): cùng bộ ca qua bookingFormSchema (web) và
// createBookingSchema + assertBookingWindow (API). Hai bên cùng hợp lệ / cùng lỗi ở mọi ca.
// Nạp code API trực tiếp từ api/src; thiếu api/ đã cài: máy dev bỏ qua, CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const schemaPath = apiFile("modules/bookings/booking.schema.ts");
const rulesPath = apiFile("modules/bookings/booking.rules.ts");
const recurringSchemaPath = apiFile("modules/recurring/recurring.schema.ts");
const apiNodeModules = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const generatedClient = apiFile("generated/prisma/client.ts");
const apiAvailable = apiParityReady([
  schemaPath,
  rulesPath,
  recurringSchemaPath,
  apiNodeModules,
  generatedClient,
]);

type ParseResult = { success: boolean; data?: { startAt: Date; endAt: Date } };
type SchemaModule = {
  MIN_DURATION_MINUTES: number;
  MAX_DURATION_MINUTES: number;
  SLOT_MINUTES: number;
  MAX_DAYS_AHEAD: number;
  UPCOMING_BOOKING_LIMIT: number;
  createBookingSchema: { safeParse: (input: unknown) => ParseResult };
};
type Issue = { path: PropertyKey[]; message: string };
type RecurringSchemaModule = {
  RECURRING_MIN_WEEKS: number;
  RECURRING_MAX_WEEKS: number;
  RECURRING_DEFAULT_WEEKS: number;
  ACTIVE_RECURRING_LIMIT: number;
  DAILY_RECURRING_LIMIT: number;
  DAILY_RECURRING_WINDOW_HOURS: number;
  RECURRING_MESSAGES: { weeksInvalid: string };
  createRecurringSchema: {
    safeParse: (input: unknown) => { success: boolean; error?: { issues: Issue[] } };
  };
};
type RulesModule = { assertBookingWindow: (startAt: Date, endAt: Date, now: Date) => void };

// "Bây giờ" = Thứ Năm 12/11/2026 14:10 VN
const NOW = new Date("2026-11-12T07:10:00.000Z");

let schema: SchemaModule;
let rules: RulesModule;
let recurringSchema: RecurringSchemaModule;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  if (!apiAvailable) return;
  schema = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as SchemaModule;
  rules = (await import(/* @vite-ignore */ pathToFileURL(rulesPath).href)) as RulesModule;
  recurringSchema = (await import(
    /* @vite-ignore */ pathToFileURL(recurringSchemaPath).href
  )) as RecurringSchemaModule;
});
afterAll(() => {
  vi.useRealTimers();
});

type Case = { name: string; date: string; start: string; duration: number };
const base = { date: "2026-11-13", start: "18:00" };

const CASES: Case[] = [
  ...[30, 59, 60, 75, 90, 240, 241, 270].map((duration) => ({
    name: `thời lượng ${duration}`,
    ...base,
    duration,
  })),
  { name: "mốc 18:15", date: "2026-11-13", start: "18:15", duration: 60 },
  { name: "ngày +0", date: "2026-11-12", start: "18:00", duration: 60 },
  { name: "ngày +13", date: "2026-11-25", start: "23:00", duration: 60 },
  { name: "ngày +14", date: "2026-11-26", start: "00:00", duration: 60 },
  { name: "ngày 2026-02-30", date: "2026-02-30", start: "18:00", duration: 60 },
];

/** Web gửi ISO dựng từ +07:00; khung giờ không phải số phút nguyên 30 thì endAt lệch mốc. */
function apiAccepts(c: Case): boolean {
  // Gửi chuỗi "+07:00" thô cho ngày sai (02-30): Zod của API tự kiểm ngày có thật
  const startIso = `${c.date}T${c.start}:00+07:00`;
  const startMs = new Date(startIso).getTime();
  const endIso = Number.isNaN(startMs)
    ? startIso
    : new Date(startMs + c.duration * 60_000).toISOString();
  const parsed = schema.createBookingSchema.safeParse({
    courtId: 5,
    startAt: startIso,
    endAt: endIso,
  });
  if (!parsed.success || !parsed.data) return false;
  try {
    rules.assertBookingWindow(parsed.data.startAt, parsed.data.endAt, NOW);
    return true;
  } catch {
    return false;
  }
}

const webAccepts = (c: Case): boolean =>
  bookingFormSchema(NOW).safeParse({
    courtId: 5,
    date: c.date,
    start: c.start,
    duration: c.duration,
  }).success;

describe.skipIf(!apiAvailable)("parity bookingFormSchema ↔ API", () => {
  it("hằng số web = API", () => {
    expect(MIN_DURATION_MINUTES).toBe(schema.MIN_DURATION_MINUTES);
    expect(MAX_DURATION_MINUTES).toBe(schema.MAX_DURATION_MINUTES);
    expect(SLOT_MINUTES).toBe(schema.SLOT_MINUTES);
    expect(MAX_DAYS_AHEAD).toBe(schema.MAX_DAYS_AHEAD);
    expect(UPCOMING_BOOKING_LIMIT).toBe(schema.UPCOMING_BOOKING_LIMIT);
  });

  it.each(CASES)("$name: cùng kết quả", (c) => {
    expect(webAccepts(c)).toBe(apiAccepts(c));
  });

  it("ISO web gửi đi (toInstantRange) được API nhận", () => {
    const range = toInstantRange("2026-11-13", "18:00", 90);
    expect(schema.createBookingSchema.safeParse({ courtId: "5", ...range }).success).toBe(true);
  });
});

// recurring TC-103 (bắt buộc, design 4.6)
describe.skipIf(!apiAvailable)("parity recurringFormSchema ↔ API", () => {
  const weeksMessage = (issues: Issue[] | undefined) =>
    issues?.find((issue) => issue.path[0] === "weeks")?.message;

  it("hằng số web = API", () => {
    expect(RECURRING_MIN_WEEKS).toBe(recurringSchema.RECURRING_MIN_WEEKS);
    expect(RECURRING_MAX_WEEKS).toBe(recurringSchema.RECURRING_MAX_WEEKS);
    expect(RECURRING_DEFAULT_WEEKS).toBe(recurringSchema.RECURRING_DEFAULT_WEEKS);
    expect(ACTIVE_RECURRING_LIMIT).toBe(recurringSchema.ACTIVE_RECURRING_LIMIT);
    // Câu RECURRING_DAILY_LIMIT_REACHED của web ghép từ 2 số này (C-1, design 2.12)
    expect(DAILY_RECURRING_LIMIT).toBe(recurringSchema.DAILY_RECURRING_LIMIT);
    expect(DAILY_RECURRING_WINDOW_HOURS).toBe(recurringSchema.DAILY_RECURRING_WINDOW_HOURS);
    expect(WEEKS_INVALID_MESSAGE).toBe(recurringSchema.RECURRING_MESSAGES.weeksInvalid);
  });

  it.each([1, 2, 12, 13, 2.5])("weeks %d: cùng kết quả, cùng câu", (weeks) => {
    const web = recurringFormSchema(NOW).safeParse({ courtId: 5, ...base, duration: 90, weeks });
    const api = recurringSchema.createRecurringSchema.safeParse({
      courtId: 5,
      ...toInstantRange(base.date, base.start, 90),
      weeks,
      expectedTotal: "900000",
    });
    expect(web.success).toBe(api.success);
    expect(web.success).toBe(weeks === 2 || weeks === 12);
    expect(weeksMessage(web.error?.issues)).toBe(weeksMessage(api.error?.issues));
  });
});

describe("bookingFormSchema (không cần API)", () => {
  it("kỳ vọng cố định", () => {
    const expected: Record<string, boolean> = {
      "thời lượng 30": false,
      "thời lượng 59": false,
      "thời lượng 60": true,
      "thời lượng 75": false,
      "thời lượng 90": true,
      "thời lượng 240": true,
      "thời lượng 241": false,
      "thời lượng 270": false,
      "mốc 18:15": false,
      "ngày +0": true,
      "ngày +13": true,
      "ngày +14": false,
      "ngày 2026-02-30": false,
    };
    for (const c of CASES) expect([c.name, webAccepts(c)]).toEqual([c.name, expected[c.name]]);
  });
});
