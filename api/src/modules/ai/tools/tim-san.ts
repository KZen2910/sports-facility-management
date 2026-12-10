import type { ListVenuesQuery } from "../../browse/browse.schema";
import { z } from "zod";
import { formatVnd } from "../../../lib/vnFormat";
import { hhmmToMinutes, minutesToHhmm } from "../../../utils/time";
import { quoteBooking } from "../../bookings/booking.service";
import { type VenueCard, getAvailability, listVenues } from "../../browse/browse.service";
import {
  SEARCH_DEFAULT_MINUTES,
  SEARCH_MAX_COURTS,
  SEARCH_MAX_VENUES_CHECKED,
  SEARCH_NEAREST,
} from "../ai.config";
import { freeStarts } from "./free-slots";
import { dedupeVenueLinks, getSports, resolveSport } from "./shared";
import { gioBatDau, ngaySearch, thoiLuong } from "./schemas";
import { defineTool } from "./tool";
import { displayDate, endHhmmOf, hhmmOf, toInstant } from "./vn-time";

// tim_san (design 2.4): listSports (cache) → listVenues → getAvailability (≤ 3 cụm) → quoteBooking cho
// từng sân còn trống. TQ-5: bỏ qua số người, tool không có tham số đó.

const NEAREST_DEFAULT_START = 18 * 60;

type Slot = {
  venue: { slug: string; name: string; address: string };
  court: { id: number; name: string; sport: string };
  startMinute: number;
};

const input = z.strictObject({
  ngay: ngaySearch,
  mon: z.string().max(40).optional().describe("Tên môn thể thao, ví dụ pickleball, cầu lông"),
  khu_vuc: z
    .string()
    .min(2)
    .max(100)
    .optional()
    .describe("Từ khoá khu vực, tên hoặc địa chỉ cụm sân, ví dụ quận 7"),
  gio_bat_dau: gioBatDau.optional(),
  thoi_luong_phut: thoiLuong.optional(),
});

export const timSan = defineTool({
  name: "tim_san",
  description:
    "Tìm sân con còn trống trong một ngày (giờ Việt Nam), kèm giá. Trả tối đa 5 sân. " +
    "Nếu không còn sân trống thì trả thêm tối đa 3 khung gần nhất còn trống trong ngày (nearest). " +
    "Không có tham số số người.",
  audience: "public",
  input,
  run: async (args, ctx) => {
    const sport = args.mon === undefined ? undefined : await resolveSport(args.mon);
    const sportNames = new Map((await getSports()).map((s) => [s.id, s.name]));
    const duration = args.thoi_luong_phut ?? SEARCH_DEFAULT_MINUTES;
    const desired = args.gio_bat_dau === undefined ? undefined : hhmmToMinutes(args.gio_bat_dau);

    const base = {
      sport: sport?.id,
      q: args.khu_vuc,
      date: args.ngay,
      page: 1,
      pageSize: 5,
      sort: "name",
    } as const satisfies Partial<ListVenuesQuery>;
    const withTime: ListVenuesQuery = {
      ...base,
      ...(args.gio_bat_dau ? { time: args.gio_bat_dau } : {}),
    };

    const venues = (await listVenues(withTime, { now: ctx.now })).data.slice(
      0,
      SEARCH_MAX_VENUES_CHECKED,
    );

    // Sân trống đúng khung hỏi (hoặc khung sớm nhất vừa thời lượng khi không nói giờ)
    const free: Slot[] = [];
    const availabilityOf = async (v: VenueCard) =>
      (await getAvailability(v.slug, args.ngay, ctx.now)).data.courts.filter(
        (c) => sport === undefined || c.sportId === sport.id,
      );
    for (const v of venues) {
      for (const court of await availabilityOf(v)) {
        if (free.length >= SEARCH_MAX_COURTS) break;
        const starts = freeStarts(court.cells, duration);
        const chosen = desired === undefined ? starts[0] : starts.find((m) => m === desired);
        if (chosen === undefined) continue;
        free.push({
          venue: { slug: v.slug, name: v.name, address: v.address },
          court: { id: court.id, name: court.name, sport: sportNames.get(court.sportId) ?? "" },
          startMinute: chosen,
        });
      }
    }

    const priced = await priceSlots(free, args.ngay, duration, ctx.now);
    if (priced.length > 0) {
      return {
        data: { ngay: displayDate(args.ngay), courts: priced },
        effects: { links: dedupeVenueLinks(priced.map((p) => p.venue)) },
      };
    }

    // Không còn sân trống: tìm các khung gần nhất còn trống cùng ngày (AC-01.4). Bỏ lọc giờ ở cấp cụm.
    const widened =
      args.gio_bat_dau === undefined
        ? venues
        : (await listVenues({ ...base }, { now: ctx.now })).data.slice(
            0,
            SEARCH_MAX_VENUES_CHECKED,
          );
    const candidates: Slot[] = [];
    for (const v of widened) {
      for (const court of await availabilityOf(v)) {
        const starts = freeStarts(court.cells, duration);
        const target = desired ?? NEAREST_DEFAULT_START;
        const best = [...starts].sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
        if (best === undefined) continue;
        candidates.push({
          venue: { slug: v.slug, name: v.name, address: v.address },
          court: { id: court.id, name: court.name, sport: sportNames.get(court.sportId) ?? "" },
          startMinute: best,
        });
      }
    }
    const target = desired ?? NEAREST_DEFAULT_START;
    candidates.sort((a, b) => Math.abs(a.startMinute - target) - Math.abs(b.startMinute - target));
    const nearest = await priceSlots(
      candidates.slice(0, SEARCH_NEAREST),
      args.ngay,
      duration,
      ctx.now,
    );
    return {
      data: {
        ngay: displayDate(args.ngay),
        courts: [],
        nearest,
        ghi_chu: "Không còn sân trống đúng khung đã hỏi",
      },
      effects: { links: dedupeVenueLinks(nearest.map((p) => p.venue)) },
    };
  },
});

// Giá lấy từ quoteBooking (cùng hàm với /booking/new, AC-01.2), không tự tính. Sân báo giá lỗi thì bỏ.
const priceSlots = async (slots: Slot[], ngay: string, duration: number, now: Date) => {
  const out: Array<{
    venue: Slot["venue"];
    court: Slot["court"];
    start: string;
    end: string;
    price: string;
  }> = [];
  for (const s of slots) {
    const startAt = toInstant(ngay, minutesToHhmm(s.startMinute));
    const endAt = new Date(startAt.getTime() + duration * 60_000);
    try {
      const quote = await quoteBooking({ courtId: s.court.id, startAt, endAt }, now);
      out.push({
        venue: s.venue,
        court: s.court,
        start: hhmmOf(startAt),
        end: endHhmmOf(startAt, endAt),
        price: formatVnd(quote.totalPrice),
      });
    } catch {
      // Sân vừa ngừng nhận đặt / thiếu giá giữa chừng: bỏ qua sân này
    }
  }
  return out;
};
