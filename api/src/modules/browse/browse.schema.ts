import { z } from "zod";
import { MAX_INT_ID } from "../../lib/commonSchemas";
import { toNfc } from "../../lib/zodText";
import { addDaysToDateString, isRealDateString, vietnamDateString } from "../../utils/time";
import { MAX_PAGE, SLUG_PATTERN } from "../venues/venue.schema";

// Query / params của các route tra cứu công khai (design venue-browse 2.1). API kiểm CHẶT (400);
// web (web/src/features/browse/search-params.ts) dùng cùng hằng số nhưng lọc MỀM (bỏ tham số sai).

export const BROWSE_MESSAGES = {
  sportInvalid: "Môn không hợp lệ",
  queryLength: "Từ khoá cần từ 2 đến 100 ký tự",
  priceInvalid: "Khoảng giá không hợp lệ",
  dateOutOfRange: "Chỉ xem được từ hôm nay đến 13 ngày tới",
  dateRequired: "Vui lòng chọn ngày",
  timeInvalid: "Giờ phải là mốc 00 hoặc 30 phút",
  pageInvalid: "Số trang không hợp lệ",
  pageSizeInvalid: "Số cụm mỗi trang cần từ 1 đến 12",
  sortInvalid: "Cách sắp xếp không hợp lệ",
  slugInvalid: "Đường dẫn không hợp lệ",
} as const;

// Hằng số dùng chung với web
export const PAGE_SIZE = 12; // Q11
export const MAX_DAYS_AHEAD = 13; // hôm nay + 13 = 14 ngày (BR-07, Q6)
export const MAX_PRICE = 10_000_000;
export const PRICE_STEP = 1_000;
export const BROWSE_SORTS = ["name", "newest"] as const;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^(?:[01]\d|2[0-3]):(?:00|30)$/;

// Ngày trong khoảng [hôm nay VN, hôm nay VN + 13]. "Hôm nay" đọc lúc parse, không lúc import.
// Chuỗi yyyy-MM-dd so sánh theo thứ tự từ điển đúng bằng thứ tự ngày.
export const isBrowseDate = (date: string, now: Date = new Date()): boolean => {
  if (!DATE_PATTERN.test(date) || !isRealDateString(date)) return false;
  const today = vietnamDateString(now);
  return date >= today && date <= addDaysToDateString(today, MAX_DAYS_AHEAD);
};

export const browseDateSchema = z
  .string({
    error: (issue) =>
      issue.input === undefined ? BROWSE_MESSAGES.dateRequired : BROWSE_MESSAGES.dateOutOfRange,
  })
  .refine((v) => isBrowseDate(v), BROWSE_MESSAGES.dateOutOfRange);

// Số nguyên dương từ query (chuỗi). Mảng (?sport=1&sport=2) ép ra NaN → lỗi, không 500.
const intParam = (message: string, min: number, max: number) =>
  z.coerce.number({ error: message }).int(message).min(min, message).max(max, message);

const priceParam = intParam(BROWSE_MESSAGES.priceInvalid, 0, MAX_PRICE)
  .multipleOf(PRICE_STEP, BROWSE_MESSAGES.priceInvalid)
  .optional();

// GET /api/venues
export const listVenuesQuery = z
  .object({
    sport: intParam(BROWSE_MESSAGES.sportInvalid, 1, MAX_INT_ID).optional(),
    // NFC + trim; rỗng → bỏ (form GET gửi ô trống); còn lại 2–100 ký tự (Q3b)
    q: z
      .string({ error: BROWSE_MESSAGES.queryLength })
      .transform(toNfc)
      .transform((v) => (v === "" ? undefined : v))
      .pipe(
        z
          .string()
          .min(2, BROWSE_MESSAGES.queryLength)
          .max(100, BROWSE_MESSAGES.queryLength)
          .optional(),
      )
      .optional(),
    minPrice: priceParam,
    maxPrice: priceParam,
    date: browseDateSchema.optional(),
    time: z
      .string({ error: BROWSE_MESSAGES.timeInvalid })
      .regex(TIME_PATTERN, BROWSE_MESSAGES.timeInvalid)
      .optional(),
    page: intParam(BROWSE_MESSAGES.pageInvalid, 1, MAX_PAGE).default(1),
    pageSize: intParam(BROWSE_MESSAGES.pageSizeInvalid, 1, PAGE_SIZE).default(PAGE_SIZE),
    sort: z.enum(BROWSE_SORTS, { error: BROWSE_MESSAGES.sortInvalid }).default("name"),
  })
  .superRefine((v, ctx) => {
    if (v.minPrice !== undefined && v.maxPrice !== undefined && v.minPrice > v.maxPrice) {
      ctx.addIssue({ code: "custom", message: BROWSE_MESSAGES.priceInvalid, path: ["minPrice"] });
    }
    // Có time thì phải có date. Có date mà không có time → không lọc giờ (chỉ mang ngày sang link)
    if (v.time !== undefined && v.date === undefined) {
      ctx.addIssue({ code: "custom", message: BROWSE_MESSAGES.dateRequired, path: ["date"] });
    }
  });

