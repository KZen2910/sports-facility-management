import { z } from "zod";
import { nfcText, optionalNfcText, toNfc } from "../../lib/zodText";
import {
  VENUE_IMAGE_MESSAGES,
  type VenueImageInput,
  coverImageSchema,
  galleryExcludesCover,
  gallerySchema,
} from "../../lib/venueImages";
import { hhmmToMinutes } from "../../utils/time";

// Quy tắc dữ liệu cụm sân (design 2.1, BR-02..BR-04, ADR-0004). Web dùng cùng quy tắc và cùng câu
// thông báo ở web/src/lib/validation/venues.ts.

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

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Giờ mở: 00:00–23:00, phút 00 / 30. Giờ đóng: 01:00–24:00, phút 00 / 30 (ADR-0004).
export const OPEN_TIME_PATTERN = /^(?:(?:[01]\d|2[0-2]):(?:00|30)|23:00)$/;
export const CLOSE_TIME_PATTERN = /^(?:(?:0[1-9]|1\d|2[0-3]):(?:00|30)|24:00)$/;
const MIN_OPEN_MINUTES = 60;
// Số trang tối đa: chặn OFFSET quá lớn làm MySQL quét nhiều dòng vô ích (review bảo mật L3)
export const MAX_PAGE = 10_000;

// Slug: trim + chữ thường rồi mới kiểm (BR-03). Sai kiểu → câu sai định dạng.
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

const venueFields = {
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
  // Ảnh từ thư viện (ui-polish design-api). Thiếu trường: POST → không ảnh, PUT → giữ nguyên.
  // null = bỏ ảnh bìa, [] = bỏ bộ ảnh.
  coverImage: coverImageSchema.optional(),
  gallery: gallerySchema.optional(),
};

// Bộ ảnh không chứa ảnh bìa khi gửi cả hai. PUT chỉ gửi một trong hai: service kiểm với giá trị
// đang lưu (venue.service.ts).
const checkImages = (
  v: { coverImage?: VenueImageInput | null | undefined; gallery?: VenueImageInput[] | undefined },
  ctx: z.RefinementCtx,
) => {
  if (v.coverImage === null || v.coverImage === undefined || v.gallery === undefined) return;
  if (!galleryExcludesCover(v.coverImage, v.gallery)) {
    ctx.addIssue({
      code: "custom",
      message: VENUE_IMAGE_MESSAGES.galleryHasCover,
      path: ["gallery"],
    });
  }
};

// Kiểm giờ đóng sau giờ mở, khung tối thiểu 1 giờ (BR-04). Chỉ chạy khi cả hai giờ đúng định dạng.
const checkOpeningHours = (
  v: { openTime?: unknown; closeTime?: unknown },
  ctx: z.RefinementCtx,
) => {
  if (typeof v.openTime !== "string" || typeof v.closeTime !== "string") return;
  if (!OPEN_TIME_PATTERN.test(v.openTime) || !CLOSE_TIME_PATTERN.test(v.closeTime)) return;
  const open = hhmmToMinutes(v.openTime);
  const close = hhmmToMinutes(v.closeTime);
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

// z.object bỏ trường lạ (isActive, id, createdAt...): trạng thái chỉ đổi qua route /status.
export const createVenueSchema = z
  .object(venueFields)
  .superRefine(checkOpeningHours)
  .superRefine(checkImages);

export const updateVenueSchema = z
  .object({
    ...venueFields,
    // Gửi lại với true sau khi nhận 409 HOURS_CONFLICT_BOOKINGS (BR-05)
    confirmOutsideHours: z.boolean({ error: VENUE_MESSAGES.confirmInvalid }).default(false),
  })
  .superRefine(checkOpeningHours)
  .superRefine(checkImages);

export const VENUE_STATUS_FILTERS = ["all", "active", "inactive"] as const;

// Query của GET /api/admin/venues (design 2.1). Giá trị đã ép kiểu nằm ở req.validated.query.
export const listVenuesQuery = z.object({
  // NFC + trim trước khi kiểm độ dài và tìm, để từ khoá gõ dạng NFD vẫn khớp tên đã lưu NFC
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

export type CreateVenueInput = z.infer<typeof createVenueSchema>;
export type UpdateVenueInput = z.infer<typeof updateVenueSchema>;
export type ListVenuesQuery = z.infer<typeof listVenuesQuery>;
