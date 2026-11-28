import type { StaffBooking, StaffSchedule } from "./types";

// Tìm khách trong lịch hôm nay của /staff (design wave5 4.1). Hàm THUẦN, lọc ngay trên dữ liệu đã
// tải (không gọi API): theo tên (không phân biệt hoa thường và dấu tiếng Việt) hoặc chữ số trong
// số điện thoại (bỏ khoảng trắng, dấu chấm, gạch, ngoặc). SĐT đã che ("09******12") chỉ so trên các
// chữ số còn lại và KHÔNG nối hai đoạn số qua phần bị che, nên không dò ra số thật.

/** Số chữ số tối thiểu để coi ô tìm là tìm theo số điện thoại (1–2 chữ số khớp gần như mọi số). */
export const MIN_PHONE_DIGITS = 3;

/** Bỏ dấu tiếng Việt, đ → d, chữ thường, gộp khoảng trắng. "Nguyễn  Đức" → "nguyen duc". */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const PHONE_SEPARATORS = /[\s.\-()]/g;

/** Chữ số của ô tìm nếu ô chỉ gồm chữ số + dấu phân cách, ngược lại null. */
export function queryDigits(query: string): string | null {
  const stripped = query.replace(PHONE_SEPARATORS, "");
  return /^\d+$/.test(stripped) ? stripped : null;
}

/** Số để so: bỏ dấu phân cách; ký tự khác chữ số (dấu * của số đã che, "+") thành "x" để cắt đoạn. */
const comparablePhone = (phone: string): string =>
  phone.replace(PHONE_SEPARATORS, "").replace(/\D/g, "x");

export function customerMatches(
  customer: Pick<StaffBooking["customer"], "name" | "phone">,
  query: string,
): boolean {
  const text = foldText(query);
  if (text === "") return false;
  const digits = queryDigits(query);
  if (digits !== null) {
    return (
      digits.length >= MIN_PHONE_DIGITS &&
      customer.phone !== null &&
      comparablePhone(customer.phone).includes(digits)
    );
  }
  return foldText(customer.name).includes(text);
}

export type CustomerHit = { booking: StaffBooking; courtName: string };

/** Mọi đơn của khách khớp ô tìm, sắp theo giờ bắt đầu rồi tên sân. Ô tìm trống → danh sách rỗng. */
export function findCustomerBookings(schedule: StaffSchedule, query: string): CustomerHit[] {
  if (query.trim() === "") return [];
  const hits: CustomerHit[] = [];
  for (const court of schedule.courts) {
    for (const booking of court.bookings) {
      if (customerMatches(booking.customer, query)) hits.push({ booking, courtName: court.name });
    }
  }
  return hits.sort(
    (a, b) =>
      a.booking.startAt.localeCompare(b.booking.startAt) ||
      a.courtName.localeCompare(b.courtName, "vi"),
  );
}
