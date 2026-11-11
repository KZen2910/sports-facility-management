import { z } from "zod";

// Schema form cụm sân, sân con, môn. Cùng quy tắc và cùng câu thông báo với
// api/src/modules/{venues,courts,sports}/*.schema.ts và api/src/lib/commonSchemas.ts (design 2.1,
// BR-02..BR-04, BR-10, BR-11, BR-13): sửa một bên thì sửa cả bên kia; venues.parity.test.ts chạy cùng
// bộ dữ liệu qua hai bên để phát hiện lệch.

/** Câu dùng chung cho mã trên đường dẫn và route /status (giống COMMON_MESSAGES của API). */
export const COMMON_MESSAGES = {
  idInvalid: "Mã không hợp lệ",
  isActiveInvalid: "Trạng thái không hợp lệ",
} as const;

/** Giới hạn kiểu INT của MySQL: mã lớn hơn không thể tồn tại (giống MAX_INT_ID của API). */
export const MAX_INT_ID = 2_147_483_647;

export const VENUE_MESSAGES = {
  nameRequired: "Vui lòng nhập tên cụm sân",
  nameLength: "Tên cụm sân cần từ 2 đến 150 ký tự",
  slugRequired: "Vui lòng nhập đường dẫn",
  slugInvalid: "Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (3–100 ký tự)",
  addressRequired: "Vui lòng nhập địa chỉ",
  addressLength: "Địa chỉ cần từ 5 đến 255 ký tự",
  descriptionLength: "Mô tả tối đa 2.000 ký tự",
  descriptionInvalid: "Mô tả không hợp lệ",
  openTimeInvalid: "Giờ mở cửa không hợp lệ (00:00–23:00, phút 00 hoặc 30)",
  closeTimeInvalid: "Giờ đóng cửa không hợp lệ (01:00–24:00, phút 00 hoặc 30)",
  closeNotAfterOpen: "Giờ đóng cửa phải sau giờ mở cửa",
  minOpenDuration: "Khung giờ mở cửa tối thiểu 1 giờ",
  confirmInvalid: "Giá trị xác nhận không hợp lệ",
  queryTooLong: "Từ khoá tìm kiếm tối đa 100 ký tự",
  statusFilterInvalid: "Bộ lọc trạng thái không hợp lệ",
  pageInvalid: "Số trang không hợp lệ",
  pageSizeInvalid: "Số dòng mỗi trang cần từ 1 đến 50",
} as const;

export const COURT_MESSAGES = {
  nameRequired: "Vui lòng nhập tên sân con",
  nameLength: "Tên sân con tối đa 50 ký tự",
  sportRequired: "Vui lòng chọn môn",
  sportInvalid: "Môn không hợp lệ, vui lòng chọn lại",
} as const;

export const SPORT_MESSAGES = {
  nameRequired: "Vui lòng nhập tên môn",
  nameLength: "Tên môn cần từ 2 đến 50 ký tự",
} as const;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Slug có thể là của một cụm sân: đúng SLUG_PATTERN, dài 3–100 ký tự (giống schema của API). */
export const isVenueSlug = (slug: string): boolean =>
  slug.length >= 3 && slug.length <= 100 && SLUG_PATTERN.test(slug);
// Giờ mở: 00:00–23:00, phút 00 / 30. Giờ đóng: 01:00–24:00, phút 00 / 30 (ADR-0004).
export const OPEN_TIME_PATTERN = /^(?:(?:[01]\d|2[0-2]):(?:00|30)|23:00)$/;
export const CLOSE_TIME_PATTERN = /^(?:(?:0[1-9]|1\d|2[0-3]):(?:00|30)|24:00)$/;
const MIN_OPEN_MINUTES = 60;
/** Số trang tối đa của danh sách (giống MAX_PAGE của API). */
export const MAX_PAGE = 10_000;

/** "06:30" → 390, "24:00" → 1440. Chỉ gọi với chuỗi đã khớp OPEN/CLOSE_TIME_PATTERN. */
export const timeToMinutes = (hhmm: string): number => {
  const [hour, minute] = hhmm.split(":").map(Number);
  return hour * 60 + minute;
};

