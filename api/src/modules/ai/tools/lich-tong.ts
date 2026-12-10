import { z } from "zod";
import { BOOKING_STATUS_LABEL } from "../../../lib/bookingStatus";
import { formatVnd } from "../../../lib/vnFormat";
import {
  addDaysToDateString,
  diffMinutes,
  minutesToHhmm,
  toVietnamParts,
  vietnamDateString,
} from "../../../utils/time";
import { listCalendarRange } from "../../admin-bookings/adminCalendar.service";
import { MCP_MAX_ROWS, assertActor, capRows, dateParam, todayVn } from "./mcp-format";
import { cumParam, venueIdOfSlug } from "./mcp-venues";
import { ToolError, defineTool } from "./tool";
import { displayDate } from "./vn-time";

// lich_tong (design mcp-server 5.2, US-04, BR-10): đơn chưa huỷ của mọi sân trong khoảng ngày. Khoảng cho
// phép: từ 30 ngày trước đến 13 ngày tới, tối đa 7 ngày tính cả ngày đầu và ngày cuối.

const PAST_DAYS = 30;
const AHEAD_DAYS = 13;
const MAX_SPAN_DAYS = 7;
// Đọc dư để sắp đúng thứ tự sân trong cùng giờ; chỉ MCP_MAX_ROWS dòng đầu được trả
const FETCH_LIMIT = 200;

const input = z.strictObject({
  tu_ngay: dateParam("Ngày bắt đầu"),
  den_ngay: dateParam("Ngày kết thúc (mặc định bằng tu_ngay)").optional(),
  cum: cumParam.optional(),
});

const hhmm = (at: Date): string => minutesToHhmm(toVietnamParts(at).minuteOfDay);

export const lichTong = defineTool({
  name: "lich_tong",
  description:
    "Lịch đặt sân (đơn chưa huỷ) của mọi sân trong khoảng ngày, tuỳ chọn một cụm. Từ 30 ngày trước đến 13 " +
    "ngày tới, mỗi lần tối đa 7 ngày (tính cả ngày đầu và cuối). Không có SĐT khách, tối đa 50 dòng. " +
    "Xem đầy đủ và sửa lịch trên web: /admin/calendar",
  audience: "admin",
  effect: "read",
  input,
  run: async (args, ctx) => {
    assertActor(ctx.actor, "admin");
    const today = todayVn(ctx.now);
    const earliest = addDaysToDateString(today, -PAST_DAYS);
    const latest = addDaysToDateString(today, AHEAD_DAYS);
    const from = args.tu_ngay;
    const to = args.den_ngay ?? args.tu_ngay;
    const range = `Chỉ xem được từ ${displayDate(earliest)} đến ${displayDate(latest)}`;
    if (from < earliest || from > latest || to < earliest || to > latest) {
      throw new ToolError("NGAY_NGOAI_KHOANG", range);
    }
    if (to < from) throw new ToolError("THAM_SO_SAI", "den_ngay phải từ tu_ngay trở đi");
    if (addDaysToDateString(from, MAX_SPAN_DAYS - 1) < to) {
      throw new ToolError(
        "THAM_SO_SAI",
        `Chỉ xem tối đa ${MAX_SPAN_DAYS} ngày mỗi lần (tính cả ngày đầu và ngày cuối)`,
      );
    }
    const venueId = args.cum === undefined ? undefined : await venueIdOfSlug(args.cum);
    const { total, rows } = await listCalendarRange({ from, to, venueId }, FETCH_LIMIT);
    const lines = rows.map((b) => ({
      ma_don: b.id,
      ngay: displayDate(vietnamDateString(b.startAt)),
      cum: b.court.venue.name,
      san: b.court.name,
      gio: `${hhmm(b.startAt)}–${minutesToHhmm(
        toVietnamParts(b.startAt).minuteOfDay + diffMinutes(b.startAt, b.endAt),
      )}`,
      khach: b.user.name,
      tong_tien: formatVnd(b.totalPrice),
      trang_thai: BOOKING_STATUS_LABEL[b.status],
    }));
    // `total` đếm cả phần chưa đọc về: cắt theo tổng thật, không theo số dòng đã đọc
    const capped = capRows(lines, MCP_MAX_ROWS);
    const extra =
      total > capped.rows.length
        ? {
            con_lai: total - capped.rows.length,
            ghi_chu: `còn ${total - capped.rows.length} dòng, hãy thu hẹp bộ lọc`,
          }
        : {};
    return {
      data: {
        tu_ngay: displayDate(from),
        den_ngay: displayDate(to),
        tong_don: total,
        don: capped.rows,
        ...extra,
      },
      effects: { links: [{ type: "path", href: "/admin/calendar", label: "Mở Lịch tổng" }] },
    };
  },
});
