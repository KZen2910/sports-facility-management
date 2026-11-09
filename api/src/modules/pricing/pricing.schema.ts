import { z } from "zod";
import { COMMON_MESSAGES, idParamSchema, MAX_INT_ID } from "../../lib/commonSchemas";
import { hhmmToMinutes } from "../../utils/time";
import { findOverlap, formatRange } from "./pricing.calc";

// Quy tắc dữ liệu bảng giá (design 2.1, BR-03..BR-05, BR-13, ADR-0004). Web dùng cùng quy tắc và
// cùng câu thông báo ở web/src/lib/validation/pricing.ts. Kiểm tra giờ mở cửa cần DB nên nằm ở
// service (pricing.service.ts), không ở đây.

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

// Bắt đầu: 00:00–23:30. Kết thúc: 00:00–23:30 hoặc 24:00 – nhận cả 00:00 về định dạng để báo
// "Giờ kết thúc phải sau giờ bắt đầu" thay vì câu sai định dạng (Q-QA-01).
export const START_TIME_PATTERN = /^(?:[01]\d|2[0-3]):(?:00|30)$/;
export const END_TIME_PATTERN = /^(?:(?:[01]\d|2[0-3]):(?:00|30)|24:00)$/;

export const MIN_PRICE = 10_000;
export const MAX_PRICE = 10_000_000;
export const PRICE_STEP = 1_000;
export const MAX_RULES_PER_DAY = 48;
export const MAX_TARGET_COURTS = 50;

// Một refine gộp cho giới hạn giá để mỗi ô chỉ có một câu lỗi (Q-QA-03, TC-016).
export const isValidPrice = (v: number): boolean =>
  Number.isInteger(v) && v >= MIN_PRICE && v <= MAX_PRICE && v % PRICE_STEP === 0;

const timeSchema = (pattern: RegExp) =>
  z.string({ error: PRICING_MESSAGES.timeStep }).regex(pattern, {
    error: PRICING_MESSAGES.timeStep,
  });

const hasValidTimes = (r: { startTime: unknown; endTime: unknown }) =>
  typeof r.startTime === "string" &&
  typeof r.endTime === "string" &&
  START_TIME_PATTERN.test(r.startTime) &&
  END_TIME_PATTERN.test(r.endTime);

export const ruleSchema = z
  .object({
    startTime: timeSchema(START_TIME_PATTERN),
    endTime: timeSchema(END_TIME_PATTERN),
    // Không coerce, không preprocess: chuỗi "300000" phải báo "Vui lòng nhập giá" (TC-017)
    pricePerHour: z
      .number({ error: PRICING_MESSAGES.priceRequired })
      .refine(isValidPrice, { error: PRICING_MESSAGES.priceRange }),
  })
  .superRefine((r, ctx) => {
    // Phòng thủ: chỉ so khi cả hai giờ đúng định dạng (hhmmToMinutes ném lỗi với chuỗi sai)
    if (!hasValidTimes(r)) return;
    // endTime = "00:00" (0 phút), ≤ startTime hay qua nửa đêm đều rơi vào đây
    if (hhmmToMinutes(r.endTime) <= hhmmToMinutes(r.startTime)) {
      ctx.addIssue({ code: "custom", path: ["endTime"], message: PRICING_MESSAGES.endAfterStart });
    }
  });

export const saveDaySchema = z.object({
  rules: z
    .array(ruleSchema, { error: PRICING_MESSAGES.rulesInvalid })
    .max(MAX_RULES_PER_DAY, { error: PRICING_MESSAGES.rulesMax })
    .superRefine((rules, ctx) => {
      // Chỉ xét chồng nhau khi mọi khung đã hợp lệ (BR-04, Q-QA-04: báo cặp đầu tiên)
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
    }),
});

const daySchema = z
  .number({ error: PRICING_MESSAGES.dayInvalid })
  .int({ error: PRICING_MESSAGES.dayInvalid })
  .min(0, { error: PRICING_MESSAGES.dayInvalid })
  .max(6, { error: PRICING_MESSAGES.dayInvalid });

// PUT .../days/:dayOfWeek – đường dẫn là chuỗi nên coerce (như idParamSchema).
export const dayParamSchema = idParamSchema.extend({
  dayOfWeek: z.coerce
    .number({ error: PRICING_MESSAGES.dayInvalid })
    .int({ error: PRICING_MESSAGES.dayInvalid })
    .min(0, { error: PRICING_MESSAGES.dayInvalid })
    .max(6, { error: PRICING_MESSAGES.dayInvalid }),
});

export const copyDaysSchema = z
  .object({
    fromDay: daySchema,
    toDays: z
      .array(daySchema, { error: PRICING_MESSAGES.chooseDay })
      .min(1, { error: PRICING_MESSAGES.chooseDay }),
  })
  .superRefine((v, ctx) => {
    // Phòng thủ: chỉ xét khi toDays là mảng (Zod có thể chạy refine khi trường khác đã lỗi)
    if (!Array.isArray(v.toDays)) return;
    // Hai điều kiện dưới cùng nhau giới hạn toDays tối đa 6 ngày
    if (v.toDays.includes(v.fromDay)) {
      ctx.addIssue({
        code: "custom",
        path: ["toDays"],
        message: PRICING_MESSAGES.toDaysHasSource,
      });
    }
    if (new Set(v.toDays).size !== v.toDays.length) {
      ctx.addIssue({
        code: "custom",
        path: ["toDays"],
        message: PRICING_MESSAGES.toDaysDuplicate,
      });
    }
  });

// Mã sân trong body: số nguyên dương thật (không nhận chuỗi "6"), không vượt INT của MySQL.
const courtIdSchema = z
  .number({ error: COMMON_MESSAGES.idInvalid })
  .int({ error: COMMON_MESSAGES.idInvalid })
  .positive({ error: COMMON_MESSAGES.idInvalid })
  .max(MAX_INT_ID, { error: COMMON_MESSAGES.idInvalid });

export const copyCourtsSchema = z.object({
  targetCourtIds: z
    .array(courtIdSchema, { error: PRICING_MESSAGES.chooseCourt })
    .min(1, { error: PRICING_MESSAGES.chooseCourt })
    .max(MAX_TARGET_COURTS, { error: PRICING_MESSAGES.courtsMax })
    .refine((ids) => new Set(ids).size === ids.length, {
      error: PRICING_MESSAGES.courtsDuplicate,
    }),
});

export type RuleInput = z.infer<typeof ruleSchema>;
export type SaveDayInput = z.infer<typeof saveDaySchema>;
export type DayParam = z.infer<typeof dayParamSchema>;
export type CopyDaysInput = z.infer<typeof copyDaysSchema>;
export type CopyCourtsInput = z.infer<typeof copyCourtsSchema>;
