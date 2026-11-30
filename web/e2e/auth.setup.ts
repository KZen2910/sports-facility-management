import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD } from "./env";

// Đăng nhập mỗi vai trò MỘT lần (gọi API qua web như trình duyệt) rồi lưu cookie phiên vào
// e2e/.auth/*.json; các test khác dùng lại bằng storageState, không đăng nhập lại. Đăng nhập đúng không
// bị tính vào giới hạn đăng nhập của API (chỉ đếm lần sai), nhưng đỡ tốn request và nhanh hơn.
for (const [role, account] of Object.entries(ACCOUNTS)) {
  setup(`đăng nhập ${role}`, async ({ request }) => {
    const response = await request.post("/api/auth/login", {
      data: { email: account.email, password: DEMO_PASSWORD },
    });
    expect(response.status(), `đăng nhập ${account.email}`).toBe(200);
    await request.storageState({ path: account.file });
  });
}
