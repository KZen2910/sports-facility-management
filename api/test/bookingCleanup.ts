// Dọn đơn trong test: xoá booking_moves trước bookings (khoá ngoại RESTRICT, ADR-0021)
export { deleteBookings } from "../prisma/seedCleanup";
