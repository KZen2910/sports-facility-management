import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { bookingNotFound } from "../../bookings/booking.errors";
import { cancelPolicy, classifyCancelFailure } from "../../bookings/booking.cancel.rules";
import { cardOf } from "../ai.proposals";
import { MSG } from "./schemas";
import { ToolError, defineTool } from "./tool";

// de_xuat_huy (design 2.4, BR-03): chỉ kiểm tra trước (đơn của MÌNH, còn ≥ 24 giờ) rồi tạo MỘT đề xuất.
// Đơn bị huỷ khi khách bấm "Xác nhận huỷ" (confirm → cancelBooking). Mỗi thẻ đúng 1 đơn.

const input = z.strictObject({
  booking_id: z
    .number()
    .int(MSG.bookingId)
    .min(1, MSG.bookingId)
    .max(2_147_483_647, MSG.bookingId)
    .describe("Mã đơn cần huỷ, lấy từ kết quả don_cua_toi"),
});

export const deXuatHuy = defineTool({
  name: "de_xuat_huy",
  description:
    "Đề xuất huỷ MỘT đơn của khách đã đăng nhập. Tool này KHÔNG huỷ đơn: nó chỉ tạo thẻ xác nhận, khách phải " +
    "bấm Xác nhận huỷ. Chỉ huỷ được khi còn ít nhất 24 giờ trước giờ chơi.",
  audience: "customer",
  effect: "read",
  input,
  run: async (args, ctx) => {
    if (ctx.actor.kind !== "customer") {
      throw new ToolError("CAN_DANG_NHAP", "Cần đăng nhập để huỷ đơn", { action: "login" });
    }
    const userId = ctx.actor.userId;
    // Đơn của người khác và đơn không tồn tại trả GIỐNG HỆT NHAU (AC-05.4)
    const row = await prisma.booking.findFirst({
      where: { id: args.booking_id, userId },
      select: {
        id: true,
        status: true,
        startAt: true,
        endAt: true,
        totalPrice: true,
        court: {
          select: {
            id: true,
            name: true,
            sport: { select: { name: true } },
            venue: { select: { slug: true, name: true } },
          },
        },
      },
    });
    if (!row) {
      const e = bookingNotFound();
      throw new ToolError(e.code, e.message);
    }
    if (!cancelPolicy(row, ctx.now).cancellable) {
      const { error } = classifyCancelFailure(row, ctx.now);
      throw new ToolError(error.code, error.message);
    }
    if (ctx.turn.cardIssued) {
      throw new ToolError("CHI_MOT_THE", "Mỗi câu trả lời chỉ có một thẻ xác nhận");
    }

    const proposal = ctx.proposals.create(
      {
        userId,
        kind: "CANCEL",
        payload: { bookingId: row.id },
        price: row.totalPrice.toString(),
        bookingId: row.id,
        display: {
          venue: row.court.venue,
          court: { id: row.court.id, name: row.court.name, sport: row.court.sport.name },
          startAt: row.startAt,
          endAt: row.endAt,
        },
      },
      ctx.now,
    );
    ctx.turn.cardIssued = true;
    return {
      data: {
        da_tao_the_xac_nhan: true,
        ghi_chu: "Chưa huỷ. Nhắc khách bấm Xác nhận huỷ trên thẻ. KHÔNG nói là đã huỷ.",
      },
      effects: { card: cardOf(proposal, ctx.now) },
    };
  },
});
