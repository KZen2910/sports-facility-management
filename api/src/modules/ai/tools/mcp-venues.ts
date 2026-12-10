import { z } from "zod";
import { venueNotFound } from "../../../lib/errors";
import { prisma } from "../../../lib/prisma";
import { SLUG_PATTERN } from "../../venues/venue.schema";
import { MSG } from "./schemas";

// Tham số `cum` (slug cụm sân) dùng chung của các tool Quản lý / Nhân viên trong MCP.
export const cumParam = z
  .string()
  .min(3, MSG.slug)
  .max(100, MSG.slug)
  .regex(SLUG_PATTERN, MSG.slug)
  .describe("Mã cụm sân (slug), lấy từ tim_san");

// slug → id cụm (kể cả cụm ngừng hoạt động: Quản lý xem được mọi cụm). Không có → 404 VENUE_NOT_FOUND.
export const venueIdOfSlug = async (slug: string): Promise<number> => {
  const venue = await prisma.venue.findUnique({ where: { slug }, select: { id: true } });
  if (!venue) throw venueNotFound();
  return venue.id;
};