/** Mốc 30 phút từ `from` tới `to` (tính bằng phút), dạng "HH:mm"; 1440 → "24:00". */
const timeSlots = (from: number, to: number): string[] => {
  const slots: string[] = [];
  for (let m = from; m <= to; m += 30) {
    slots.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return slots;
};
/** Lựa chọn của ô giờ mở cửa: 00:00 … 23:00 (BR-04). */
export const OPEN_TIME_OPTIONS = timeSlots(0, 23 * 60);
/** Lựa chọn của ô giờ đóng cửa: 01:00 … 24:00 (ADR-0004). */
export const CLOSE_TIME_OPTIONS = timeSlots(60, 24 * 60);

// Văn bản tự do: chuẩn hoá Unicode NFC rồi cắt khoảng trắng hai đầu TRƯỚC khi kiểm độ dài (Q-QA-07).
const toNfc = (s: string): string => s.normalize("NFC").trim();

const nfcText = (min: number, max: number, messages: { required: string; length: string }) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined || issue.input === null ? messages.required : messages.length,
    })
    .transform(toNfc)
    .pipe(
      z
        .string()
        .min(1, { message: messages.required, abort: true })
        .min(min, messages.length)
        .max(max, messages.length),
    );

// Tuỳ chọn: thiếu / null / rỗng / chỉ khoảng trắng → null.
const optionalNfcText = (max: number, messages: { length: string; invalid: string }) =>
  z
    .string({ error: messages.invalid })
    .nullish()
    .transform((v) => {
      if (v === undefined || v === null) return null;
      const text = toNfc(v);
      return text === "" ? null : text;
    })
    .pipe(z.string().max(max, messages.length).nullable());

const slugSchema = z
  .string({
    error: (issue) =>
      issue.input === undefined || issue.input === null
        ? VENUE_MESSAGES.slugRequired
        : VENUE_MESSAGES.slugInvalid,
  })
  .trim()
  .toLowerCase()
  .pipe(
    z
      .string()
      .min(1, { message: VENUE_MESSAGES.slugRequired, abort: true })
      .min(3, VENUE_MESSAGES.slugInvalid)
      .max(100, VENUE_MESSAGES.slugInvalid)
      .regex(SLUG_PATTERN, VENUE_MESSAGES.slugInvalid),
  );

const timeSchema = (pattern: RegExp, message: string) =>
  z.string({ error: message }).regex(pattern, message);

const checkOpeningHours = (
  v: { openTime?: unknown; closeTime?: unknown },
  ctx: z.RefinementCtx,
) => {
  if (typeof v.openTime !== "string" || typeof v.closeTime !== "string") return;
  if (!OPEN_TIME_PATTERN.test(v.openTime) || !CLOSE_TIME_PATTERN.test(v.closeTime)) return;
  const open = timeToMinutes(v.openTime);
  const close = timeToMinutes(v.closeTime);
  if (close <= open) {
    ctx.addIssue({
      code: "custom",
      message: VENUE_MESSAGES.closeNotAfterOpen,
      path: ["closeTime"],
    });
  } else if (close - open < MIN_OPEN_MINUTES) {
    ctx.addIssue({ code: "custom", message: VENUE_MESSAGES.minOpenDuration, path: ["closeTime"] });
  }
};

// Các ô của form cụm sân, chưa kiểm quan hệ giữa giờ mở và giờ đóng.
const venueFieldsSchema = z.object({
  name: nfcText(2, 150, {
    required: VENUE_MESSAGES.nameRequired,
    length: VENUE_MESSAGES.nameLength,
  }),
  slug: slugSchema,
  address: nfcText(5, 255, {
    required: VENUE_MESSAGES.addressRequired,
    length: VENUE_MESSAGES.addressLength,
  }),
  description: optionalNfcText(2000, {
    length: VENUE_MESSAGES.descriptionLength,
    invalid: VENUE_MESSAGES.descriptionInvalid,
  }),
  openTime: timeSchema(OPEN_TIME_PATTERN, VENUE_MESSAGES.openTimeInvalid),
  closeTime: timeSchema(CLOSE_TIME_PATTERN, VENUE_MESSAGES.closeTimeInvalid),
});

