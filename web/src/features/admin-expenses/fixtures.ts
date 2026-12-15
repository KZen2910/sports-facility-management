import type { ExpenseItem, ExpensesData, ExpenseVenue } from "./types";

// Dữ liệu mẫu cho test web trang Chi phí (khớp response E1 của design 2.11; "bây giờ" 14/12/2026 10:05 VN).

export const item = (over: Partial<ExpenseItem> = {}): ExpenseItem => ({
  id: 15,
  category: "ELECTRICITY",
  amount: "4500000",
  note: "Hoá đơn EVN",
  version: 1,
  updatedAt: "2026-12-14T03:05:00.000Z",
  updatedBy: { id: 1, name: "Quản lý" },
  ...over,
});

export const venue = (over: Partial<ExpenseVenue> = {}): ExpenseVenue => ({
  id: 2,
  name: "Cụm A",
  isActive: true,
  status: "ENTERED",
  total: "4500000",
  items: [item()],
  ...over,
});

export const expensesData = (
  venues: ExpenseVenue[] = [venue()],
  total = "4500000",
): ExpensesData => ({
  month: "2026-12",
  total,
  venues,
});

export const MIXED = expensesData(
  [
    venue(),
    venue({ id: 3, name: "Cụm B", status: "MISSING", total: "0", items: [] }),
    venue({ id: 4, name: "Cụm C", status: "NO_EXPENSE", total: "0", items: [] }),
  ],
  "4500000",
);
