import { ApiError, isApiError } from "@/lib/api";
import { VENUE_IMAGE_MESSAGES, type VenueImageInput } from "@/lib/validation/venues";
import {
  MAX_GALLERY_IMAGES,
  type UploadedVenueImage,
  type VenueImageRef,
  type VenueImages,
} from "@/lib/venue-images";

// Danh sách ảnh trong form cụm sân (media-upload design 4.2): MỘT danh sách chung gồm ảnh bìa (tối đa 1)
// và bộ ảnh (tối đa 4, thứ tự hiển thị), trộn ảnh mẫu và ảnh tải lên. Toàn hàm thuần, không đụng DOM /
// mạng (xem trước và mã ô nhận qua tham số) nên test được; hook use-image-upload lo việc gửi file.

/** 1 ảnh bìa + 4 ảnh trong bộ ảnh (BR-01). */
export const MAX_IMAGES = 1 + MAX_GALLERY_IMAGES;

export const IMAGE_LIMIT_MESSAGE = VENUE_IMAGE_MESSAGES.tooMany;
export const COVER_DROPPED_MESSAGE = `Ảnh bìa cũ đã được gỡ vì bộ ảnh đã đủ ${MAX_GALLERY_IMAGES} ảnh`;

export type LibraryItem = { uid: string; source: "library"; key: string };

export type UploadItem = {
  uid: string;
  source: "upload";
  /** uploading gồm cả file đang chờ trong hàng đợi (progress 0). */
  status: "uploading" | "error" | "done";
  /** 0–100. */
  progress: number;
  fileName: string;
  /** Có khi `done`. */
  mediaId?: number;
  /** URL Cloudinary từ server (khi `done`). */
  url?: string;
  /** URL xem trước tức thì (blob:) trong lúc tải; thu hồi khi xong / gỡ. */
  previewUrl?: string;
  /** Mô tả ảnh do Quản lý nhập; trống → web tự sinh khi hiển thị (BR-07). */
  alt: string;
  errorCode?: string;
};

export type ImageItem = LibraryItem | UploadItem;
export type ImageListState = { cover: ImageItem | null; gallery: ImageItem[] };

export const EMPTY_IMAGE_LIST: ImageListState = { cover: null, gallery: [] };

export const isUploadItem = (item: ImageItem): item is UploadItem => item.source === "upload";

/** Mọi ảnh theo thứ tự hiển thị: ảnh bìa trước, rồi bộ ảnh. */
export const orderedItems = (state: ImageListState): ImageItem[] =>
  state.cover ? [state.cover, ...state.gallery] : [...state.gallery];

export const countImages = (state: ImageListState): number => orderedItems(state).length;
export const freeSlots = (state: ImageListState): number => MAX_IMAGES - countImages(state);

// Chỗ trống tiếp theo: cuối bộ ảnh; bộ ảnh đủ 4 mà chưa có ảnh bìa thì thành ảnh bìa (TQ-3).
function place(state: ImageListState, item: ImageItem): ImageListState | null {
  if (state.gallery.length < MAX_GALLERY_IMAGES) {
    return { ...state, gallery: [...state.gallery, item] };
  }
  if (state.cover === null) return { ...state, cover: item };
  return null;
}

/** Dựng danh sách từ ảnh đã lưu của cụm (response API). Ảnh tải lên coi như đã xong. */
export function fromImages(images: VenueImages, makeUid: () => string): ImageListState {
  const toItem = (ref: VenueImageRef): ImageItem =>
    typeof ref === "string"
      ? { uid: makeUid(), source: "library", key: ref }
      : uploadedToItem(ref, makeUid());
  return {
    cover: images.coverImage === null ? null : toItem(images.coverImage),
    gallery: images.gallery.map(toItem),
  };
}

const uploadedToItem = (image: UploadedVenueImage, uid: string): UploadItem => ({
  uid,
  source: "upload",
  status: "done",
  progress: 100,
  fileName: "",
  mediaId: image.mediaId,
  url: image.url,
  alt: image.alt ?? "",
});

