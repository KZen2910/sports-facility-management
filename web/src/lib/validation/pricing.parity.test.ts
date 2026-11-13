import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { describe, expect, it } from "vitest";
import {
  MAX_PRICE,
  MAX_RULES_PER_DAY,
  MAX_TARGET_COURTS,
  MIN_PRICE,
  PRICE_STEP,
  PRICING_MESSAGES,
  copyCourtsSchema,
  copyDaysSchema,
  makeDayRulesFormSchema,
  ruleSchema,
  saveDaySchema,
  withinHoursMessage,
} from "./pricing";

// TC-112, TC-113 (design 2.1): chạy CÙNG bộ dữ liệu TC-010..TC-022 qua schema của web và của API;
// so sánh hợp lệ / không hợp lệ, dữ liệu sau parse và câu thông báo từng ô. Nạp schema API trực tiếp
// từ api/src (không sao chép). Schema API kéo theo Prisma client đã generate (pricing.calc.ts), nên
// khi thiếu api/node_modules hoặc client chưa generate thì máy dev bỏ qua, CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const apiSchemaPath = apiFile("modules/pricing/pricing.schema.ts");
const apiPaths = [
  apiSchemaPath,
  apiFile("modules/pricing/pricing.calc.ts"),
  apiFile("generated/prisma/client.ts"),
];
const apiZodPath = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([...apiPaths, apiZodPath]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schema = { safeParse: SafeParse };
type ApiSchemas = {
  PRICING_MESSAGES: Record<string, string | ((range: string) => string)>;
  MIN_PRICE: number;
  MAX_PRICE: number;
  PRICE_STEP: number;
  MAX_RULES_PER_DAY: number;
  MAX_TARGET_COURTS: number;
  ruleSchema: Schema;
  saveDaySchema: Schema;
  copyDaysSchema: Schema;
  copyCourtsSchema: Schema;
};

let cached: Promise<ApiSchemas> | undefined;
const loadApiSchemas = (): Promise<ApiSchemas> => {
  cached ??= import(/* @vite-ignore */ pathToFileURL(apiSchemaPath).href) as Promise<ApiSchemas>;
  return cached;
};

/** Kết quả rút gọn để so sánh hai bên: hợp lệ + dữ liệu, hoặc danh sách [ô, câu]. */
function outcome(schema: Schema, input: unknown) {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const issues = (result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
  return { ok: false, issues };
}

type Case = [string, unknown];

// Không dùng tham số mặc định: r(s, e, undefined) phải giữ giá undefined (ô giá trống).
const r = (startTime: unknown, endTime: unknown, ...price: unknown[]) => ({
  startTime,
  endTime,
  pricePerHour: price.length > 0 ? price[0] : 200000,
});
const withoutKey = (key: "startTime" | "endTime" | "pricePerHour") => {
  const rule: Record<string, unknown> = r("06:00", "17:00");
  delete rule[key];
  return rule;
};
/** 48 khung 30 phút liên tiếp 00:00 → 24:00 (TC-020). */
const fullDay = Array.from({ length: 48 }, (_, i) => {
  const t = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return r(t(i * 30), t(i * 30 + 30));
});

const RULE_CASES: Case[] = [
  // TC-010
  ...["00:00", "06:30", "23:30"].map((s): Case => [`TC-010 bắt đầu ${s}`, r(s, "24:00")]),
  // TC-011
  ...["17:15", "17:45", "6:00", "24:00", "23:59", "ab:cd", "06:00:00", "", 600, null].map(
    (s): Case => [`TC-011 bắt đầu ${String(s)}`, r(s, "24:00")],
  ),
  ["TC-011 thiếu bắt đầu", withoutKey("startTime")],
  // TC-012, TC-013
  ...["00:30", "23:30", "24:00"].map((e): Case => [`TC-012 kết thúc ${e}`, r("00:00", e)]),
  ...["24:30", "24:01", "25:00", "00:00", "17:15"].map((e): Case => [
    `TC-013 kết thúc ${e}`,
    r("00:00", e),
  ]),
  ["thiếu kết thúc", withoutKey("endTime")],
  // TC-014
  ["TC-014 10:00–10:00", r("10:00", "10:00")],
  ["TC-014 10:00–09:30", r("10:00", "09:30")],
  ["TC-014 23:30–00:30", r("23:30", "00:30")],
  ["TC-014 23:00–01:00", r("23:00", "01:00")],
  ["TC-014 10:00–10:30", r("10:00", "10:30")],
  ["TC-014 23:30–24:00", r("23:30", "24:00")],
  ["TC-014 00:00–24:00", r("00:00", "24:00")],
  // TC-015, TC-016
  ...[10000, 10000000, 300000, 125000].map((p): Case => [
    `TC-015 giá ${p}`,
    r("06:00", "17:00", p),
  ]),
  ...[9000, 9999, 10001000, 10000500, 10500, 0, -300000, 300000.5, 1e20, Number.NaN].map(
    (p): Case => [`TC-016 giá ${p}`, r("06:00", "17:00", p)],
  ),
  // TC-017
  ["TC-017 thiếu giá", withoutKey("pricePerHour")],
  ...[null, "", "300000", "300.000", true, [300000]].map((p): Case => [
    `TC-017 giá ${JSON.stringify(p)}`,
    r("06:00", "17:00", p),
  ]),
  // Nhiều ô lỗi cùng lúc: mỗi ô một câu
  ["giờ sai + giá 0", r("17:15", "24:30", 0)],
  ["kết thúc trước + giá trống", r("10:00", "09:00", undefined)],
  ["trường lạ bị bỏ", { ...r("06:00", "17:00"), id: 9, courtId: 2, label: "VIP" }],
  ["khung không phải object", "06:00-17:00"],
];

const DAY_CASES: Case[] = [
  ["TC-020 rỗng", { rules: [] }],
  ["TC-020 48 khung", { rules: fullDay }],
  ["TC-020 49 khung", { rules: [...fullDay, r("06:00", "07:00")] }],
  ["TC-020 thiếu rules", {}],
  ["TC-020 rules object", { rules: {} }],
  ["TC-020 rules null", { rules: null }],
  // TC-018
  ["TC-018a chồng", { rules: [r("06:00", "17:00"), r("16:00", "20:00")] }],
  ["TC-018b lộn thứ tự", { rules: [r("16:00", "20:00"), r("06:00", "17:00")] }],
  ["TC-018c lồng", { rules: [r("06:00", "17:00"), r("08:00", "10:00")] }],
  ["TC-018d y hệt", { rules: [r("06:00", "17:00"), r("06:00", "17:00")] }],
  ["TC-018e biên 30 phút", { rules: [r("06:00", "17:00"), r("16:30", "20:00")] }],
  [
    "Q-QA-04 nhiều cặp chồng → cặp đầu",
    { rules: [r("06:00", "10:00"), r("09:00", "12:00"), r("11:00", "14:00")] },
  ],
  // TC-019
  ["TC-019 kề nhau", { rules: [r("06:00", "17:00"), r("17:00", "23:00")] }],
  ["TC-019 00:00–00:30, 00:30–24:00", { rules: [r("00:00", "00:30"), r("00:30", "24:00")] }],
  ["TC-019 kề nhau lộn thứ tự", { rules: [r("17:00", "23:00"), r("06:00", "17:00")] }],
  // TC-023 (phần schema): lỗi ô + chồng nhau trong cùng danh sách
  [
    "TC-023 khung sai + chồng",
    { rules: [r("17:15", "24:30", 0), r("06:00", "17:00"), r("16:00", "20:00")] },
  ],
  [
    "chồng + giá trống ở khung khác",
    { rules: [r("06:00", "17:00", undefined), r("16:00", "20:00")] },
  ],
];

const COPY_DAYS_CASES: Case[] = [
  ["hợp lệ", { fromDay: 1, toDays: [2, 3, 4, 5] }],
  ["TC-021 fromDay 7", { fromDay: 7, toDays: [2] }],
  ["TC-021 fromDay -1", { fromDay: -1, toDays: [2] }],
  ["TC-021 fromDay chuỗi", { fromDay: "1", toDays: [2] }],
  ["TC-021 thiếu fromDay", { toDays: [2] }],
  ["TC-021 toDays rỗng", { fromDay: 1, toDays: [] }],
  ["TC-021 toDays chứa nguồn", { fromDay: 1, toDays: [1] }],
  ["TC-021 toDays trùng", { fromDay: 1, toDays: [2, 2] }],
  ["TC-021 toDays 7", { fromDay: 1, toDays: [7] }],
  ["TC-021 toDays đủ 7", { fromDay: 1, toDays: [2, 3, 4, 5, 6, 0, 1] }],
  ["TC-021 toDays chuỗi", { fromDay: 1, toDays: "2" }],
  ["TC-021 6 ngày còn lại", { fromDay: 1, toDays: [2, 3, 4, 5, 6, 0] }],
  ["thiếu toDays", { fromDay: 1 }],
];

const COPY_COURTS_CASES: Case[] = [
  ["hợp lệ", { targetCourtIds: [6, 7] }],
  ["TC-022 rỗng", { targetCourtIds: [] }],
  ["TC-022 50", { targetCourtIds: Array.from({ length: 50 }, (_, i) => i + 1) }],
  ["TC-022 51", { targetCourtIds: Array.from({ length: 51 }, (_, i) => i + 1) }],
  ["TC-022 trùng", { targetCourtIds: [6, 6] }],
  ["TC-022 0", { targetCourtIds: [0] }],
  ["TC-022 -1", { targetCourtIds: [-1] }],
  ["TC-022 chuỗi", { targetCourtIds: ["abc"] }],
  ["TC-022 1.5", { targetCourtIds: [1.5] }],
  ["chuỗi số", { targetCourtIds: ["6"] }],
  ["quá lớn", { targetCourtIds: [2_147_483_648] }],
  ["không phải mảng", { targetCourtIds: 6 }],
  ["thiếu", {}],
];

describe.skipIf(!apiAvailable)("TC-112: schema bảng giá của web và API cho cùng kết quả", () => {
  it("cùng bộ câu thông báo và giới hạn", async () => {
    const api = await loadApiSchemas();
    const { overlap: webOverlap, ...webMessages } = PRICING_MESSAGES;
    const { overlap: apiOverlap, ...apiMessages } = api.PRICING_MESSAGES;
    expect(webMessages).toEqual(apiMessages);
    expect(typeof apiOverlap).toBe("function");
    if (typeof apiOverlap === "function") {
      expect(webOverlap("06:00 – 17:00")).toBe(apiOverlap("06:00 – 17:00"));
    }
    expect([MIN_PRICE, MAX_PRICE, PRICE_STEP, MAX_RULES_PER_DAY, MAX_TARGET_COURTS]).toEqual([
      api.MIN_PRICE,
      api.MAX_PRICE,
      api.PRICE_STEP,
      api.MAX_RULES_PER_DAY,
      api.MAX_TARGET_COURTS,
    ]);
  });

  it.each(RULE_CASES)("khung giá – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(ruleSchema, input)).toEqual(outcome(api.ruleSchema, input));
  });

  it.each(DAY_CASES)("lưu cả ngày – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(saveDaySchema, input)).toEqual(outcome(api.saveDaySchema, input));
  });

  it.each(COPY_DAYS_CASES)("sao chép sang ngày khác – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(copyDaysSchema, input)).toEqual(outcome(api.copyDaysSchema, input));
  });

  it.each(COPY_COURTS_CASES)("sao chép sang sân khác – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(copyCourtsSchema, input)).toEqual(outcome(api.copyCourtsSchema, input));
  });
});

