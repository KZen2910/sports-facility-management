import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import { resolveApiUrl } from "@/lib/env-config";
import { internalApiHeaders } from "@/lib/internal-api";
import { SLUG_PATTERN } from "@/lib/validation/venues";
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
};

type ErrorBody = { error?: { code?: unknown; message?: unknown } };

/**
 * GET tới API. 404 → null. Lỗi khác (4xx, 5xx, mạng, body sai) → ném ApiError để error.tsx / khối
 * lỗi của từng vùng bắt. Đọc API_URL lúc gọi (không lúc build).
 */
export async function publicApiGet<T>(path: string, options: PublicApiOptions): Promise<T | null> {
  const source = options.forwardClientIp ? await headers() : new Headers();
  const init: RequestInit & { next?: { revalidate: number } } = {
    headers: { accept: "application/json", ...internalApiHeaders(source) },
    ...(options.revalidate === false
      ? { cache: "no-store" }
      : { next: { revalidate: options.revalidate } }),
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

const isSlug = (slug: string) => slug.length >= 3 && slug.length <= 100 && SLUG_PATTERN.test(slug);

/**
 * Chi tiết cụm sân theo slug. Slug sai định dạng (viết hoa, quá ngắn…) → null mà không gọi API.
 * Cache 5 phút (ISR), không gửi IP; bọc `cache` để generateMetadata + page gọi API 1 lần.
 */
export const getVenue = cache(async (slug: string): Promise<PublicVenue | null> => {
  if (!isSlug(slug)) return null;
  const body = await publicApiGet<DataBody<PublicVenue>>(
    `/api/venues/${encodeURIComponent(slug)}`,
    { revalidate: 300, forwardClientIp: false },
  );
  return body?.data ?? null;
});

/** Slug + updatedAt cho sitemap. Cache 1 giờ, không gửi IP. */
export async function getSitemapVenues(): Promise<SitemapVenue[]> {
  const path = "/api/sitemap/venues";
  return dataOf(
    await publicApiGet<DataBody<SitemapVenue[]>>(path, {
      revalidate: 3600,
      forwardClientIp: false,
    }),
    path,
  );
}