export type AddFilesResult = {
  state: ImageListState;
  /** File được nhận, theo thứ tự chọn; hook upload gửi nối tiếp. */
  accepted: { uid: string; file: File }[];
  rejected: File[];
  /** Câu báo cho người dùng (hết chỗ / file không được thêm); null nếu nhận hết. */
  message: string | null;
};

/**
 * Thêm file vừa chọn theo chỗ trống (AC-01.1, AC-01.5): nhận file đầu tiên trước, phần dư vào `rejected`.
 * `makePreview` tạo URL xem trước cho file ĐƯỢC NHẬN (tiêm vào để hàm giữ thuần).
 */
export function addFiles(
  state: ImageListState,
  files: readonly File[],
  { makeUid, makePreview }: { makeUid: () => string; makePreview?: (file: File) => string },
): AddFilesResult {
  const room = freeSlots(state);
  if (room <= 0) {
    return { state, accepted: [], rejected: [...files], message: IMAGE_LIMIT_MESSAGE };
  }
  let next = state;
  const accepted: AddFilesResult["accepted"] = [];
  for (const file of files.slice(0, room)) {
    const uid = makeUid();
    const item: UploadItem = {
      uid,
      source: "upload",
      status: "uploading",
      progress: 0,
      fileName: file.name,
      previewUrl: makePreview?.(file),
      alt: "",
    };
    const placed = place(next, item);
    if (!placed) break;
    next = placed;
    accepted.push({ uid, file });
  }
  const rejected = files.slice(accepted.length);
  return {
    state: next,
    accepted,
    rejected,
    message:
      rejected.length === 0
        ? null
        : `${rejected.length} ảnh không được thêm vì cụm đã đủ ${MAX_IMAGES} ảnh`,
  };
}

/** Thêm ảnh mẫu (AC-02.5): không thêm trùng, chung giới hạn 1 + 4 với ảnh tải lên. */
export function addLibrary(
  state: ImageListState,
  key: string,
  makeUid: () => string,
): { state: ImageListState; message: string | null } {
  const exists = orderedItems(state).some((item) => item.source === "library" && item.key === key);
  if (exists) return { state, message: null };
  const placed = place(state, { uid: makeUid(), source: "library", key });
  return placed ? { state: placed, message: null } : { state, message: IMAGE_LIMIT_MESSAGE };
}

/**
 * Đặt một ảnh trong bộ ảnh làm ảnh bìa (AC-02.3). Ảnh bìa cũ về ĐẦU bộ ảnh nếu còn chỗ, không thì bị gỡ
 * (`dropped`) kèm câu cảnh báo, hiện trước khi lưu.
 */
export function setCover(
  state: ImageListState,
  uid: string,
): { state: ImageListState; message: string | null; dropped: ImageItem | null } {
  const picked = state.gallery.find((item) => item.uid === uid);
  if (!picked) return { state, message: null, dropped: null };
  const rest = state.gallery.filter((item) => item.uid !== uid);
  const old = state.cover;
  if (old === null)
    return { state: { cover: picked, gallery: rest }, message: null, dropped: null };
  if (rest.length < MAX_GALLERY_IMAGES) {
    return { state: { cover: picked, gallery: [old, ...rest] }, message: null, dropped: null };
  }
  return {
    state: { cover: picked, gallery: rest },
    message: COVER_DROPPED_MESSAGE,
    dropped: old,
  };
}

/**
 * Gỡ một ảnh khỏi danh sách (AC-02.4). Gỡ ảnh bìa KHÔNG đôn ảnh khác lên. `removed` để nơi gọi huỷ
 * request đang tải và thu hồi xem trước.
 */
export function remove(
  state: ImageListState,
  uid: string,
): { state: ImageListState; removed: ImageItem | null } {
  if (state.cover?.uid === uid) {
    return { state: { ...state, cover: null }, removed: state.cover };
  }
  const removed = state.gallery.find((item) => item.uid === uid) ?? null;
  if (!removed) return { state, removed: null };
  return {
    state: { ...state, gallery: state.gallery.filter((item) => item.uid !== uid) },
    removed,
  };
}

