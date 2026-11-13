import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  MAX_DAYS_AHEAD,
  MAX_PRICE,
  PAGE_SIZE,
  PRICE_OPTIONS,
  PRICE_STEP,
  TIME_PATTERN,
  parseVenueSearch,
} from "./search-params";

// TC-072 (design 2.1): cùng bộ ca qua schema API (chặt, 400) và parseVenueSearch của web (mềm, bỏ
// tham số sai). Ca API báo lỗi ở ô nào thì web bỏ đúng ô đó; ca API hợp lệ thì web giữ.
// Nạp schema API trực tiếp từ api/src. Thiếu api/ đã cài: máy dev bỏ qua, CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const apiSchemaPath = apiFile("modules/browse/browse.schema.ts");
const apiZodPath = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([apiSchemaPath, apiZodPath]);

type Issue = { path: PropertyKey[]; message: string };
type ApiModule = {
  PAGE_SIZE: number;
  MAX_DAYS_AHEAD: number;
  MAX_PRICE: number;
  PRICE_STEP: number;
  TIME_PATTERN: RegExp;
  listVenuesQuery: {
    safeParse: (input: unknown) => { success: boolean; error?: { issues: Issue[] } };
  };
};

// "Bây giờ" = Thứ 4, 11/11/2026 14:10 VN
const NOW = new Date("2026-11-11T07:10:00.000Z");

let api: ApiModule;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  if (apiAvailable)
    api = (await import(/* @vite-ignore */ pathToFileURL(apiSchemaPath).href)) as ApiModule;
});
afterAll(() => {
  vi.useRealTimers();
});

const base = { sport: "2", date: "2026-11-12", time: "18:00", maxPrice: "150000", q: "Sao Mai" };

const CASES: Array<[string, Record<string, string>]> = [
  ["hợp lệ", base],
  ["ngày +0", { ...base, date: "2026-11-11" }],
  ["ngày +13", { ...base, date: "2026-11-24" }],
  ["ngày +14", { date: "2026-11-25" }],
  ["ngày hôm qua", { date: "2026-11-10" }],
  ["ngày 2026-02-30", { date: "2026-02-30" }],
  ["giờ 18:15", { ...base, time: "18:15" }],
  ["giờ 23:30", { ...base, time: "23:30" }],
  ["giá 150500", { ...base, maxPrice: "150500" }],
  ["q 1 ký tự", { ...base, q: "a" }],
  ["q 100 ký tự", { ...base, q: "a".repeat(100) }],
  ["q 101 ký tự", { ...base, q: "a".repeat(101) }],
  ["page 0", { page: "0" }],
  ["page 10001", { page: "10001" }],
  ["page abc", { page: "abc" }],
  ["sport abc", { sport: "abc" }],
];

describe.skipIf(!apiAvailable)("TC-072 parity browse web ↔ API", () => {
  it("hằng số dùng chung giống nhau", () => {
    expect(PAGE_SIZE).toBe(api.PAGE_SIZE);
    expect(MAX_DAYS_AHEAD).toBe(api.MAX_DAYS_AHEAD);
    expect(MAX_PRICE).toBe(api.MAX_PRICE);
    expect(PRICE_STEP).toBe(api.PRICE_STEP);
    expect(TIME_PATTERN.source).toBe(api.TIME_PATTERN.source);
    for (const price of PRICE_OPTIONS) {
      expect(api.listVenuesQuery.safeParse({ maxPrice: String(price) }).success).toBe(true);
    }
  });

  it.each(CASES)("%s", (_name, params) => {
    const apiResult = api.listVenuesQuery.safeParse(params);
    const invalidFields = new Set((apiResult.error?.issues ?? []).map((i) => String(i.path[0])));
    const web = parseVenueSearch(params, { sportIds: [2], now: NOW });

    const webValue: Record<string, unknown> = {
      sport: web.sport,
      q: web.q,
      maxPrice: web.maxPrice,
      date: web.date,
      time: web.time,
      page: web.page === 1 && params.page !== "1" ? undefined : web.page,
    };
    for (const field of Object.keys(params)) {
      const apiInvalid = invalidFields.has(field);
      expect(webValue[field] === undefined, `${field}: API lỗi = ${apiInvalid}`).toBe(apiInvalid);
    }
  });
});