// Kiểm giờ đóng sau giờ mở trên dữ liệu thô, tách khỏi venueFieldsSchema: superRefine gắn vào object
// bị Zod bỏ qua khi một ô con lỗi (tên trống dùng abort), nên lỗi giờ không hiện cùng lỗi tên / địa chỉ
// (BUG-01, TC-210). Trả {} để phần gộp của z.intersection giữ nguyên dữ liệu của venueFieldsSchema.
const openingHoursCheck = z
  .unknown()
  .superRefine((value, ctx) => {
    if (typeof value === "object" && value !== null) checkOpeningHours(value, ctx);
  })
  .transform(() => ({}));

/**
 * Form thêm / sửa cụm sân (giống createVenueSchema của API; confirmOutsideHours gửi riêng khi sửa).
 * Hai phần chạy độc lập rồi gộp lỗi, nên web báo cả lỗi giờ lẫn lỗi ô khác; API dừng ở lỗi ô khác.
 * Hai bên vẫn cùng hợp lệ / không hợp lệ và cùng câu thông báo (venues.parity.test.ts).
 */
export const venueSchema = z.intersection(venueFieldsSchema, openingHoursCheck);

export const VENUE_STATUS_FILTERS = ["all", "active", "inactive"] as const;
export type VenueStatusFilter = (typeof VENUE_STATUS_FILTERS)[number];

/** Bộ lọc danh sách cụm sân (giống listVenuesQuery của API); web dùng để đọc tham số trên URL. */
export const listVenuesQuery = z.object({
  // NFC + trim trước khi kiểm độ dài (giống API)
  q: z
    .string({ error: VENUE_MESSAGES.queryTooLong })
    .transform(toNfc)
    .pipe(z.string().max(100, VENUE_MESSAGES.queryTooLong))
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  status: z
    .enum(VENUE_STATUS_FILTERS, { error: VENUE_MESSAGES.statusFilterInvalid })
    .default("all"),
  page: z.coerce
    .number({ error: VENUE_MESSAGES.pageInvalid })
    .int(VENUE_MESSAGES.pageInvalid)
    .min(1, VENUE_MESSAGES.pageInvalid)
    .max(MAX_PAGE, VENUE_MESSAGES.pageInvalid)
    .default(1),
  pageSize: z.coerce
    .number({ error: VENUE_MESSAGES.pageSizeInvalid })
    .int(VENUE_MESSAGES.pageSizeInvalid)
    .min(1, VENUE_MESSAGES.pageSizeInvalid)
    .max(50, VENUE_MESSAGES.pageSizeInvalid)
    .default(20),
});

/** Sân con (giống courtSchema của API). */
export const courtSchema = z.object({
  name: nfcText(1, 50, {
    required: COURT_MESSAGES.nameRequired,
    length: COURT_MESSAGES.nameLength,
  }),
  sportId: z
    .number({
      error: (issue) =>
        issue.input === undefined || issue.input === null
          ? COURT_MESSAGES.sportRequired
          : COURT_MESSAGES.sportInvalid,
    })
    .int(COURT_MESSAGES.sportInvalid)
    .positive(COURT_MESSAGES.sportInvalid)
    .max(MAX_INT_ID, COURT_MESSAGES.sportInvalid),
});

/** Môn (giống sportSchema của API). */
export const sportSchema = z.object({
  name: nfcText(2, 50, {
    required: SPORT_MESSAGES.nameRequired,
    length: SPORT_MESSAGES.nameLength,
  }),
});

// Ô chọn môn trả chuỗi ("" khi chưa chọn); đổi sang số rồi kiểm như courtSchema.
export const courtFormSchema = z.object({
  name: courtSchema.shape.name,
  sportId: z
    .string()
    .transform((v) => (v === "" ? undefined : Number(v)))
    .pipe(courtSchema.shape.sportId),
});

/** Giá trị các ô trong form (chuỗi, ô trống là ""; mô tả không bắt buộc). */
export type VenueFormValues = z.input<typeof venueSchema>;
export type CourtFormValues = z.input<typeof courtFormSchema>;
export type SportFormValues = { name: string };

/** Dữ liệu đã qua kiểm tra, gửi lên API. */
export type VenueInput = z.output<typeof venueSchema>;
export type CourtInput = z.output<typeof courtSchema>;
export type SportInput = z.output<typeof sportSchema>;
