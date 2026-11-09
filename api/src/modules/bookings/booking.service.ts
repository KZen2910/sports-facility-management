import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { conflict, notFound, unprocessable } from "../../lib/errors";
import { diffMinutes, hhmmToMinutes, toVietnamParts } from "../../utils/time";
import { isBookable } from "../courts/court.policy";
import type { CreateBookingInput } from "./booking.schema";

const MIN_DURATION_MINUTES = 60;
const MAX_DURATION_MINUTES = 4 * 60;

type Tx = Prisma.TransactionClient;

// Tính giá theo bảng giá của sân.
// Bản đầu: dùng giá của khung giờ chứa giờ bắt đầu.
// TODO (tuần 3): tách giá khi một đơn kéo qua nhiều khung giờ (ví dụ 16:00–18:00 qua mốc cao điểm 17:00).
export const calcPrice = async (
  tx: Tx,
  courtId: number,
  startAt: Date,
  endAt: Date,
): Promise<Prisma.Decimal> => {
  const { dayOfWeek, minuteOfDay } = toVietnamParts(startAt);
  const rules = await tx.priceRule.findMany({ where: { courtId, dayOfWeek } });

  const rule = rules.find(
    (r) => hhmmToMinutes(r.startTime) <= minuteOfDay && minuteOfDay < hhmmToMinutes(r.endTime),
  );
  if (!rule) {
    throw unprocessable("NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này");
  }

  const hours = new Prisma.Decimal(diffMinutes(startAt, endAt)).div(60);
  return rule.pricePerHour.mul(hours).toDecimalPlaces(0);
};

// Đặt sân một lần, chống đặt trùng.
// Bước kiểm tra trùng và bước tạo đơn PHẢI nằm chung một transaction, và dòng sân
// phải bị khoá (FOR UPDATE) trước khi kiểm tra. Nếu không, hai request đến cùng lúc
// đều thấy "chưa ai đặt" và cùng tạo đơn.
export const createBooking = async (userId: number, input: CreateBookingInput) => {
  const { courtId, startAt, endAt } = input;

  const minutes = diffMinutes(startAt, endAt);
  if (minutes < MIN_DURATION_MINUTES || minutes > MAX_DURATION_MINUTES) {
    throw unprocessable("INVALID_DURATION", "Mỗi lần đặt từ 1 đến 4 giờ");
  }
  if (startAt <= new Date()) {
    throw unprocessable("PAST_TIME", "Không thể đặt khung giờ đã qua");
  }

  return prisma.$transaction(async (tx) => {
    // 1. Khoá dòng sân: request thứ hai đặt cùng sân phải chờ request thứ nhất commit (ADR-0001).
    //    Cùng câu đó đọc cờ hoạt động của sân con, cụm và môn (ADR-0003, design 2.13):
    //    FOR SHARE trên cụm / môn không làm các đơn ở sân khác chặn nhau, nhưng lệnh admin
    //    UPDATE ... SET is_active = false phải chờ đơn đang chạy commit.
    const locked = await tx.$queryRaw<
      { courtActive: unknown; venueActive: unknown; sportActive: unknown }[]
    >`
      SELECT c.is_active AS courtActive, v.is_active AS venueActive, s.is_active AS sportActive
      FROM courts c
      JOIN venues v ON v.id = c.venue_id
      JOIN sports s ON s.id = c.sport_id
      WHERE c.id = ${courtId}
      FOR UPDATE OF c FOR SHARE OF v, s`;
    const court = locked[0];
    if (!court) throw notFound("Sân không tồn tại");
    // BOOLEAN của MySQL là TINYINT(1): driver có thể trả 1 / 0 hoặc true / false
    const bookable = isBookable({
      courtActive: Number(court.courtActive) === 1,
      venueActive: Number(court.venueActive) === 1,
      sportActive: Number(court.sportActive) === 1,
    });
    if (!bookable) {
      throw unprocessable(
        "COURT_UNAVAILABLE",
        "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
      );
    }

    // 2. Kiểm tra trạng thái trước, rồi mới tìm trùng giờ (TC-157).
    //    Tìm đơn trùng giờ trên sân này (bỏ qua đơn đã huỷ).
    const clash = await tx.booking.findFirst({
      where: {
        courtId,
        status: { not: BookingStatus.CANCELLED },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true },
    });
    if (clash) throw conflict("BOOKING_CONFLICT", "Khung giờ này đã có người đặt");

    // 3. Tính giá ở server và tạo đơn.
    const totalPrice = await calcPrice(tx, courtId, startAt, endAt);
    return tx.booking.create({
      data: { userId, courtId, startAt, endAt, totalPrice },
      select: {
        id: true,
        courtId: true,
        startAt: true,
        endAt: true,
        totalPrice: true,
        status: true,
      },
    });
  });
};
