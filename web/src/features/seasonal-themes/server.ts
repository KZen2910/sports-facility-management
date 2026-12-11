import "server-only";
import { cache } from "react";
import { publicApiGet } from "@/features/browse/server";
import { DEFAULT_SEASONS, sanitizeSeasons, type SeasonConfig } from "@/lib/seasonal-theme";

// Cấu hình chủ đề theo mùa cho root layout (ADR-0025). Gọi API công khai qua data cache 60 giây (tag
// `seasonal-themes`), không gửi IP, timeout 3 giây. KHÔNG BAO GIỜ ném lỗi: API lỗi / quá hạn / sai dạng
// thì dùng DEFAULT_SEASONS để trang vẫn render và build CI không cần API chạy (AC-02.6).

export const SEASON_TAG = "seasonal-themes";
export const SEASON_TIMEOUT_MS = 3000;

type Body = { data?: { themes?: unknown } };

/** Bọc `cache` của React: một lượt render gọi API tối đa 1 lần. */
export const getSeasonConfig = cache(async (): Promise<SeasonConfig[]> => {
  try {
    const body = await publicApiGet<Body>("/api/seasonal-themes", {
      revalidate: 60,
      forwardClientIp: false,
      tags: [SEASON_TAG],
      signal: AbortSignal.timeout(SEASON_TIMEOUT_MS),
    });
    return sanitizeSeasons(body?.data?.themes);
  } catch {
    return [...DEFAULT_SEASONS];
  }
});

/** Chuỗi JSON an toàn để nhúng vào `<script type="application/json">`: `<` thành `<`. */
export const serializeSeasons = (seasons: readonly SeasonConfig[]): string =>
  JSON.stringify(seasons).replace(/</g, "\\u003c");
