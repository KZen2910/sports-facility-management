import { expect, type APIRequestContext, type Page, type Route } from "@playwright/test";

// Hỗ trợ E2E tải ảnh cụm sân (media-upload). CI KHÔNG có khoá Cloudinary: API thật trả
// `uploadEnabled: false` (reason DISABLED). Luồng tải lên được giả lập bằng page.route cho
// GET /api/admin/media/status và POST /api/admin/media/venue-photos; PUT / POST cụm sân có ảnh tải lên
// cũng được chặn (API thật sẽ từ chối mediaId không tồn tại). Luồng Cloudinary thật chỉ thử tay (TQ-6).

type Data<T> = { data: T };

export type MediaVenue = { id: number; slug: string; name: string };

/** Ảnh PNG 1×1 hợp lệ, đủ cho xem trước ở trình duyệt (server đã giả lập nên không kiểm kích thước). */
export const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export const png = (name: string) => ({ name, mimeType: "image/png", buffer: PNG_1X1 });

export const LIMIT_MESSAGE =
  "Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước";

export const STATUS_URL = "**/api/admin/media/status";
export const UPLOAD_URL = "**/api/admin/media/venue-photos";

const LIMITS = {
  maxBytes: 5242880,
  minWidth: 800,
  minHeight: 500,
  maxSide: 6000,
  accept: ["image/jpeg", "image/png", "image/webp"],
};

/** Giả lập GET /status: bật tải ảnh, hoặc khoá theo `reason`. */
export async function mockMediaStatus(
  page: Page,
  reason: null | "DISABLED" | "DEMO_READONLY" = null,
): Promise<void> {
  await page.route(STATUS_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      json: { data: { uploadEnabled: reason === null, reason, limits: LIMITS } },
    }),
  );
}

export const uploadOk = (route: Route, mediaId: number) =>
  route.fulfill({
    status: 201,
    contentType: "application/json",
    json: {
      data: {
        mediaId,
        url: `https://res.cloudinary.com/e2e-cloud/image/upload/c_fill,g_center,ar_16:10,w_1600/sfm/e2e/${mediaId}.webp`,
        width: 1600,
        height: 1000,
        bytes: 1234,
        format: "webp",
      },
    },
  });

export const uploadError = (route: Route, status: number, code: string) =>
  route.fulfill({
    status,
    contentType: "application/json",
    json: { error: { code, message: "technical" } },
  });

/** Dựng cụm riêng cho từng test (tên + slug ngẫu nhiên) với ảnh mẫu cho trước. */
export async function createMediaVenue(
  admin: APIRequestContext,
  images: { coverImage?: string | null; gallery?: string[] } = {},
): Promise<MediaVenue> {
  const suffix = Math.random().toString(36).slice(2, 8);
  const name = `zz E2E Ảnh ${suffix}`;
  const slug = `e2e-anh-${suffix}`;
  const res = await admin.post("/api/admin/venues", {
    data: {
      name,
      slug,
      address: "1 Đường Thử Nghiệm",
      description: null,
      openTime: "06:00",
      closeTime: "23:00",
      coverImage: images.coverImage ?? null,
      gallery: images.gallery ?? [],
    },
  });
  expect(res.status(), "POST /api/admin/venues").toBe(201);
  const { id } = ((await res.json()) as Data<{ id: number }>).data;
  return { id, slug, name };
}

export async function deactivateVenue(admin: APIRequestContext, id: number): Promise<void> {
  await admin.patch(`/api/admin/venues/${id}/status`, { data: { isActive: false } });
}

export async function openVenueForm(page: Page, venue: MediaVenue): Promise<void> {
  await page.goto(`/admin/venues/${venue.id}`);
  await expect(page.getByLabel("Tên cụm sân")).toHaveValue(venue.name);
}

export const photoList = (page: Page) => page.getByRole("list", { name: "Danh sách ảnh cụm sân" });
export const photoTiles = (page: Page) => photoList(page).getByRole("listitem");
export const dropzoneInput = (page: Page) => page.locator("#venue-media-input");
export const saveButton = (page: Page) => page.getByRole("button", { name: /^(Lưu|Đang lưu)/ });

/** Hàm nối tiếp: ghi lại số request tải ảnh chạy chồng nhau (phải luôn ≤ 1). */
export function trackConcurrency() {
  const state = { active: 0, max: 0, calls: 0 };
  return {
    state,
    enter() {
      state.active += 1;
      state.calls += 1;
      state.max = Math.max(state.max, state.active);
    },
    leave() {
      state.active -= 1;
    },
  };
}

/** Thứ tự ảnh của cụm theo API công khai (key ảnh mẫu, hoặc `m:<id>` cho ảnh tải lên). */
export async function publicImageOrder(
  request: APIRequestContext,
  slug: string,
): Promise<{ cover: string | null; gallery: string[] }> {
  const res = await request.get(`/api/venues/${slug}`);
  expect(res.status()).toBe(200);
  const { data } = (await res.json()) as Data<{
    coverImage: string | { mediaId: number } | null;
    gallery: Array<string | { mediaId: number }>;
  }>;
  const key = (v: string | { mediaId: number }) => (typeof v === "string" ? v : `m:${v.mediaId}`);
  return {
    cover: data.coverImage === null ? null : key(data.coverImage),
    gallery: data.gallery.map(key),
  };
}
