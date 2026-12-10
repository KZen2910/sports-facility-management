import { z } from "zod";
import { formatDateTimeVn, formatVnd } from "../../../lib/vnFormat";
import { isRealDateString, vietnamDateString } from "../../../utils/time";
import { listMyBookings } from "../../bookings/booking.mine.service";
import { MY_BOOKINGS_MAX } from "../ai.config";
import { MSG } from "./schemas";
import { ToolError, defineTool } from "./tool";
import { displayDate, endHhmmOf, hhmmOf } from "./vn-time";

// don_cua_toi (design 2.4, BR-05): đơn SẮP TỚI của CHÍNH người đang chat. Không có tham số userId /
// SĐT: userId lấy từ ctx.actor (cookie). Dùng listMyBookings có sẵn (đã lọc theo userId trong where).

const dateParam = (what: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: MSG.dateFormat, abort: true })
    .refine((v) => isRealDateString(v), MSG.dateFormat)
    .describe(`${what}, dạng yyyy-MM-dd (giờ Việt Nam)`);

const input = z.strictObject({
  tu_ngay: dateParam("Chỉ lấy đơn từ ngày này").optional(),
  den_ngay: dateParam("Chỉ lấy đơn tới hết ngày này").optional(),
});

export const donCuaToi = defineTool({
  name: "don_cua_toi",
  description:
    "Xem các đơn đặt sân SẮP TỚI của người đang chat (tối đa 10 đơn). Có thể lọc theo khoảng ngày. " +
    "Dùng khi khách hỏi lịch của mình hoặc muốn huỷ một đơn (lấy id đơn ở đây).",
  audience: "customer",
  effect: "read",
  input,
  run: async (args, ctx) => {
    if (ctx.actor.kind !== "customer") {
      throw new ToolError("CAN_DANG_NHAP", "Cần đăng nhập để xem đơn", { action: "login" });
    }
    if (args.tu_ngay !== undefined && args.den_ngay !== undefined && args.den_ngay < args.tu_ngay) {
      throw new ToolError("THAM_SO_SAI", "den_ngay phải từ tu_ngay trở đi");
    }
    const { data } = await listMyBookings(ctx.actor.userId, { tab: "upcoming", page: 1 }, ctx.now);
    const bookings = data
      .filter((b) => {
        const day = vietnamDateString(b.startAt);
        return (
          (args.tu_ngay === undefined || day >= args.tu_ngay) &&
          (args.den_ngay === undefined || day <= args.den_ngay)
        );
      })
      .slice(0, MY_BOOKINGS_MAX)
      .map((b) => ({
        id: b.id,
        venue: b.venue.name,
        court: b.court.name,
        sport: b.court.sport.name,
        ngay: displayDate(vietnamDateString(b.startAt)),
        start: hhmmOf(b.startAt),
        end: endHhmmOf(b.startAt, b.endAt),
        status: b.status,
        totalPrice: formatVnd(b.totalPrice),
        cancellable: b.cancellable,
        cancelDeadline: b.cancelDeadline ? formatDateTimeVn(b.cancelDeadline) : null,
      }));
    return {
      data: { bookings },
      effects: { links: [{ type: "path", href: "/account/bookings", label: "Mở Đơn của tôi" }] },
    };
  },
});
