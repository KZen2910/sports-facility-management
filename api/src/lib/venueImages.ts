import { z } from "zod";

import { toNfc } from "./zodText";
import { prisma } from "./prisma";
import { MediaPurpose, MediaStatus } from "../generated/prisma/enums";
import { mediaDisplayUrl } from "./media/mediaDisplayUrl";

// Ảnh cụm sân. Hai nguồn dùng chung chỗ lưu (media-upload design 2.1, ADR-0028):
//   - thư viện cố định 15 ảnh (ui-polish design-api.md): lưu KEY ("football-1"), file ở
//     web/public/venues/<key>.webp;
//   - ảnh tải lên (bảng media_assets): lưu "m:<id>" trong CÙNG cột; API trả object có URL hiển thị.
// DB không bao giờ lưu URL. Request chỉ nhận key thư viện hoặc { mediaId } do server cấp, không nhận URL.

export const VENUE_IMAGE_SPORTS = ["football", "pickleball", "badminton"] as const;
export type VenueImageSport = (typeof VENUE_IMAGE_SPORTS)[number];

const IMAGES_PER_SPORT = 5;

export const VENUE_IMAGE_KEYS = VENUE_IMAGE_SPORTS.flatMap((sport) =>
  Array.from({ length: IMAGES_PER_SPORT }, (_, i) => `${sport}-${i + 1}`),
) as readonly string[];

export const MAX_GALLERY_IMAGES = 4;

export const VENUE_IMAGE_MESSAGES = {
  coverInvalid: "Ảnh bìa không có trong thư viện ảnh",
  galleryInvalid: "Bộ ảnh phải là danh sách ảnh trong thư viện",
  galleryItemInvalid: "Ảnh không có trong thư viện ảnh",
  tooMany: `Cụm sân tối đa 1 ảnh bìa và ${MAX_GALLERY_IMAGES} ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước`,
  galleryDuplicate: "Bộ ảnh có ảnh bị trùng",
  galleryHasCover: "Bộ ảnh không được chứa ảnh bìa",
  mediaInvalid: "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại",
  altLength: "Mô tả ảnh tối đa 150 ký tự",
} as const;

export const MAX_ALT_LENGTH = 150;

const KEY_SET = new Set<string>(VENUE_IMAGE_KEYS);

export const isVenueImageKey = (value: unknown): value is string =>
  typeof value === "string" && KEY_SET.has(value);

// Ảnh gửi lên: key thư viện (chuỗi) hoặc ảnh tải lên { mediaId, alt? }. `alt` thiếu = giữ nguyên alt
// đang lưu; null / rỗng = xoá alt. Không bao giờ nhận URL (.strict()).
export type VenueImageInput = string | { mediaId: number; alt?: string | null | undefined };

const uploadedInputSchema = z
  .object({
    mediaId: z
      .number({ error: VENUE_IMAGE_MESSAGES.mediaInvalid })
      .int(VENUE_IMAGE_MESSAGES.mediaInvalid)
      .positive(VENUE_IMAGE_MESSAGES.mediaInvalid),
    alt: z
      .string({ error: VENUE_IMAGE_MESSAGES.altLength })
      .nullable()
      .transform((v) => {
        if (v === null) return null;
        const text = toNfc(v);
        return text === "" ? null : text;
      })
      .pipe(z.string().max(MAX_ALT_LENGTH, VENUE_IMAGE_MESSAGES.altLength).nullable())
      .optional(),
  })
  .strict();

// z.unknown + transform thay cho z.union: giữ ĐÚNG một câu lỗi cho từng loại sai (đã có test từ ui-polish)
const imageInput = (invalidMessage: string) =>
  z.unknown().transform((value, ctx): VenueImageInput => {
    if (typeof value === "string" && KEY_SET.has(value)) return value;
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      "mediaId" in value
    ) {
      const parsed = uploadedInputSchema.safeParse(value);
      if (parsed.success) return parsed.data;
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: "custom",
          message:
            issue.code === "unrecognized_keys" ? VENUE_IMAGE_MESSAGES.mediaInvalid : issue.message,
        });
      }
      return z.NEVER;
    }
    ctx.addIssue({ code: "custom", message: invalidMessage });
    return z.NEVER;
  });

// Danh tính để so trùng / kiểm "bộ ảnh chứa ảnh bìa": key thư viện hoặc "m:<id>"
export const imageIdentity = (v: VenueImageInput): string =>
  typeof v === "string" ? v : `m:${v.mediaId}`;

// Ảnh bìa: ảnh mẫu, ảnh tải lên hoặc null (bỏ ảnh). Thiếu trường xử lý ở schema dùng nó.
export const coverImageSchema = imageInput(VENUE_IMAGE_MESSAGES.coverInvalid).nullable();

// Bộ ảnh: mảng ảnh mẫu / ảnh tải lên, tối đa 4, không trùng; thứ tự trong mảng là thứ tự hiển thị.
// [] = bỏ hết.
export const gallerySchema = z
  .array(imageInput(VENUE_IMAGE_MESSAGES.galleryItemInvalid), {
    error: VENUE_IMAGE_MESSAGES.galleryInvalid,
  })
  // pipe: sai kiểu (chuỗi "football-1") dừng ở câu "phải là danh sách", không báo thêm độ dài
  .pipe(
    z
      .array(z.custom<VenueImageInput>())
      .max(MAX_GALLERY_IMAGES, VENUE_IMAGE_MESSAGES.tooMany)
      .refine(
        (v) => new Set(v.map(imageIdentity)).size === v.length,
        VENUE_IMAGE_MESSAGES.galleryDuplicate,
      ),
  );

