import { z } from "zod";
import { COMMON_MESSAGES, MAX_INT_ID } from "./venues";

// Schema bảng giá. Cùng quy tắc và cùng câu thông báo với api/src/modules/pricing/pricing.schema.ts
// (design 2.1, BR-03..BR-05, BR-13, ADR-0004): sửa một bên thì sửa cả bên kia; pricing.parity.test.ts
// chạy cùng bộ dữ liệu qua hai bên để phát hiện lệch. Web thêm kiểm tra giờ mở cửa phía client
// (makeDayRulesFormSchema) với cùng câu mà API trả trong `details` của 422 PRICE_OUTSIDE_OPENING_HOURS.

export const PRICING_MESSAGES = {
  timeStep: "Giờ phải là mốc 00 hoặc 30 phút",
  endAfterStart: "Giờ kết thúc phải sau giờ bắt đầu",
  priceRequired: "Vui lòng nhập giá",
  priceRange: "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫",
  rulesInvalid: "Danh sách khung giá không hợp lệ",
  rulesMax: "Mỗi ngày tối đa 48 khung giá",
  overlap: (range: string) => `Khung giờ bị chồng với khung ${range}`,
  dayInvalid: "Ngày trong tuần không hợp lệ",
  chooseDay: "Chọn ít nhất một ngày",
  toDaysHasSource: "Ngày đích không được trùng ngày nguồn",
  toDaysDuplicate: "Danh sách ngày bị trùng",
  chooseCourt: "Chọn ít nhất một sân con",
  courtsMax: "Tối đa 50 sân con mỗi lần",
  courtsDuplicate: "Danh sách sân con bị trùng",
} as const;

/** Câu khi khung nằm ngoài giờ mở cửa (giống withinHoursMessage của API, BR-03). */
export const withinHoursMessage = (open: string, close: string): string =>
  `Khung giờ phải nằm trong giờ mở cửa ${open} – ${close}`;

// Bắt đầu: 00:00–23:30. Kết thúc: 00:00–23:30 hoặc 24:00 – nhận cả 00:00 về định dạng để báo
// "Giờ kết thúc phải sau giờ bắt đầu" thay vì câu sai định dạng (Q-QA-01).
export const START_TIME_PATTERN = /^(?:[01]\d|2[0-3]):(?:00|30)$/;
export const END_TIME_PATTERN = /^(?:(?:[01]\d|2[0-3]):(?:00|30)|24:00)$/;

export const MIN_PRICE = 10_000;
export const MAX_PRICE = 10_000_000;
export const PRICE_STEP = 1_000;
export const MAX_RULES_PER_DAY = 48;
export const MAX_TARGET_COURTS = 50;
export const MINUTES_PER_DAY = 24 * 60;

/** Một refine gộp cho giới hạn giá để mỗi ô chỉ có một câu lỗi (Q-QA-03, TC-016). */
export const isValidPrice = (v: number): boolean =>
  Number.isInteger(v) && v >= MIN_PRICE && v <= MAX_PRICE && v % PRICE_STEP === 0;

// ---- Phút trong ngày (giống pricing.calc.ts của API) ----

/** Khoảng phút trong ngày, nửa mở [start, end). */
export type Slot = { start: number; end: number };

/** "17:30" → 1050, "24:00" → 1440. Chỉ gọi với chuỗi đã khớp START/END_TIME_PATTERN. */
export const hhmmToMinutes = (hhmm: string): number => {
  const [hour, minute] = hhmm.split(":").map(Number);
  return hour * 60 + minute;
};

/** 1440 → "24:00", 1050 → "17:30". */
export const minutesToHhmm = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "06:00 – 17:00" để ghép câu lỗi và hiển thị khung. */
export const formatRange = (start: number, end: number): string =>
  `${minutesToHhmm(start)} – ${minutesToHhmm(end)}`;

/** Chồng nhau khi `aStart < bEnd && aEnd > bStart` (giống overlaps của API). */
const overlaps = (a: Slot, b: Slot): boolean => a.start < b.end && a.end > b.start;

