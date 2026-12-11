import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import { resolveApiUrl } from "@/lib/env-config";
import { browserProxyHeaders, internalApiHeaders } from "@/lib/internal-api";
import { isVenueSlug } from "@/lib/validation/venue-rules";
import { buildVenueSearch, PAGE_SIZE, type VenueSearch } from "./search-params";
import type {
  PublicSport,
  PublicVenue,
  PublicVenueCard,
  SitemapVenue,
  VenueListResponse,
} from "./types";

// Lấy dữ liệu tra cứu công khai trên server Next (design venue-browse 4.1, ADR-0006).
// - Trang ISR (/venues/[slug]) và sitemap KHÔNG được gọi headers(): `forwardClientIp: false` thì không
//   đọc header request, chỉ gửi khoá nội bộ → API đếm vào hạn mức "internal-render".
// - Trang động (/venues) gửi kèm IP người dùng để API đếm rate limit đúng người (CAO-1).

export type PublicApiOptions = {
  /** Số giây giữ trong data cache của Next; `false` = không cache (no-store). */
  revalidate: number | false;
  forwardClientIp: boolean;
  /** Tag của data cache (chỉ khi có revalidate), để sau này revalidateTag khi Quản lý sửa cụm. */
  tags?: string[];
  /** Huỷ request khi quá hạn (vd `AbortSignal.timeout(3000)`); lỗi huỷ được ném thành ApiError mạng. */
  signal?: AbortSignal;
};

type ErrorBody = { error?: { code?: unknown; message?: unknown } };

/**
 * GET tới API. 404 → null. Lỗi khác (4xx, 5xx, mạng, body sai) → ném ApiError để error.tsx / khối
 * lỗi của từng vùng bắt. Đọc API_URL lúc gọi (không lúc build).
 */
export async function publicApiGet<T>(path: string, options: PublicApiOptions): Promise<T | null> {
  // Trang động (request của trình duyệt): khoá + IP, không biết IP thì không gửi khoá (TH-1).
  // Trang ISR / sitemap (render server, không đọc headers()): chỉ khoá → hạn mức internal-render.
  const internal = options.forwardClientIp
    ? browserProxyHeaders(await headers())
    : internalApiHeaders(new Headers());
  const init: RequestInit & { next?: { revalidate: number; tags?: string[] } } = {
    headers: { accept: "application/json", ...internal },
    ...(options.signal && { signal: options.signal }),
    ...(options.revalidate === false
      ? { cache: "no-store" }
      : { next: { revalidate: options.revalidate, ...(options.tags && { tags: options.tags }) } }),
  };

  let response: Response;
  try {
    response = await fetch(`${resolveApiUrl(process.env)}${path}`, init);
  } catch {
    throw new ApiError(0, NETWORK_ERROR, "Không kết nối được tới máy chủ");
  }
  if (response.status === 404) return null;

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(response.status, INVALID_RESPONSE, "Máy chủ trả về phản hồi không hợp lệ");
  }
  if (!response.ok) {
    const error = (body as ErrorBody | null)?.error;
    const code = typeof error?.code === "string" ? error.code : INVALID_RESPONSE;
    const message = typeof error?.message === "string" ? error.message : "Lỗi từ máy chủ";
    throw new ApiError(response.status, code, message);
  }
  return body as T;
}

type DataBody<T> = { data: T };

const dataOf = <T>(body: DataBody<T> | null, path: string): T => {
  if (!body) throw new ApiError(404, "NOT_FOUND", `Không có dữ liệu tại ${path}`);
  return body.data;
};

/** Môn có sân nhận đặt (ô chọn môn). Cache 5 phút, không gửi IP. */
export async function getSports(): Promise<PublicSport[]> {
  const path = "/api/sports";
  return dataOf(
    await publicApiGet<DataBody<PublicSport[]>>(path, { revalidate: 300, forwardClientIp: false }),
    path,
  );
}