/** Đổi chỗ một ảnh trong bộ ảnh (delta -1 = đưa lên, +1 = đưa xuống). Ở biên hoặc ảnh bìa: không đổi. */
export function move(state: ImageListState, uid: string, delta: -1 | 1): ImageListState {
  const from = state.gallery.findIndex((item) => item.uid === uid);
  return from < 0 ? state : reorder(state, from, from + delta);
}

/** Kéo ảnh ở vị trí `from` sang vị trí `to` trong bộ ảnh (chỉ số ngoài khoảng → không đổi). */
export function reorder(state: ImageListState, from: number, to: number): ImageListState {
  const { length } = state.gallery;
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < length;
  if (!valid(from) || !valid(to) || from === to) return state;
  const gallery = [...state.gallery];
  const [item] = gallery.splice(from, 1);
  gallery.splice(to, 0, item);
  return { ...state, gallery };
}

/** Sửa các trường của một ảnh tải lên (tiến độ, kết quả, lỗi, alt). Ảnh mẫu / không có uid: không đổi. */
export function patchUpload(
  state: ImageListState,
  uid: string,
  patch: Partial<Omit<UploadItem, "uid" | "source">>,
): ImageListState {
  const apply = (item: ImageItem): ImageItem =>
    item.uid === uid && item.source === "upload" ? { ...item, ...patch } : item;
  return {
    cover: state.cover ? apply(state.cover) : null,
    gallery: state.gallery.map(apply),
  };
}

/** Còn ảnh đang tải (kể cả đang chờ trong hàng đợi): khoá nút Lưu (AC-05.3). */
export const hasPending = (state: ImageListState): boolean =>
  orderedItems(state).some((item) => isUploadItem(item) && item.status === "uploading");

export const hasUploadError = (state: ImageListState): boolean =>
  orderedItems(state).some((item) => isUploadItem(item) && item.status === "error");

const toInput = (item: ImageItem): VenueImageInput | null => {
  if (item.source === "library") return item.key;
  if (item.status !== "done" || item.mediaId === undefined) return null;
  const alt = item.alt.trim();
  return { mediaId: item.mediaId, alt: alt === "" ? null : alt };
};

/** Dữ liệu gửi API của ảnh đã lưu trên cụm (giá trị mặc định của form, để so "đã sửa chưa"). */
export function imagesToPayload(images: VenueImages): ReturnType<typeof toPayload> {
  return toPayload(fromImages(images, () => ""));
}

/**
 * Dữ liệu gửi API: chỉ ảnh mẫu và ảnh tải lên đã xong; ảnh lỗi / đang tải bị bỏ (AC-05.3). Thứ tự giữ
 * nguyên. Ảnh bìa không gửi được → null.
 */
export function toPayload(state: ImageListState): {
  coverImage: VenueImageInput | null;
  gallery: VenueImageInput[];
} {
  return {
    coverImage: state.cover ? toInput(state.cover) : null,
    gallery: state.gallery.map(toInput).filter((input): input is VenueImageInput => input !== null),
  };
}

/**
 * 400 của API báo lỗi ảnh ở ô `coverImage`, `coverImage.<...>`, `gallery` (không chỉ số) hoặc
 * `gallery.<i>...`: gộp về ô `coverImage` / `gallery` để hiện dưới phần ảnh (toFormError chỉ nhận đúng
 * tên ô của form). Lỗi khác giữ nguyên.
 */
export function withImageFieldErrors(error: unknown): unknown {
  if (!isApiError(error) || !Array.isArray(error.details)) return error;
  const details = error.details.map((item: unknown) => {
    if (typeof item !== "object" || item === null) return item;
    const { field } = item as { field?: unknown };
    if (typeof field !== "string") return item;
    if (/^gallery(\.|$)/.test(field)) return { ...item, field: "gallery" };
    if (/^coverImage(\.|$)/.test(field)) return { ...item, field: "coverImage" };
    return item;
  });
  return new ApiError(error.status, error.code, error.message, details);
}
