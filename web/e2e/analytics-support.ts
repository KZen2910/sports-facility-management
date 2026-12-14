import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { vnDate } from "./support";

// Hỗ trợ E2E admin-analytics: kỳ trọn tháng hiện tại, thao tác chi phí qua API, dọn dữ liệu. File này
// không phải spec (không có test) nên không bị chạy riêng.

type Data<T> = { data: T };

/** Tháng hiện tại giờ VN: "2026-12", ngày đầu và cuối. */
export function currentMonth(): { month: string; from: string; to: string } {
  const month = vnDate(0).slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month, from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** Xoá mọi khoản chi của một cụm trong một tháng qua API (dọn sau test; không phụ thuộc kết quả test). */
export async function clearExpenses(
  admin: APIRequestContext,
  month: string,
  venueId: number,
): Promise<void> {
  const res = await admin.get(`/api/admin/expenses?month=${month}&venueId=${venueId}`);
  if (res.status() !== 200) return;
  const body = (await res.json()) as Data<{
    venues: { items: { id: number; version: number }[] }[];
  }>;
  for (const venue of body.data.venues) {
    for (const item of venue.items) {
      await admin.delete(`/api/admin/expenses/${item.id}?version=${item.version}`);
    }
  }
  await admin.delete(`/api/admin/expenses/no-expense?month=${month}&venueId=${venueId}`);
}

/** Thêm một khoản chi qua API, trả id. */
export async function addExpense(
  admin: APIRequestContext,
  input: { month: string; venueId: number; category: string; amount: string; note?: string },
): Promise<number> {
  const res = await admin.post("/api/admin/expenses", { data: input });
  expect(res.status(), "POST /api/admin/expenses").toBe(201);
  return ((await res.json()) as Data<{ id: number }>).data.id;
}

export const frontToast = (page: Page) => page.locator('[data-sonner-toast][data-front="true"]');

/** Hộp "Thêm chi phí": điền và bấm Lưu. */
export async function fillExpenseForm(
  page: Page,
  values: { venueId: number; category: string; amount: string; note?: string },
): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Thêm chi phí" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Cụm sân").selectOption(String(values.venueId));
  await dialog.getByLabel("Danh mục").selectOption(values.category);
  await dialog.getByLabel("Số tiền (₫)").fill(values.amount);
  if (values.note) await dialog.getByLabel("Ghi chú").fill(values.note);
  await dialog.getByRole("button", { name: "Lưu" }).click();
}
