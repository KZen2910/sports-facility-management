import { BookingStatus } from "../../generated/prisma/enums";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { conflict, notFound, unprocessable } from "../../lib/errors";
import { diffMinutes } from "../../utils/time";
import { isBookable } from "../courts/court.policy";
import { quoteBookingPrice } from "../pricing/pricing.service";
import type { CreateBookingInput } from "./booking.schema";

const MIN_DURATION_MINUTES = 60;
const MAX_DURATION_MINUTES = 4 * 60;

// Đặt sân một lần, chống đặt trùng.
// Bước kiểm tra trùng và bước tạo đơn PHẢI nằm chung một transaction, và dòng sân
// phải bị khoá (FOR UPDATE) trước khi kiểm tra. Nếu không, hai request đến cùng lúc
// đều thấy "chưa ai đặt" và cùng tạo đơn.
// Chờ khoá dòng sân quá LOCK_WAIT_TIMEOUT_SECONDS (ví dụ đang có lệnh sao chép bảng giá lớn) →
// MySQL 1205 → 503 SERVER_BUSY; không thử lại tự động (design pricing 2.12).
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
    //    CÂU KHOÁ PHẢI LÀ CÂU ĐẦU TIÊN của transaction (ADR-0005): snapshot REPEATABLE READ được
    //    tạo ở lần đọc thường đầu tiên (tìm đơn trùng), tức là sau khi đã có khoá, nên bảng giá đọc
    //    ở bước 3 luôn là bản đã commit mới nhất. Mọi lệnh ghi price_rules cũng khoá dòng này trước.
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

    // 3. Tính giá ở server theo phút qua mọi khung giá (BR-07, design pricing 2.9) và tạo đơn.
    //    Thiếu phút nào chưa có giá → 422 NO_PRICE_RULE, không tạo đơn.
    const totalPrice = await quoteBookingPrice(tx, courtId, startAt, endAt);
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
  }, LOCKING_TX_OPTIONS);
};
