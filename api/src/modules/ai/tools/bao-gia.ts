import { z } from "zod";
import { formatVnd } from "../../../lib/vnFormat";
import { quoteBooking } from "../../bookings/booking.service";
import { courtId, endAfterStart, gioBatDau, gioKetThuc, MSG, ngayAny } from "./schemas";
import { loadCourtInfo, venueLink } from "./shared";
import { ToolError, defineTool } from "./tool";
import { displayDate, endHhmmOf, hhmmOf, toInstant } from "./vn-time";

// bao_gia (design 2.4, AC-01.2): CÙNG hàm quoteBooking với GET /api/bookings/quote và trang
// /booking/new, nên giá luôn khớp. Không tự tính giá.

const input = z
  .strictObject({
    court_id: courtId,
    ngay: ngayAny,
    gio_bat_dau: gioBatDau,
    gio_ket_thuc: gioKetThuc,
  })
  .refine(endAfterStart, { path: ["gio_ket_thuc"], message: MSG.endAfterStart });

export const baoGia = defineTool({
  name: "bao_gia",
  description:
    "Báo giá một khung giờ cụ thể của một sân con: tổng tiền và chi tiết theo khung giá. " +
    "Giá này đúng bằng giá ở trang đặt sân.",
  audience: "public",
  effect: "read",
  input,
  run: async (args, ctx) => {
    const startAt = toInstant(args.ngay, args.gio_bat_dau);
    const endAt = toInstant(args.ngay, args.gio_ket_thuc);
    const quote = await quoteBooking({ courtId: args.court_id, startAt, endAt }, ctx.now);
    const court = await loadCourtInfo(args.court_id);
    if (!court) throw new ToolError("COURT_NOT_FOUND", "Không tìm thấy sân con");
    return {
      data: {
        court: { id: court.id, name: court.name, sport: court.sport },
        venue: court.venue,
        ngay: displayDate(args.ngay),
        start: hhmmOf(startAt),
        end: endHhmmOf(startAt, endAt),
        durationMinutes: quote.durationMinutes,
        totalPrice: formatVnd(quote.totalPrice),
        breakdown: quote.breakdown.map((b) => ({
          start: b.start,
          end: b.end,
          pricePerHour: formatVnd(b.pricePerHour),
          amount: formatVnd(b.amount),
        })),
      },
      effects: { links: [venueLink(court.venue.slug, court.venue.name)] },
    };
  },
});
