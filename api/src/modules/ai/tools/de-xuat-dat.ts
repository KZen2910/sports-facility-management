import { z } from "zod";
import { Prisma } from "../../../generated/prisma/client";
import { HOLDING_STATUSES } from "../../../lib/bookingStatus";
import { prisma } from "../../../lib/prisma";
import { diffMinutes, overlaps } from "../../../utils/time";
import { findHoldingInRange } from "../../bookings/booking.overlap";
import { UPCOMING_BOOKING_LIMIT } from "../../bookings/booking.schema";
import { limitReached, quoteBooking } from "../../bookings/booking.service";
import { RECURRING_MAX_WEEKS, RECURRING_MIN_WEEKS } from "../../recurring/recurring.schema";
import { cardOf } from "../ai.proposals";
import { courtId, endAfterStart, gioBatDau, gioKetThuc, MSG, ngayAny } from "./schemas";
import { loadCourtInfo } from "./shared";
import { ToolError, defineTool } from "./tool";
import { toInstant } from "./vn-time";

// de_xuat_dat (design 2.4, BR-03): KHÔNG BAO GIỜ ghi đơn. Chỉ kiểm tra trước (báo giá, trùng giờ, giới
// hạn 10 đơn: đọc thường, không khoá) rồi tạo MỘT đề xuất trong bộ nhớ. Đơn chỉ được tạo khi người
// dùng bấm "Xác nhận đặt" (POST /api/ai/proposals/:id/confirm → createBooking).
// Có `so_tuan` (định kỳ, Q4): không tạo đề xuất, chỉ dựng liên kết /booking/new điền sẵn (AC-04.7).

const input = z
  .strictObject({
    court_id: courtId,
    ngay: ngayAny,
    gio_bat_dau: gioBatDau,
    gio_ket_thuc: gioKetThuc,
    so_tuan: z
      .number()
      .int(MSG.weeks)
      .refine((v) => v >= RECURRING_MIN_WEEKS && v <= RECURRING_MAX_WEEKS, MSG.weeks)
      .optional()
      .describe("Số tuần của đặt định kỳ (2 đến 12); bỏ trống khi đặt một lần"),
  })
  .refine(endAfterStart, { path: ["gio_ket_thuc"], message: MSG.endAfterStart });

export const deXuatDat = defineTool({
  name: "de_xuat_dat",
  description:
    "Đề xuất đặt MỘT sân vào một khung giờ cho khách đã đăng nhập. Tool này KHÔNG đặt sân: nó chỉ tạo thẻ " +
    "xác nhận, khách phải bấm Xác nhận đặt trên thẻ. Có so_tuan thì chỉ trả liên kết đặt định kỳ.",
  audience: "customer",
  effect: "read",
  input,
  run: async (args, ctx) => {
    if (ctx.actor.kind !== "customer") {
      throw new ToolError("CAN_DANG_NHAP", "Cần đăng nhập để đặt sân", { action: "login" });
    }
    const userId = ctx.actor.userId;
    const startAt = toInstant(args.ngay, args.gio_bat_dau);
    const endAt = toInstant(args.ngay, args.gio_ket_thuc);

    // Kiểm tra giờ, sân, giờ mở cửa, bảng giá bằng ĐÚNG hàm báo giá của trang đặt sân
    const quote = await quoteBooking({ courtId: args.court_id, startAt, endAt }, ctx.now);

    if (args.so_tuan !== undefined) {
      return {
        data: {
          dinh_ky: true,
          ghi_chu: "Đặt định kỳ làm ở trang đặt sân, đã gửi kèm nút Đặt định kỳ cho khách",
        },
        effects: {
          links: [
            {
              type: "booking",
              courtId: args.court_id,
              date: args.ngay,
              start: args.gio_bat_dau,
              duration: diffMinutes(startAt, endAt),
              mode: "recurring",
              weeks: args.so_tuan,
              label: "Đặt định kỳ",
            },
          ],
        },
      };
    }

    if (ctx.turn.cardIssued) {
      throw new ToolError("CHI_MOT_THE", "Mỗi câu trả lời chỉ có một thẻ xác nhận");
    }

    // Trùng giờ (đọc thường, không khoá; chỉ để báo sớm, lúc xác nhận createBooking kiểm lại dưới khoá)
    const clashes = (await findHoldingInRange(prisma, args.court_id, startAt, endAt)).filter((b) =>
      overlaps(startAt, endAt, b.startAt, b.endAt),
    );
    if (clashes.length > 0) {
      const own = clashes.some(
        (b) =>
          b.userId === userId &&
          b.startAt.getTime() === startAt.getTime() &&
          b.endAt.getTime() === endAt.getTime(),
      );
      throw own
        ? new ToolError("ALREADY_BOOKED", "Khách đã đặt đúng khung giờ này rồi")
        : new ToolError("BOOKING_CONFLICT", "Khung giờ này đã có người đặt");
    }

    // Giới hạn đơn sắp tới (cùng cách đếm với createBooking: đơn một lần, chưa huỷ, bắt đầu sau now)
    const upcoming = await prisma.booking.count({
      where: {
        userId,
        recurringId: null,
        status: { in: HOLDING_STATUSES },
        startAt: { gt: ctx.now },
      },
    });
    if (upcoming >= UPCOMING_BOOKING_LIMIT) {
      const e = limitReached();
      throw new ToolError(e.code, e.message);
    }

    const court = await loadCourtInfo(args.court_id);
    if (!court) throw new ToolError("COURT_NOT_FOUND", "Không tìm thấy sân con");
    // Giá là chuỗi Decimal từ service (không Float)
    const price = new Prisma.Decimal(quote.totalPrice).toString();
    const proposal = ctx.proposals.create(
      {
        userId,
        kind: "BOOK",
        payload: { courtId: args.court_id, startAt, endAt },
        price,
        display: {
          venue: court.venue,
          court: { id: court.id, name: court.name, sport: court.sport },
          startAt,
          endAt,
        },
      },
      ctx.now,
    );
    ctx.turn.cardIssued = true;
    return {
      data: {
        da_tao_the_xac_nhan: true,
        ghi_chu: "Chưa đặt. Nhắc khách bấm Xác nhận đặt trên thẻ. KHÔNG nói là đã đặt.",
      },
      effects: { card: cardOf(proposal, ctx.now) },
    };
  },
});