// TC-113 (design 4): form sửa ngày thêm kiểm tra giờ mở cửa với cùng câu API trả trong `details`.
describe("makeDayRulesFormSchema (form sửa ngày)", () => {
  const schema = makeDayRulesFormSchema("06:00", "23:00");
  const issues = (rules: unknown[]) =>
    (schema.safeParse({ rules }).error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
  const outside = withinHoursMessage("06:00", "23:00");

  it("khung ngoài giờ mở cửa → lỗi dưới khung, cùng câu với API", () => {
    expect(outside).toBe("Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00");
    expect(issues([r("05:00", "07:00")])).toEqual([["rules.0.startTime", outside]]);
    expect(issues([r("06:00", "22:00"), r("22:00", "24:00")])).toEqual([
      ["rules.1.startTime", outside],
    ]);
  });

  it("chạm hai mép giờ mở cửa là hợp lệ", () => {
    expect(schema.safeParse({ rules: [r("06:00", "17:00"), r("17:00", "23:00")] }).success).toBe(
      true,
    );
  });

  it("ô giá trống (undefined) → 'Vui lòng nhập giá'; 0 → câu giới hạn (Q-QA-03)", () => {
    expect(issues([r("06:00", "17:00", undefined)])).toEqual([
      ["rules.0.pricePerHour", PRICING_MESSAGES.priceRequired],
    ]);
    expect(issues([r("06:00", "17:00", 0)])).toEqual([
      ["rules.0.pricePerHour", PRICING_MESSAGES.priceRange],
    ]);
  });

  it("kết thúc 00:00 → 'Giờ kết thúc phải sau giờ bắt đầu', không thêm lỗi ngoài giờ (Q-QA-01)", () => {
    expect(issues([r("06:00", "00:00")])).toEqual([
      ["rules.0.endTime", PRICING_MESSAGES.endAfterStart],
    ]);
  });

  it("chồng nhau báo ở khung bắt đầu sau với giờ của khung kia (AC-02.4)", () => {
    expect(issues([r("06:00", "17:00"), r("16:00", "20:00")])).toEqual([
      ["rules.1.startTime", PRICING_MESSAGES.overlap("06:00 – 17:00")],
    ]);
  });

  it("cụm mở tới 24:00 nhận khung 22:00 – 24:00", () => {
    const late = makeDayRulesFormSchema("05:30", "24:00");
    expect(late.safeParse({ rules: [r("05:30", "06:00"), r("22:00", "24:00")] }).success).toBe(
      true,
    );
  });
});
