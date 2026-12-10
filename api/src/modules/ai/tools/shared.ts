import { AppError } from "../../../lib/errors";
import { logger } from "../../../lib/logger";
import { prisma } from "../../../lib/prisma";
import { listSports } from "../../browse/browse.service";
import { SPORTS_CACHE_MS } from "../ai.config";
import type { AiLink } from "../ai.types";
import { ToolError } from "./tool";

// Phần dùng chung của các tool.

// ----- Môn thể thao (cache 5 phút: danh sách môn hầu như không đổi) -----
type Sport = { id: number; name: string };
let sportsCache: { at: number; data: Sport[] } | null = null;

export const resetSportsCache = (): void => {
  sportsCache = null;
};

export const getSports = async (): Promise<Sport[]> => {
  if (sportsCache && Date.now() - sportsCache.at < SPORTS_CACHE_MS) return sportsCache.data;
  const { data } = await listSports();
  sportsCache = { at: Date.now(), data };
  return data;
};

// Bỏ dấu, chữ thường: "Bóng đá mini" → "bong da mini"
export const fold = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();

// Khớp tên môn không dấu; không khớp → is_error kèm danh sách môn có thật
export const resolveSport = async (mon: string): Promise<Sport> => {
  const sports = await getSports();
  const key = fold(mon);
  const hit =
    sports.find((s) => fold(s.name) === key) ??
    sports.find((s) => key !== "" && (fold(s.name).includes(key) || key.includes(fold(s.name))));
  if (!hit) {
    throw new ToolError(
      "MON_KHONG_HOP_LE",
      `Không có môn "${mon.slice(0, 40)}". Các môn hiện có: ${sports.map((s) => s.name).join(", ") || "(chưa có)"}`,
    );
  }
  return hit;
};

// ----- Đổi lỗi service sang kết quả tool -----
export type ToolFailure = { code: string; message: string };

export const failureOf = (err: unknown): ToolFailure => {
  if (err instanceof ToolError) return { code: err.code, message: err.message };
  // Lỗi nghiệp vụ của service (BOOKING_CONFLICT, PAST_TIME, NOT_FOUND …): giữ mã và câu tiếng Việt
  if (err instanceof AppError && err.status < 500) {
    return { code: err.code, message: err.message };
  }
  // Lỗi khác (DB bận, lỗi lạ): không đưa chi tiết cho mô hình; chỉ ghi TÊN lớp lỗi
  logger.warn({ errorName: err instanceof Error ? err.name : typeof err }, "ai.tool.failed");
  return { code: "LOI_TAM_THOI", message: "Không tra cứu được lúc này, hãy thử lại sau" };
};

// ----- Liên kết -----
export const venueLink = (slug: string, name: string): AiLink => ({
  type: "venue",
  slug,
  label: `Xem sân ${name}`,
});

export const dedupeVenueLinks = (venues: Array<{ slug: string; name: string }>): AiLink[] => {
  const seen = new Set<string>();
  const links: AiLink[] = [];
  for (const v of venues) {
    if (seen.has(v.slug)) continue;
    seen.add(v.slug);
    links.push(venueLink(v.slug, v.name));
  }
  return links.slice(0, 2);
};

// ----- Sân con kèm cụm + môn (cột công khai, không có thông tin liên lạc) -----
export type CourtInfo = {
  id: number;
  name: string;
  sport: string;
  venue: { slug: string; name: string };
};

export const loadCourtInfo = async (courtId: number): Promise<CourtInfo | null> => {
  const row = await prisma.court.findUnique({
    where: { id: courtId },
    select: {
      id: true,
      name: true,
      sport: { select: { name: true } },
      venue: { select: { slug: true, name: true } },
    },
  });
  if (!row) return null;
  return { id: row.id, name: row.name, sport: row.sport.name, venue: row.venue };
};
