import type { ListVenuesQuery } from "../../browse/browse.schema";
import { z } from "zod";
import { AppError } from "../../../lib/errors";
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

// Tham số đã chuẩn hoá của một lần tìm
type Search = {
  date: string;
  sportId: number | undefined;
  sportNames: Map<number, string>;
  duration: number;
  desired: number | undefined; // phút trong ngày; undefined = không nói giờ
  now: Date;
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
  effect: "read",
  input,
  run: async (args, ctx) => {
    const sport = args.mon === undefined ? undefined : await resolveSport(args.mon);
    const search: Search = {
      date: args.ngay,
      sportId: sport?.id,
      sportNames: new Map((await getSports()).map((s) => [s.id, s.name])),
      duration: args.thoi_luong_phut ?? SEARCH_DEFAULT_MINUTES,
      desired: args.gio_bat_dau === undefined ? undefined : hhmmToMinutes(args.gio_bat_dau),
      now: ctx.now,
    };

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

    const priced = await priceSlots(await findFreeSlots(venues, search), search);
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
    const nearest = await priceSlots(await findNearestSlots(widened, search), search);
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

const courtsOf = async (v: VenueCard, s: Search) =>
  (await getAvailability(v.slug, s.date, s.now)).data.courts.filter(
    (c) => s.sportId === undefined || c.sportId === s.sportId,
  );

const slotOf = (
  v: VenueCard,
  court: { id: number; name: string; sportId: number },
  s: Search,
  startMinute: number,
): Slot => ({
  venue: { slug: v.slug, name: v.name, address: v.address },
  court: { id: court.id, name: court.name, sport: s.sportNames.get(court.sportId) ?? "" },
  startMinute,
});

// Sân trống đúng khung hỏi (hoặc khung sớm nhất vừa thời lượng khi không nói giờ). Đủ
// SEARCH_MAX_COURTS sân thì dừng cả hai vòng: không gọi getAvailability cho cụm kế tiếp.
const findFreeSlots = async (venues: VenueCard[], s: Search): Promise<Slot[]> => {
  const free: Slot[] = [];
  for (const v of venues) {
    if (free.length >= SEARCH_MAX_COURTS) break;
    for (const court of await courtsOf(v, s)) {
      if (free.length >= SEARCH_MAX_COURTS) break;
      const starts = freeStarts(court.cells, s.duration);
      const chosen = s.desired === undefined ? starts[0] : starts.find((m) => m === s.desired);
      if (chosen !== undefined) free.push(slotOf(v, court, s, chosen));
    }
  }
  return free;
};

// Khung còn trống gần giờ mong muốn nhất (mặc định 18:00), tối đa SEARCH_NEAREST khung
const findNearestSlots = async (venues: VenueCard[], s: Search): Promise<Slot[]> => {
  const target = s.desired ?? NEAREST_DEFAULT_START;
  const distance = (minute: number) => Math.abs(minute - target);
  const candidates: Slot[] = [];
  for (const v of venues) {
    for (const court of await courtsOf(v, s)) {
      const best = [...freeStarts(court.cells, s.duration)].sort(
        (a, b) => distance(a) - distance(b),
      )[0];
      if (best !== undefined) candidates.push(slotOf(v, court, s, best));
    }
  }
  candidates.sort((a, b) => distance(a.startMinute) - distance(b.startMinute));
  return candidates.slice(0, SEARCH_NEAREST);
};

// Giá lấy từ quoteBooking (cùng hàm với /booking/new, AC-01.2), không tự tính. Sân báo giá lỗi nghiệp
// vụ thì bỏ; lỗi hệ thống thì ném lại.
const priceSlots = async (slots: Slot[], { date, duration, now }: Search) => {
  const out: Array<{
    venue: Slot["venue"];
    court: Slot["court"];
    start: string;
    end: string;
    price: string;
  }> = [];
  for (const s of slots) {
    const startAt = toInstant(date, minutesToHhmm(s.startMinute));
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
    } catch (err) {
      // Chỉ bỏ qua lỗi nghiệp vụ (sân vừa ngừng nhận đặt / thiếu giá giữa chừng). Lỗi hệ thống (DB…)
      // ném lại để executeTool đổi thành LOI_TAM_THOI, tránh bot nói "hết sân" khi thực ra là lỗi.
      if (!(err instanceof AppError && err.status < 500)) throw err;
    }
  }
  return out;
};