// :slug – dùng lại SLUG_PATTERN của venues nhưng KHÔNG đổi về chữ thường (URL phân biệt hoa thường)
export const slugParamSchema = z.object({
  slug: z
    .string({ error: BROWSE_MESSAGES.slugInvalid })
    .min(3, BROWSE_MESSAGES.slugInvalid)
    .max(100, BROWSE_MESSAGES.slugInvalid)
    .regex(SLUG_PATTERN, BROWSE_MESSAGES.slugInvalid),
});

// GET /api/venues/:slug/availability – date bắt buộc, đúng 1 cụm × 1 ngày (BR-15).
// Ngày sai / ngoài 14 ngày: issue mang thêm `params.today` (yyyy-MM-dd giờ VN theo đồng hồ API) →
// validate đưa vào `details[].today`, để web chuyển về đúng "hôm nay" khi đồng hồ máy khách lệch
// (design 2.6, gợi ý 14). Cùng thông báo / điều kiện với browseDateSchema.
// `params` của issue custom có thể ra tới client: chỉ khoá trong ALLOWED_DETAIL_PARAMS
// (middlewares/validate.ts) được trả về; KHÔNG đặt dữ liệu nội bộ (id, truy vấn, cấu hình...) vào `params`.
export const availabilityDateSchema = z
  .string({
    error: (issue) =>
      issue.input === undefined ? BROWSE_MESSAGES.dateRequired : BROWSE_MESSAGES.dateOutOfRange,
  })
  .superRefine((value, ctx) => {
    const now = new Date();
    if (isBrowseDate(value, now)) return;
    ctx.addIssue({
      code: "custom",
      message: BROWSE_MESSAGES.dateOutOfRange,
      params: { today: vietnamDateString(now) },
    });
  });

export const availabilityQuery = z.object({ date: availabilityDateSchema });

// ?tab=<uuid> của luồng SSE công khai (bugfix 2026-12-04, design realtime-slots mục 8): mã do mỗi tab
// trình duyệt tự sinh để server đóng luồng "ma" cũ của đúng tab đó. UUID v4 chữ thường như clientMsgId
// của chat. KHÔNG đi qua validate(): sai định dạng thì route bỏ qua như không có `tab` (không 400),
// để client lỗi vẫn được phục vụ theo hành vi cũ.
export const streamTabSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

// Chỉ để sinh OpenAPI; route KHÔNG dùng validate() cho query này (xem trên)
export const streamQuery = z.object({
  tab: streamTabSchema
    .optional()
    .describe(
      "Mã của tab trình duyệt (UUID v4 chữ thường, web tự sinh, giữ trong bộ nhớ trang). Có thì luồng mới của cùng (IP, tab) thay luồng cũ: server đóng luồng cũ không gửi rotate và không tính thêm chỗ, kể cả khi IP đã đủ 10 luồng. Sai định dạng hoặc thiếu: bỏ qua, không lỗi (hành vi cũ)",
    ),
});

export type ListVenuesQuery = z.infer<typeof listVenuesQuery>;
export type SlugParam = z.infer<typeof slugParamSchema>;
export type AvailabilityQuery = z.infer<typeof availabilityQuery>;
