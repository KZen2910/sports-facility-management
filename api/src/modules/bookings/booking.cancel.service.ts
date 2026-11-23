import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  CANCELLABLE_STATUSES,
  classifyCancelFailure,
  earliestCancellableStart,
} from "./booking.cancel.rules";
import { bookingNotFound } from "./booking.errors";
import { type MyBookingView, myBookingSelect, toMyBookingViews } from "./booking.mine.service";

// Huỷ đơn (design my-account 2.3, ADR-0009). Đặt ở module bookings để bước 8 (check-in) và bước 9
// (Quản lý huỷ hộ) dùng lại cùng mẫu.
//
// MỘT câu UPDATE có điều kiện, autocommit, KHÔNG transaction, KHÔNG khoá sân / khách:
//   UPDATE bookings SET status='CANCELLED', cancelled_at=?, cancelled_by=?, updated_at=?
//   WHERE id=? AND user_id=? AND status IN ('PENDING','CONFIRMED') AND start_at >= now + 24h
// InnoDB khoá X đúng 1 dòng theo khoá chính rồi đánh giá lại điều kiện trên bản mới nhất đã commit:
// 2 yêu cầu huỷ song song → yêu cầu sau chờ khoá dòng, thấy CANCELLED → 0 dòng (BR-09). Huỷ chỉ
// GIẢI PHÓNG chỗ / hạn mức nên không cần khoá sân hay khách: đặt sân song song chỉ có thể thấy
// đơn cũ (409 / 422, thử lại được), không bao giờ đặt trùng hay vượt 10 đơn.
// Thứ tự khoá toàn hệ thống: courts → venues / sports → users → dòng bookings (theo khoá chính).
// Huỷ chỉ giữ một khoá dòng bookings và không xin khoá nào khác; cancelled_by là enum, không khoá
// ngoại (không lấy khoá S trên users) [TL-3].
//
// KHÔNG lọc / join isActive của sân, cụm [Q-QA-06]: huỷ đơn ở cụm / sân ngừng hoạt động vẫn được.

// Ai huỷ. Bước 9 (Quản lý huỷ hộ) thêm "ADMIN" vào union và vào bảng dưới; TypeScript bắt buộc
// mọi `kind` có giá trị cancelled_by tương ứng.
export type CancelActorKind = "CUSTOMER";
export type CancelActorInput = { userId: number; kind: CancelActorKind };

export const CANCELLED_BY: Record<CancelActorKind, CancelActor> = {
  CUSTOMER: CancelActor.CUSTOMER,
};

export const cancelBooking = async ({
  bookingId,
  actor,
  now = new Date(),
}: {
  bookingId: number;
  actor: CancelActorInput;
  now?: Date;
}): Promise<MyBookingView> => {
  const { userId } = actor;
  const { count } = await prisma.booking.updateMany({
    where: {
      id: bookingId,
      userId, // đơn của người khác khớp 0 dòng → 404 giống đơn không tồn tại [Q8]
      status: { in: CANCELLABLE_STATUSES },
      startAt: { gte: earliestCancellableStart(now) }, // so tới mili giây [Q-QA-01]
    },
    data: {
      status: BookingStatus.CANCELLED,
      cancelledAt: now,
      cancelledBy: CANCELLED_BY[actor.kind],
    },
  });

  if (count === 1) {
    const row = await prisma.booking.findFirst({
      where: { id: bookingId, userId },
      select: myBookingSelect,
    });
    // Không thể xảy ra (đơn không bị xoá); phòng hờ để không trả 200 rỗng
    if (!row) throw bookingNotFound();
    const [view] = await toMyBookingViews([row], userId, now);
    if (!view) throw bookingNotFound();
    return view;
  }

  // 0 dòng: đọc lại SAU khi câu UPDATE đã xong nên thấy trạng thái mới nhất, phân loại theo BR-07.
  // Không trả bất kỳ dữ liệu nào của đơn trong lỗi.
  const current = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: { status: true, startAt: true },
  });
  const failure = classifyCancelFailure(current, now);
  if (failure.unclassified) {
    // Chỉ mã đơn, không dữ liệu cá nhân
    console.warn(
      `[booking.cancel] không phân loại được lý do huỷ thất bại, bookingId=${bookingId}`,
    );
  }
  throw failure.error;
};
