import { MediaPurpose, MediaStatus } from "../generated/prisma/enums";
import { mediaDisplayUrl } from "./media/mediaDisplayUrl";
import { prisma } from "./prisma";
import { type VenueImageRef, parseVenueImageRefs } from "./venueImages";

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
