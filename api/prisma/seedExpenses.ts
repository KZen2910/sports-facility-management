import type { ExpenseCategory } from "../src/generated/prisma/enums";
import { addMonthsToMonthStart } from "../src/modules/admin-dashboard/dashboard.periods";
import { vietnamDateString } from "../src/utils/time";

// Chi phí mẫu cho trang thống kê admin (design admin-analytics 3.3, BR-16, Q10). Hàm THUẦN (không đọc
// DB, không đọc giờ máy): seed.ts nạp các cụm seed rồi gọi planVenueExpenses. Sinh khoản chi cho MỌI
// cụm seed ở THÁNG TRƯỚC và THÁNG NÀY (giờ VN), nên demo không hiện cảnh báo "chưa nhập chi phí".
// Số tiền là số tròn nghìn, theo quy mô cụm (số sân con đang hoạt động): cụm lớn có lãi, cụm một sân
// lỗ nhẹ (demo nhãn "Lỗ"). Thêm một khoản điện tách 2 hoá đơn (một danh mục có nhiều khoản).

export type ExpenseSeedVenue = { id: number; name: string; activeCourtCount: number };

export type PlannedExpense = {
  venueId: number;
  month: string; // "yyyy-MM"
  category: ExpenseCategory;
  amount: number; // VND nguyên, tròn nghìn
  note: string | null;
};

// Doanh thu ước tính của đơn mẫu mỗi sân con đang hoạt động mỗi tháng (đơn mẫu trang tổng quan: 2–5
// đơn / sân / ngày). Chỉ dùng để chọn quy mô chi phí và để test kiểm "có cụm lỗ".
export const ESTIMATED_MONTHLY_REVENUE_PER_COURT = 12_000_000;
const BASE_EXPENSE = 10_000_000;
const EXPENSE_PER_COURT = 2_500_000;

// Chi phí tháng của một cụm theo số sân con đang hoạt động: 1 sân → 12.500.000 (lớn hơn doanh thu ước
// tính 12.000.000 nên lỗ nhẹ); 2 sân → 15.000.000 so với 24.000.000 nên có lãi
export const monthlyExpenseOf = (activeCourtCount: number): number =>
  BASE_EXPENSE + EXPENSE_PER_COURT * activeCourtCount;

const THOUSAND = 1_000;
const roundThousand = (n: number): number => Math.round(n / THOUSAND) * THOUSAND;

// Tỷ trọng các danh mục chính (Σ = 1); phần dư làm tròn dồn vào Thuê mặt bằng để tổng đúng
const SHARES: ReadonlyArray<[ExpenseCategory, number, string | null]> = [
  ["LABOR", 0.25, "Lương nhân viên sân"],
  ["WATER", 0.05, "Hoá đơn nước"],
  ["MAINTENANCE", 0.08, "Bảo trì mặt sân, thay lưới"],
];
const ELECTRICITY_SHARE = 0.12; // tách thành 1–2 hoá đơn

export const currentAndPreviousMonth = (now: Date): [string, string] => {
  const current = `${vietnamDateString(now).slice(0, 7)}-01`;
  return [addMonthsToMonthStart(current, -1).slice(0, 7), current.slice(0, 7)];
};

export const planVenueExpenses = ({
  now,
  venues,
}: {
  now: Date;
  venues: readonly ExpenseSeedVenue[];
}): PlannedExpense[] => {
  const planned: PlannedExpense[] = [];
  const months = currentAndPreviousMonth(now);
  venues.forEach((venue, venueIndex) => {
    for (const month of months) {
      const total = monthlyExpenseOf(venue.activeCourtCount);
      const rows: PlannedExpense[] = [];
      const push = (category: ExpenseCategory, amount: number, note: string | null) =>
        rows.push({ venueId: venue.id, month, category, amount, note });
      for (const [category, share, note] of SHARES)
        push(category, roundThousand(total * share), note);
      const electricity = roundThousand(total * ELECTRICITY_SHARE);
      // Cụm đầu tiên: điện tách 2 hoá đơn (một danh mục có nhiều khoản)
      if (venueIndex === 0) {
        const first = roundThousand(electricity * 0.6);
        push("ELECTRICITY", first, "Hoá đơn điện kỳ 1");
        push("ELECTRICITY", electricity - first, "Hoá đơn điện kỳ 2");
      } else {
        push("ELECTRICITY", electricity, "Hoá đơn điện");
      }
      // Thỉnh thoảng thêm dụng cụ – vật tư (cụm số lẻ, tháng này)
      if (venueIndex % 2 === 1 && month === months[1]) {
        push("SUPPLIES", 1_500_000, "Bóng và lưới thay mới");
      }
      const others = rows.reduce((s, r) => s + r.amount, 0);
      const rentBase = total - others;
      // Thuê mặt bằng = phần còn lại của tổng (luôn > 0 và tròn nghìn)
      planned.push(
        {
          venueId: venue.id,
          month,
          category: "RENT",
          amount: rentBase,
          note: "Tiền thuê mặt bằng",
        },
        ...rows,
      );
    }
  });
  return planned;
};
