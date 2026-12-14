// Danh mục chi phí (admin-analytics BR-14, Q4): 8 mục cố định, nhãn tiếng Việt. Chép đúng từ API
// (api/src/lib/expenseCategory.ts); lib/validation/expenses.parity.test.ts so lại thứ tự và nhãn.

export const EXPENSE_CATEGORIES = [
  "ELECTRICITY",
  "WATER",
  "LABOR",
  "RENT",
  "MAINTENANCE",
  "SUPPLIES",
  "MARKETING",
  "OTHER",
] as const;

export type ExpenseCategoryCode = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Readonly<Record<ExpenseCategoryCode, string>> = {
  ELECTRICITY: "Điện",
  WATER: "Nước",
  LABOR: "Nhân công",
  RENT: "Thuê mặt bằng",
  MAINTENANCE: "Bảo trì – sửa chữa",
  SUPPLIES: "Dụng cụ – vật tư",
  MARKETING: "Marketing",
  OTHER: "Khác",
};

export const expenseCategoryLabel = (code: string): string =>
  (EXPENSE_CATEGORY_LABELS as Record<string, string>)[code] ?? code;
