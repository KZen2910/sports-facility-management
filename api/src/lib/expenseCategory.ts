import { ExpenseCategory } from "../generated/prisma/enums";

// Danh mục chi phí (admin-analytics BR-14, Q4): danh sách CỐ ĐỊNH, thứ tự này cũng là thứ tự sắp xếp
// khi hiển thị và thứ tự phá hoà của phương pháp phần dư lớn nhất (ADR-0032). Web có bản giống hệt
// (kiểm bằng test parity).
export const EXPENSE_CATEGORIES = [
  ExpenseCategory.ELECTRICITY,
  ExpenseCategory.WATER,
  ExpenseCategory.LABOR,
  ExpenseCategory.RENT,
  ExpenseCategory.MAINTENANCE,
  ExpenseCategory.SUPPLIES,
  ExpenseCategory.MARKETING,
  ExpenseCategory.OTHER,
] as const;

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  ELECTRICITY: "Điện",
  WATER: "Nước",
  LABOR: "Nhân công",
  RENT: "Thuê mặt bằng",
  MAINTENANCE: "Bảo trì – sửa chữa",
  SUPPLIES: "Dụng cụ – vật tư",
  MARKETING: "Marketing",
  OTHER: "Khác",
};

// Vị trí trong danh sách cố định (để sắp xếp ổn định)
export const expenseCategoryIndex = (c: ExpenseCategory): number => EXPENSE_CATEGORIES.indexOf(c);
