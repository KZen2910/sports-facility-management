import type { ExpenseCategoryCode } from "@/lib/expense-category";

// Kiểu dữ liệu API chi phí E1–E6 (design admin-analytics 2.11). Tiền là chuỗi số nguyên.

export type ExpenseStatus = "ENTERED" | "NO_EXPENSE" | "MISSING";

export type ExpenseItem = {
  id: number;
  category: ExpenseCategoryCode;
  amount: string;
  note: string | null;
  version: number;
  updatedAt: string;
  updatedBy: { id: number; name: string };
};

export type ExpenseVenue = {
  id: number;
  name: string;
  isActive: boolean;
  status: ExpenseStatus;
  total: string;
  items: ExpenseItem[];
};

export type ExpensesData = { month: string; total: string; venues: ExpenseVenue[] };

export type ExpenseInput = {
  month: string;
  venueId: number;
  category: ExpenseCategoryCode;
  /** Chuỗi chữ số để không lệch số lớn. */
  amount: string;
  note?: string;
};

export type ExpenseUpdate = {
  version: number;
  category: ExpenseCategoryCode;
  amount: string;
  note: string;
};