const byStart = (a: Slot, b: Slot) => a.start - b.start || a.end - b.end;

/**
 * BR-04. Cặp chồng nhau đầu tiên theo thứ tự giờ bắt đầu (Q-QA-04: chỉ báo một cặp).
 * `index` là khung BẮT ĐẦU SAU (để gắn lỗi), `otherIndex` là khung kia; chỉ số theo mảng gốc.
 */
export const findOverlap = (rules: Slot[]): { index: number; otherIndex: number } | null => {
  const order = rules.map((r, i) => ({ ...r, i })).sort((a, b) => byStart(a, b) || a.i - b.i);
  let widest: (Slot & { i: number }) | undefined;
  for (const cur of order) {
    if (widest && overlaps(cur, widest)) return { index: cur.i, otherIndex: widest.i };
    if (!widest || cur.end > widest.end) widest = cur;
  }
  return null;
};

/** BR-03 (vế sau). Khung nằm trọn trong giờ mở cửa (được chạm hai mép). */
export const isWithinHours = (rule: Slot, open: number, close: number): boolean =>
  open <= rule.start && rule.end <= close;

// ---- Schema ----

const timeSchema = (pattern: RegExp) =>
  z.string({ error: PRICING_MESSAGES.timeStep }).regex(pattern, {
    error: PRICING_MESSAGES.timeStep,
  });

const hasValidTimes = (r: { startTime: unknown; endTime: unknown }) =>
  typeof r.startTime === "string" &&
  typeof r.endTime === "string" &&
  START_TIME_PATTERN.test(r.startTime) &&
  END_TIME_PATTERN.test(r.endTime);

/** Giá của API: số thật (không coerce, chuỗi "300000" báo "Vui lòng nhập giá" – TC-017). */
const priceSchema = z
  .number({ error: PRICING_MESSAGES.priceRequired })
  .refine(isValidPrice, { error: PRICING_MESSAGES.priceRange });

// Ô giá của form: trống là undefined (Q-QA-03) rồi kiểm như priceSchema, cùng câu.
const formPriceSchema = z.union([z.number(), z.undefined()]).pipe(priceSchema);

const makeRuleSchema = <P extends z.ZodType<number>>(price: P) =>
  z
    .object({
      startTime: timeSchema(START_TIME_PATTERN),
      endTime: timeSchema(END_TIME_PATTERN),
      pricePerHour: price,
    })
    .superRefine((r, ctx) => {
      if (!hasValidTimes(r)) return;
      // endTime = "00:00" (0 phút), ≤ startTime hay qua nửa đêm đều rơi vào đây (Q-QA-01)
      if (hhmmToMinutes(r.endTime) <= hhmmToMinutes(r.startTime)) {
        ctx.addIssue({
          code: "custom",
          path: ["endTime"],
          message: PRICING_MESSAGES.endAfterStart,
        });
      }
    });

type TimedRule = { startTime: string; endTime: string };

/** Lỗi chồng nhau ở mức danh sách (BR-04): chỉ xét khi mọi khung đã hợp lệ về giờ. */
const checkOverlap = (rules: TimedRule[], ctx: z.RefinementCtx) => {
  if (!rules.every(hasValidTimes)) return;
  const slots = rules.map((r) => ({
    start: hhmmToMinutes(r.startTime),
    end: hhmmToMinutes(r.endTime),
  }));
  if (slots.some((s) => s.end <= s.start)) return;
  const found = findOverlap(slots);
  if (!found) return;
  const other = slots[found.otherIndex];
  if (!other) return;
  ctx.addIssue({
    code: "custom",
    path: [found.index, "startTime"],
    message: PRICING_MESSAGES.overlap(formatRange(other.start, other.end)),
  });
};

/** Một khung giá (giống ruleSchema của API). */
export const ruleSchema = makeRuleSchema(priceSchema);

