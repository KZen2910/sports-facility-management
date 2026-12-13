import { readFile, writeFile } from "node:fs/promises";
import { expect, test as setup } from "@playwright/test";
import { resetPoolCursor } from "./account-pool";
import { ACCOUNTS, DEMO_PASSWORD, E2E_WEB_URL } from "./env";

// Đăng nhập mỗi vai trò MỘT lần (gọi API qua web như trình duyệt) rồi lưu cookie phiên vào
// e2e/.auth/*.json; các test khác dùng lại bằng storageState, không đăng nhập lại. Đăng nhập đúng không
// bị tính vào giới hạn đăng nhập của API (chỉ đếm lần sai), nhưng đỡ tốn request và nhanh hơn.
//
// Hướng dẫn từng bước (guided-tours, Q2): lần đầu đăng nhập trên trình duyệt "sạch" sẽ có bong bóng gợi ý
// chen vào (che nút, đổi focus) làm hỏng mọi E2E khác. Nên storageState còn ghi sẵn localStorage
// `sfc-tours:v1` với noHint = true cho từng tài khoản (khoá "u:<id>", id lấy từ /api/auth/me). Chỉ
// guided-tours.spec.ts tự xoá khoá này khi cần thử gợi ý.
const TOURS_STORAGE_KEY = "sfc-tours:v1";

// Con trỏ tài khoản khách dùng một lần (account-pool.ts) về 0 mỗi lần chạy
setup("đặt lại bộ tài khoản khách thử", () => {
  resetPoolCursor();
});

for (const [role, account] of Object.entries(ACCOUNTS)) {
  setup(`đăng nhập ${role}`, async ({ request }) => {
    const response = await request.post("/api/auth/login", {
      data: { email: account.email, password: DEMO_PASSWORD },
    });
    expect(response.status(), `đăng nhập ${account.email}`).toBe(200);

    const me = await request.get("/api/auth/me");
    expect(me.status(), "GET /api/auth/me").toBe(200);
    const { data } = (await me.json()) as { data: { id: number } | null };
    expect(data, `/api/auth/me của ${account.email}`).not.toBeNull();

    await request.storageState({ path: account.file });

    const state = JSON.parse(await readFile(account.file, "utf8")) as {
      cookies: unknown[];
      origins: Array<{ origin: string; localStorage: Array<{ name: string; value: string }> }>;
    };
    const noHint = JSON.stringify({
      v: 1,
      owners: { [`u:${data?.id}`]: { t: {}, hints: 0, noHint: true, at: Date.now() } },
    });
    state.origins = [
      ...state.origins.filter((origin) => origin.origin !== E2E_WEB_URL),
      { origin: E2E_WEB_URL, localStorage: [{ name: TOURS_STORAGE_KEY, value: noHint }] },
    ];
    await writeFile(account.file, JSON.stringify(state, null, 2), "utf8");
  });
}
