import { Prisma } from "../../generated/prisma/client";
import { MediaPurpose, MediaStatus } from "../../generated/prisma/enums";
import { badRequest, demoAccountReadonly } from "../../lib/errors";
import {
  VENUE_IMAGE_MESSAGES,
  type VenueImageInput,
  type VenueImageRef,
  galleryExcludesCover,
  parseVenueImageRefs,
  refToStored,
} from "../../lib/venueImages";
import { MEDIA_MESSAGES } from "../media/media.messages";

// Gắn / gỡ ảnh tải lên khi lưu cụm sân (media-upload design 2.4, sơ đồ 2.8). Chạy TRONG transaction
// của createVenue / updateVenue: PUT đã giữ khoá dòng `venues`; ở đây khoá tiếp các dòng `media_assets`
// theo id TĂNG DẦN (thứ tự khoá cố định venues → media_assets, không vòng chờ; job dọn chỉ khoá
// media_assets). Sai điều kiện nào → 400 và rollback cả lần lưu.

type Entry = {
  ref: VenueImageRef;
  slot: "coverImage" | "gallery";
  // Ảnh do client gửi trong lần lưu này (cần kiểm quyền gắn) hay đang lưu sẵn (chỉ giữ)
  fromInput: boolean;
  hasAlt: boolean;
  alt: string | null;
};

type LockedAsset = {
  id: number;
  purpose: string;
  status: string;
  ownerId: number | null;
  uploadedById: number;
  attachedAt: Date | null;
  alt: string | null;
};

export type ImageColumns = { coverImage?: string | null; gallery?: string[] };

type Stored = { coverImage: string | null; gallery: unknown };
type ImageInput = {
  coverImage?: VenueImageInput | null | undefined;
  gallery?: VenueImageInput[] | undefined;
};

const toEntry = (value: VenueImageInput, slot: Entry["slot"]): Entry =>
  typeof value === "string"
    ? { ref: { kind: "library", key: value }, slot, fromInput: true, hasAlt: false, alt: null }
    : {
        ref: { kind: "media", id: value.mediaId },
        slot,
        fromInput: true,
        hasAlt: value.alt !== undefined,
        alt: value.alt ?? null,
      };

const carried = (ref: VenueImageRef, slot: Entry["slot"]): Entry => ({
  ref,
  slot,
  fromInput: false,
  hasAlt: false,
  alt: null,
});

const mediaId = (e: Entry): number | null => (e.ref.kind === "media" ? e.ref.id : null);

// Chữ ký các ảnh TẢI LÊN của một cụm (bỏ ảnh mẫu): vai trò (bìa / bộ ảnh), id, alt, theo thứ tự hiển thị.
// Hai chữ ký khác nhau = lần lưu này đụng tới ảnh tải lên (gỡ, thêm, đổi thứ tự, đổi alt, đổi bìa).
const uploadedSignature = (
  items: { slot: Entry["slot"]; id: number | null; alt: string | null }[],
) => JSON.stringify(items.filter((i) => i.id !== null).map((i) => [i.slot, i.id, i.alt]));

type SignatureItem = { slot: Entry["slot"]; id: number | null; alt: string | null };

// Chữ ký ảnh tải lên đang lưu: chỉ tính ảnh còn ATTACHED đúng cụm này (ảnh hỏng đọc ra cũng không hiện)
const uploadedSignatureBefore = (
  storedRefs: { cover: VenueImageRef | null; gallery: VenueImageRef[] },
  byId: Map<number, LockedAsset>,
  venueId: number,
): string =>
  uploadedSignature(
    [
      { slot: "coverImage" as const, ref: storedRefs.cover },
      ...storedRefs.gallery.map((ref) => ({ slot: "gallery" as const, ref })),
    ].map(({ slot, ref }): SignatureItem => {
      const a = ref?.kind === "media" ? byId.get(ref.id) : undefined;
      const ok = a !== undefined && a.status === MediaStatus.ATTACHED && a.ownerId === venueId;
      return { slot, id: ok ? a.id : null, alt: ok ? a.alt : null };
    }),
  );

