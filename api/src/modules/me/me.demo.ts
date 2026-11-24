// Tài khoản demo chỉ đọc (design my-account 2.9, review bảo mật M1): PATCH /api/me và
// POST /api/me/password trả 403 DEMO_ACCOUNT_READONLY với email trong DEMO_READONLY_EMAILS.
// Guard dùng chung nằm ở lib/demoGuard.ts (people BE-4 tách ra, thêm tham số câu thông báo);
// my-account dùng câu mặc định. Export lại cho nơi gọi cũ.
export { demoAccountReadonly } from "../../lib/errors";
export { createDemoReadonlyGuard } from "../../lib/demoGuard";
