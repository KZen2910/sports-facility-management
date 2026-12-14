import { AppError } from "../../lib/errors";

// Mã lỗi riêng của chi phí (design admin-analytics 2.11)
export const expenseNotFound = () =>
  new AppError(404, "EXPENSE_NOT_FOUND", "Khoản chi phí không còn tồn tại");
export const expenseChanged = () =>
  new AppError(409, "EXPENSE_CHANGED", "Khoản chi phí vừa được người khác sửa, vui lòng tải lại");
export const expenseMonthHasItems = () =>
  new AppError(409, "EXPENSE_MONTH_HAS_ITEMS", "Cụm sân này đã có khoản chi phí trong tháng");