/** 6 cụm mới nhất cho trang chủ (TL-1). Cache 60 giây, không gửi IP. */
export async function getFeaturedVenues(): Promise<PublicVenueCard[]> {
  const path = "/api/venues?sort=newest&pageSize=6";
  return dataOf(
    await publicApiGet<DataBody<PublicVenueCard[]>>(path, {
      revalidate: 60,
      forwardClientIp: false,
    }),
    path,
  );
}

/**
 * Danh sách /venues theo bộ lọc đã lọc mềm. Không cache, gửi IP người dùng (trang đã động).
 * Bọc `cache` của React: generateMetadata (canonical cần meta.page) và page chỉ gọi API 1 lần.
 * Tham số là chuỗi query (React `cache` so sánh tham số theo giá trị nguyên thuỷ).
 */
const searchVenuesByQuery = cache(async (query: string): Promise<VenueListResponse> => {
  const path = `/api/venues?${query}`;
  const body = await publicApiGet<VenueListResponse>(path, {
    revalidate: false,
    forwardClientIp: true,
  });
  if (!body) throw new ApiError(404, "NOT_FOUND", "Không có dữ liệu danh sách cụm sân");
  return body;
});

/** Chuỗi query gửi API: luôn có page và pageSize. */
export const venueSearchApiQuery = (search: VenueSearch): string => {
  const params = new URLSearchParams(buildVenueSearch(search));
  params.set("page", String(search.page));
  params.set("pageSize", String(PAGE_SIZE));
  return params.toString();
};

export const searchVenues = (search: VenueSearch): Promise<VenueListResponse> =>
  searchVenuesByQuery(venueSearchApiQuery(search));

/**
 * Chi tiết cụm sân theo slug. Cache 5 phút (ISR), không gửi IP; bọc `cache` để generateMetadata +
 * page gọi API 1 lần. Không gọi API chi tiết khi (TB-1):
 * - slug sai định dạng (viết hoa, quá ngắn…) – proxy.ts đã chặn trước, đây là lớp thứ hai;
 * - slug không có trong danh sách cụm hiển thị (getSitemapVenues, cache 5 phút): slug bịa không làm
 *   mỗi lượt mở thành 1 request render tới API (hạn mức internal-render dùng chung, ADR-0006).
 *   Đánh đổi: cụm vừa tạo / vừa mở lại chỉ có trang sau tối đa 5 phút (design 5.1).
 * Danh sách lỗi → ném lỗi (error.tsx; ISR giữ bản cũ của trang đã cache), không gọi thêm API chi tiết.
 */
export const getVenue = cache(async (slug: string): Promise<PublicVenue | null> => {
  if (!isVenueSlug(slug)) return null;
  const listed = await getSitemapVenues();
  if (!listed.some((venue) => venue.slug === slug)) return null;
  const body = await publicApiGet<DataBody<PublicVenue>>(
    `/api/venues/${encodeURIComponent(slug)}`,
    { revalidate: 300, forwardClientIp: false },
  );
  return body?.data ?? null;
});

/** Tag data cache của danh sách cụm hiển thị (revalidateTag khi có cơ chế api → web, ADR-0006). */
export const VENUE_LIST_TAG = "public-venue-slugs";

/**
 * Slug + updatedAt của mọi cụm hiển thị: cho sitemap và danh sách slug được phép của getVenue (TB-1).
 * Cache 5 phút (bằng ISR của trang chi tiết), không gửi IP; bọc `cache` để mỗi lượt render gọi 1 lần.
 */
export const getSitemapVenues = cache(async (): Promise<SitemapVenue[]> => {
  const path = "/api/sitemap/venues";
  return dataOf(
    await publicApiGet<DataBody<SitemapVenue[]>>(path, {
      revalidate: 300,
      forwardClientIp: false,
      tags: [VENUE_LIST_TAG],
    }),
    path,
  );
});