/** Body của PUT .../days/:dayOfWeek (giống saveDaySchema của API). */
export const saveDaySchema = z.object({
  rules: z
    .array(ruleSchema, { error: PRICING_MESSAGES.rulesInvalid })
    .max(MAX_RULES_PER_DAY, { error: PRICING_MESSAGES.rulesMax })
    .superRefine(checkOverlap),
});

/**
 * Form sửa một ngày (dialog): như saveDaySchema, ô giá trống được phép trong form (báo "Vui lòng
 * nhập giá"), và thêm kiểm tra giờ mở cửa của cụm (BR-03) với cùng câu API trả trong `details`.
 */
export const makeDayRulesFormSchema = (openTime: string, closeTime: string) => {
  const open = hhmmToMinutes(openTime);
  const close = hhmmToMinutes(closeTime);
  return z.object({
    rules: z
      .array(makeRuleSchema(formPriceSchema), { error: PRICING_MESSAGES.rulesInvalid })
      .max(MAX_RULES_PER_DAY, { error: PRICING_MESSAGES.rulesMax })
      .superRefine(checkOverlap)
      .superRefine((rules, ctx) => {
        rules.forEach((r, i) => {
          if (!hasValidTimes(r)) return;
          const slot = { start: hhmmToMinutes(r.startTime), end: hhmmToMinutes(r.endTime) };
          if (slot.end <= slot.start || isWithinHours(slot, open, close)) return;
          ctx.addIssue({
            code: "custom",
            path: [i, "startTime"],
            message: withinHoursMessage(openTime, closeTime),
          });
        });
      }),
  });
};

const daySchema = z
  .number({ error: PRICING_MESSAGES.dayInvalid })
  .int({ error: PRICING_MESSAGES.dayInvalid })
  .min(0, { error: PRICING_MESSAGES.dayInvalid })
  .max(6, { error: PRICING_MESSAGES.dayInvalid });

/** Body của POST .../copy-days (giống copyDaysSchema của API). */
export const copyDaysSchema = z
  .object({
    fromDay: daySchema,
    toDays: z
      .array(daySchema, { error: PRICING_MESSAGES.chooseDay })
      .min(1, { error: PRICING_MESSAGES.chooseDay }),
  })
  .superRefine((v, ctx) => {
    if (!Array.isArray(v.toDays)) return;
    if (v.toDays.includes(v.fromDay)) {
      ctx.addIssue({ code: "custom", path: ["toDays"], message: PRICING_MESSAGES.toDaysHasSource });
    }
    if (new Set(v.toDays).size !== v.toDays.length) {
      ctx.addIssue({ code: "custom", path: ["toDays"], message: PRICING_MESSAGES.toDaysDuplicate });
    }
  });

const courtIdSchema = z
  .number({ error: COMMON_MESSAGES.idInvalid })
  .int({ error: COMMON_MESSAGES.idInvalid })
  .positive({ error: COMMON_MESSAGES.idInvalid })
  .max(MAX_INT_ID, { error: COMMON_MESSAGES.idInvalid });

/** Body của POST .../copy-courts (giống copyCourtsSchema của API). */
export const copyCourtsSchema = z.object({
  targetCourtIds: z
    .array(courtIdSchema, { error: PRICING_MESSAGES.chooseCourt })
    .min(1, { error: PRICING_MESSAGES.chooseCourt })
    .max(MAX_TARGET_COURTS, { error: PRICING_MESSAGES.courtsMax })
    .refine((ids) => new Set(ids).size === ids.length, {
      error: PRICING_MESSAGES.courtsDuplicate,
    }),
});

export type RuleInput = z.output<typeof ruleSchema>;
export type SaveDayInput = z.output<typeof saveDaySchema>;
export type CopyDaysInput = z.output<typeof copyDaysSchema>;
export type CopyCourtsInput = z.output<typeof copyCourtsSchema>;

export type DayRulesFormSchema = ReturnType<typeof makeDayRulesFormSchema>;
/** Giá trị form sửa ngày: ô giá trống là undefined. */
export type DayRulesFormValues = z.input<DayRulesFormSchema>;
