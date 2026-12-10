import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { SLUG_PATTERN } from "../../venues/venue.schema";
import { getAvailability } from "../../browse/browse.service";
import { FREE_WINDOWS_MAX_COURTS, FREE_WINDOWS_PER_COURT } from "../ai.config";
import { freeWindows } from "./free-slots";
import { MSG, ngaySearch, thoiLuong } from "./schemas";
import { getSports, resolveSport, venueLink } from "./shared";
import { defineTool } from "./tool";
import { displayDate, rangeText } from "./vn-time";

// gio_trong (design 2.4): các khoảng trống liền nhau của từng sân trong một cụm, một ngày.

const input = z.strictObject({
  slug: z
    .string()
    .min(3, MSG.slug)
    .max(100, MSG.slug)
    .regex(SLUG_PATTERN, MSG.slug)
    .describe("Mã cụm sân (slug), lấy từ kết quả tim_san"),
  ngay: ngaySearch,
  mon: z.string().max(40).optional().describe("Chỉ lấy sân của môn này"),
  thoi_luong_phut: thoiLuong.optional(),
});

export const gioTrong = defineTool({
  name: "gio_trong",
  description:
    "Liệt kê các khoảng giờ còn trống của từng sân trong MỘT cụm sân vào một ngày (giờ Việt Nam). " +
    "Mỗi sân tối đa 8 khoảng, tối đa 10 sân.",
  audience: "public",
  effect: "read",
  input,
  run: async (args, ctx) => {
    const sport = args.mon === undefined ? undefined : await resolveSport(args.mon);
    const { data } = await getAvailability(args.slug, args.ngay, ctx.now); // 404 VENUE_NOT_FOUND
    const venue = await prisma.venue.findFirst({
      where: { slug: args.slug, isActive: true },
      select: { slug: true, name: true },
    });
    const sportNames = new Map((await getSports()).map((s) => [s.id, s.name]));
    const minLength = args.thoi_luong_phut ?? 0;

    const courts = data.courts
      .filter((c) => sport === undefined || c.sportId === sport.id)
      .slice(0, FREE_WINDOWS_MAX_COURTS)
      .map((c) => ({
        id: c.id,
        name: c.name,
        sport: sportNames.get(c.sportId) ?? "",
        gio_trong: freeWindows(c.cells)
          .filter((w) => w.end - w.start >= minLength)
          .slice(0, FREE_WINDOWS_PER_COURT)
          .map((w) => rangeText(w.start, w.end)),
      }));

    return {
      data: {
        venue: venue === null ? { slug: args.slug } : { slug: venue.slug, name: venue.name },
        ngay: displayDate(args.ngay),
        courts,
      },
      effects: venue ? { links: [venueLink(venue.slug, venue.name)] } : {},
    };
  },
});
