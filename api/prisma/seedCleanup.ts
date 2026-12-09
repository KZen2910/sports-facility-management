import type { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

// Xoá đơn cho dọn dữ liệu seed / test / e2e. Ứng dụng KHÔNG bao giờ xoá đơn: khoá ngoại
// booking_moves.booking_id là RESTRICT (ADR-0021) để lịch sử dời không biến mất theo đơn, nên chỗ nào
// dọn dữ liệu phải xoá lịch sử dời của các đơn đó trước, rồi mới xoá đơn.
export const deleteBookings = async (args: {
  where: Prisma.BookingWhereInput;
}): Promise<{ count: number }> => {
  const rows = await prisma.booking.findMany({ where: args.where, select: { id: true } });
  const ids = rows.map((r) => r.id);
  if (ids.length > 0) await prisma.bookingMove.deleteMany({ where: { bookingId: { in: ids } } });
  return prisma.booking.deleteMany({ where: { id: { in: ids } } });
};