// Chữ ký ảnh tải lên sẽ lưu: alt lấy từ input nếu có gửi, không thì giữ alt đang lưu
const uploadedSignatureAfter = (finals: (Entry | null)[], byId: Map<number, LockedAsset>): string =>
  uploadedSignature(
    finals.map((e): SignatureItem => {
      const id = e ? mediaId(e) : null;
      const a = id === null ? undefined : byId.get(id);
      return {
        slot: e?.slot ?? "gallery",
        id,
        alt: e && id !== null ? (e.hasAlt ? e.alt : (a?.alt ?? null)) : null,
      };
    }),
  );

// Id ảnh tải lên do client gửi trong lần lưu này (không tính ảnh mẫu)
export const inputMediaIds = (input: ImageInput): number[] =>
  [input.coverImage, ...(input.gallery ?? [])].flatMap((v) =>
    v !== null && v !== undefined && typeof v !== "string" ? [v.mediaId] : [],
  );

export const applyVenueImages = async (
  tx: Prisma.TransactionClient,
  venueId: number,
  userId: number,
  input: ImageInput,
  stored: Stored,
  isDemo: boolean,
): Promise<ImageColumns> => {
  if (input.coverImage === undefined && input.gallery === undefined) return {};

  const storedRefs = parseVenueImageRefs(stored);
  const storedMediaIds = [storedRefs.cover, ...storedRefs.gallery].flatMap((r) =>
    r?.kind === "media" ? [r.id] : [],
  );
  // Demo gửi ảnh tải lên mới (không có trong ảnh đang lưu) → 403 ngay, trước mọi kiểm 400 và khoá,
  // để demo không phân biệt được ảnh hợp lệ / không hợp lệ
  if (isDemo && inputMediaIds(input).some((id) => !storedMediaIds.includes(id))) {
    throw demoAccountReadonly(MEDIA_MESSAGES.demoReadonly);
  }
  const coverEntry: Entry | null =
    input.coverImage !== undefined
      ? input.coverImage === null
        ? null
        : toEntry(input.coverImage, "coverImage")
      : storedRefs.cover
        ? carried(storedRefs.cover, "coverImage")
        : null;
  const galleryEntries: Entry[] =
    input.gallery !== undefined
      ? input.gallery.map((g) => toEntry(g, "gallery"))
      : storedRefs.gallery.map((r) => carried(r, "gallery"));

  // PUT chỉ gửi bìa hoặc chỉ gửi bộ ảnh: kiểm "bộ ảnh không chứa ảnh bìa" với giá trị sẽ lưu
  if (
    coverEntry &&
    !galleryExcludesCover(
      refToStored(coverEntry.ref),
      galleryEntries.map((e) => refToStored(e.ref)),
    )
  ) {
    throw badRequest("Dữ liệu không hợp lệ", [
      { field: "gallery", message: VENUE_IMAGE_MESSAGES.galleryHasCover },
    ]);
  }

  const entries = [coverEntry, ...galleryEntries].filter((e): e is Entry => e !== null);
  const lockIds = [
    ...new Set([...entries.flatMap((e) => mediaId(e) ?? []), ...storedMediaIds]),
  ].sort((a, b) => a - b);

  const finalColumns = (list: { cover: Entry | null; gallery: Entry[] }): ImageColumns => ({
    coverImage: list.cover ? refToStored(list.cover.ref) : null,
    gallery: list.gallery.map((e) => refToStored(e.ref)),
  });
  if (lockIds.length === 0) {
    return {
      ...(input.coverImage !== undefined && {
        coverImage: coverEntry ? refToStored(coverEntry.ref) : null,
      }),
      ...(input.gallery !== undefined && {
        gallery: galleryEntries.map((e) => refToStored(e.ref)),
      }),
    };
  }

  const locked = await tx.$queryRaw<LockedAsset[]>`
    SELECT id, purpose, status, owner_id AS ownerId, uploaded_by_id AS uploadedById,
      attached_at AS attachedAt, alt
    FROM media_assets WHERE id IN (${Prisma.join(lockIds)}) ORDER BY id FOR UPDATE`;
  const byId = new Map(locked.map((a) => [a.id, a]));

  const attachable = (a: LockedAsset | undefined): a is LockedAsset => {
    if (!a || a.purpose !== MediaPurpose.VENUE_PHOTO) return false;
    if (a.status === MediaStatus.PENDING) return a.uploadedById === userId;
    // ATTACHED giữ nguyên; DETACHED hoàn tác trong 24 giờ: chỉ về đúng cụm cũ
    return (
      (a.status === MediaStatus.ATTACHED || a.status === MediaStatus.DETACHED) &&
      a.ownerId === venueId
    );
  };

  // Ảnh client gửi mà không gắn được → 400; ảnh đang lưu sẵn mà không còn hợp lệ → bỏ lặng lẽ
  // (đọc cũng không hiện ảnh đó) và ghi lại cột cho sạch
  const details: { field: string; message: string }[] = [];
  let dropped = false;
  const keep = (e: Entry): boolean => {
    const id = mediaId(e);
    if (id === null) return true;
    const asset = byId.get(id);
    if (e.fromInput) {
      if (!attachable(asset)) {
        details.push({ field: e.slot, message: VENUE_IMAGE_MESSAGES.mediaInvalid });
        return false;
      }
      return true;
    }
    if (asset?.status === MediaStatus.ATTACHED && asset.ownerId === venueId) return true;
    dropped = true;
    return false;
  };
  const finalCover = coverEntry && keep(coverEntry) ? coverEntry : null;
  const finalGallery = galleryEntries.filter(keep);
  if (details.length > 0) throw badRequest("Dữ liệu không hợp lệ", details);

  // Tài khoản demo (M-1): đổi ảnh mẫu thoải mái, nhưng KHÔNG được đụng ảnh tải lên. So ảnh tải lên
  // trước / sau. Ném TRƯỚC mọi câu ghi; cả transaction rollback. Cờ demo do service lấy trước transaction.
  if (
    isDemo &&
    uploadedSignatureBefore(storedRefs, byId, venueId) !==
      uploadedSignatureAfter([finalCover, ...finalGallery], byId)
  ) {
    throw demoAccountReadonly(MEDIA_MESSAGES.demoReadonly);
  }

  const finalIds = new Set(
    [finalCover, ...finalGallery].flatMap((e) => (e ? (mediaId(e) ?? []) : [])),
  );

  // Ảnh đang gắn vào cụm này mà không còn trong danh sách mới → DETACHED (giữ 24 giờ rồi job dọn)
  const toDetach = storedMediaIds.filter((id) => {
    const a = byId.get(id);
    return !finalIds.has(id) && a?.status === MediaStatus.ATTACHED && a.ownerId === venueId;
  });
  if (toDetach.length > 0) {
    await tx.$executeRaw`
      UPDATE media_assets SET status = 'DETACHED', detached_at = UTC_TIMESTAMP(3),
        updated_at = UTC_TIMESTAMP(3)
      WHERE id IN (${Prisma.join(toDetach)}) AND status = 'ATTACHED' AND owner_id = ${venueId}`;
  }

  for (const entry of [finalCover, ...finalGallery]) {
    const id = entry ? mediaId(entry) : null;
    if (!entry || id === null) continue;
    const asset = byId.get(id);
    if (!asset) continue;
    const alt = entry.hasAlt ? Prisma.sql`${entry.alt}` : Prisma.sql`alt`;
    if (asset.status === MediaStatus.ATTACHED) {
      if (entry.hasAlt) {
        await tx.$executeRaw`
          UPDATE media_assets SET alt = ${entry.alt}, updated_at = UTC_TIMESTAMP(3) WHERE id = ${id}`;
      }
      continue;
    }
    await tx.$executeRaw`
      UPDATE media_assets SET status = 'ATTACHED', owner_id = ${venueId},
        attached_at = COALESCE(attached_at, UTC_TIMESTAMP(3)), detached_at = NULL,
        alt = ${alt}, updated_at = UTC_TIMESTAMP(3)
      WHERE id = ${id}`;
  }

  const final = finalColumns({ cover: finalCover, gallery: finalGallery });
  return {
    ...((input.coverImage !== undefined || dropped) && { coverImage: final.coverImage ?? null }),
    ...((input.gallery !== undefined || dropped) && { gallery: final.gallery ?? [] }),
  };
};
