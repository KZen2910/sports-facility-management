import { Role } from "../generated/prisma/enums";

// Người xem là tài khoản demo chỉ đọc (DEMO_READONLY_EMAILS, my-account M1) hay không, và id các tài
// khoản seed (admin-bookings, review bảo mật C-1 / TB-1). Bản demo công khai dùng chung mật khẩu
// demo nên ai cũng đăng nhập được Quản lý / Nhân viên demo; khách thật đăng ký trên bản demo không
// được để lộ email, số điện thoại, hay bị người lạ huỷ đơn.
//
// File này THUẦN (không đọc env / DB) vì view và schema import nó – test parity của web nạp thẳng
// schema API. Hàm đọc DB: loadDemoViewer (lib/loadDemoViewer.ts), createDemoReadonlyGuard
// (lib/demoGuard.ts).

export type DemoViewer = {
  isDemo: boolean;
  seedUserIds: ReadonlySet<number>;
};

export const NOT_DEMO: DemoViewer = { isDemo: false, seedUserIds: new Set() };

// Chuẩn hoá danh sách email (cắt khoảng trắng, chữ thường, bỏ phần tử rỗng). Email trong DB đã lưu
// chữ thường (auth BR-02).
export const emailSet = (emails: readonly string[]): ReadonlySet<string> =>
  new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean));

// Vai trò seed tự được coi là demo (review bảo mật people H-1).
const SEED_ROLES_ALWAYS_DEMO: ReadonlySet<Role> = new Set([Role.STAFF, Role.ADMIN]);

// MỘT NGUỒN SỰ THẬT cho "tài khoản này có phải tài khoản demo không" (people H-1, 2026-11-24).
// Dùng ở guard chặn ghi (demoGuard: /api/me, people) và loadDemoViewer (che liên hệ ở admin-bookings,
// people, /api/staff; chặn huỷ hộ / check-in đơn khách thật).
//   - Chế độ demo TẮT (`demoEmails` rỗng: máy dev, test, bản không phải demo) → luôn false.
//   - Chế độ demo BẬT → true khi email nằm trong DEMO_READONLY_EMAILS, HOẶC là tài khoản seed
//     (SEED_ACCOUNT_EMAILS) có vai trò STAFF / ADMIN. Lý do: seed đặt mật khẩu công khai cho mọi tài
//     khoản seed; quên thêm một nhân viên / Quản lý seed (như staff2@) vào biến môi trường là để lộ
//     liên hệ khách thật và cho người lạ đổi mật khẩu tài khoản dùng chung. Khách seed (khach2@,
//     khach-ngung@) không tự thành demo: không xem được dữ liệu người khác, quyết định giữ như cũ.
//   - Vai trò đọc từ DB (không phải từ danh sách): seed luôn ghi đè vai trò về đúng giá trị seed.
export const isDemoAccount = (
  user: { email: string; role: Role },
  demoEmails: ReadonlySet<string>,
  seedEmails: ReadonlySet<string>,
): boolean => {
  if (demoEmails.size === 0) return false;
  const email = user.email.toLowerCase();
  return demoEmails.has(email) || (seedEmails.has(email) && SEED_ROLES_ALWAYS_DEMO.has(user.role));
};

// Che liên hệ của khách `userId` với người xem này không: chỉ khi người xem là demo VÀ khách không
// phải tài khoản seed.
export const hidesContactOf = (viewer: DemoViewer, userId: number): boolean =>
  viewer.isDemo && !viewer.seedUserIds.has(userId);

// Phạm vi đơn người xem này được XUẤT ra file (excel-export Q5, design 2.8): Quản lý demo chỉ được
// xuất đơn của tài khoản seed → mảng id (mọi câu đọc của file thêm `user_id IN (…)`); người xem thường
// → null (không lọc). Một định nghĩa duy nhất cho đếm, tổng hợp và danh sách. Mảng có thể rỗng
// (chế độ demo bật nhưng chưa seed): nơi gọi bỏ qua câu đọc, không sinh `IN ()`.
export const demoUserScope = (viewer: DemoViewer): readonly number[] | null =>
  viewer.isDemo ? [...viewer.seedUserIds] : null;