// Bộ ảnh không chứa ảnh bìa (so theo danh tính). Trả true khi hợp lệ.
export const galleryExcludesCover = (
  cover: VenueImageInput | null | undefined,
  gallery: readonly VenueImageInput[],
) => !cover || !gallery.some((g) => imageIdentity(g) === imageIdentity(cover));

// Đọc cột JSON `gallery` an toàn: chỉ giữ key còn trong thư viện (dữ liệu cũ / sửa tay trong DB
// không làm hỏng response), luôn trả mảng. Nhận cả chuỗi JSON (cột JSON đọc qua $queryRaw).
export const readGallery = (value: unknown): string[] => {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.filter(isVenueImageKey))].slice(0, MAX_GALLERY_IMAGES);
};

// Đọc cột `cover_image`: key không còn trong thư viện → null.
export const readCoverImage = (value: string | null): string | null =>
  isVenueImageKey(value) ? value : null;

// Đọc cột thành tham chiếu có kiểu (design 2.5): chỉ key thư viện hợp lệ và "m:<id>" đúng dạng, bỏ thứ
// lạ, tối đa 4, không trùng, bỏ ảnh bìa khỏi bộ ảnh. Thuần, không truy vấn.
export type VenueImageRef = { kind: "library"; key: string } | { kind: "media"; id: number };

const MEDIA_REF_PATTERN = /^m:([1-9]\d{0,9})$/;

export const parseImageRef = (value: unknown): VenueImageRef | null => {
  if (typeof value !== "string") return null;
  if (KEY_SET.has(value)) return { kind: "library", key: value };
  const match = MEDIA_REF_PATTERN.exec(value);
  const id = match?.[1] === undefined ? NaN : Number(match[1]);
  return Number.isSafeInteger(id) && id <= 2_147_483_647 ? { kind: "media", id } : null;
};

export const refToStored = (ref: VenueImageRef): string =>
  ref.kind === "library" ? ref.key : `m:${ref.id}`;

const parseJsonArray = (value: unknown): unknown[] => {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed) ? parsed : [];
};

export const parseVenueImageRefs = (row: {
  coverImage: string | null;
  gallery: unknown;
}): { cover: VenueImageRef | null; gallery: VenueImageRef[] } => {
  const cover = parseImageRef(row.coverImage);
  const seen = new Set<string>();
  const gallery: VenueImageRef[] = [];
  for (const raw of parseJsonArray(row.gallery)) {
    const ref = parseImageRef(raw);
    if (!ref) continue;
    const stored = refToStored(ref);
    if (seen.has(stored)) continue;
    seen.add(stored);
    gallery.push(ref);
  }
  const coverStored = cover ? refToStored(cover) : null;
  return {
    cover,
    gallery: gallery.slice(0, MAX_GALLERY_IMAGES).filter((r) => refToStored(r) !== coverStored),
  };
};

// ----- Đọc: ghép với media_assets -----

// Ảnh tải lên trong response: chỉ các trường công khai, KHÔNG có storage_key, provider, owner, status
export type UploadedVenueImage = {
  mediaId: number;
  url: string;
  width: number;
  height: number;
  alt: string | null;
};
export type VenueImageOut = string | UploadedVenueImage;
export type VenueImages = { coverImage: VenueImageOut | null; gallery: VenueImageOut[] };

type ImageRow = { id: number; coverImage: string | null; gallery: unknown };

// MỘT câu SELECT cho cả danh sách (không N+1), chỉ khi có ít nhất một "m:<id>". Ảnh phải ATTACHED
// VÀ thuộc đúng cụm này; còn lại (không tồn tại, đã gỡ, đang xoá, của cụm khác) → bỏ (AC-03.4): ảnh
// bìa → null, ảnh bộ ảnh → bỏ khỏi lưới. URL dựng từ cột `url` nên không cần ImageStorage (BR-09).
export const resolveVenueImages = async (
  rows: readonly ImageRow[],
): Promise<Map<number, VenueImages>> => {
  const parsed = rows.map((row) => ({ row, ...parseVenueImageRefs(row) }));
  const ids = new Set<number>();
  for (const p of parsed) {
    for (const ref of [p.cover, ...p.gallery]) if (ref?.kind === "media") ids.add(ref.id);
  }
  const assets =
    ids.size === 0
      ? []
      : await prisma.mediaAsset.findMany({
          where: {
            id: { in: [...ids] },
            purpose: MediaPurpose.VENUE_PHOTO,
            status: MediaStatus.ATTACHED,
          },
          select: { id: true, ownerId: true, url: true, width: true, height: true, alt: true },
        });
  const byId = new Map(assets.map((a) => [a.id, a]));

  const out = new Map<number, VenueImages>();
  for (const { row, cover, gallery } of parsed) {
    const resolve = (ref: VenueImageRef | null): VenueImageOut | null => {
      if (!ref) return null;
      if (ref.kind === "library") return ref.key;
      const asset = byId.get(ref.id);
      if (!asset || asset.ownerId !== row.id) return null;
      return {
        mediaId: asset.id,
        url: mediaDisplayUrl(asset.url),
        width: asset.width,
        height: asset.height,
        alt: asset.alt,
      };
    };
    out.set(row.id, {
      coverImage: resolve(cover),
      gallery: gallery.map(resolve).filter((v): v is VenueImageOut => v !== null),
    });
  }
  return out;
};

export const emptyVenueImages = (): VenueImages => ({ coverImage: null, gallery: [] });

// Chỉ ảnh thư viện (dữ liệu cũ, không truy vấn): giữ cho test cũ và nơi không cần ảnh tải lên
export const toVenueImages = (row: {
  coverImage: string | null;
  gallery: unknown;
}): { coverImage: string | null; gallery: string[] } => {
  const coverImage = readCoverImage(row.coverImage);
  return {
    coverImage,
    gallery: readGallery(row.gallery).filter((k) => k !== coverImage),
  };
};
