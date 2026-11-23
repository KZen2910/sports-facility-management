// Tài khoản do `prisma/seed.ts` tạo (bản demo công khai, mật khẩu chung trong docs/api/README.md).
// Dùng để phân biệt dữ liệu mẫu với khách thật khi người xem là tài khoản demo chỉ đọc
// (admin-bookings, review bảo mật C-1 / TB-1):
//   - liên hệ (email, số điện thoại) của tài khoản seed được hiện đủ; của người khác bị che;
//   - Quản lý demo chỉ huỷ hộ đơn / chuỗi của tài khoản seed.
// Chọn DANH SÁCH CỐ ĐỊNH thay vì "email đuôi @demo.local": đăng ký không chặn đuôi đó, ai cũng tạo
// được `x@demo.local` rồi được coi là dữ liệu mẫu. Bốn email này đã tồn tại sau khi seed (email
// unique) nên không ai đăng ký lại được. seed.ts kiểm mọi tài khoản nó tạo đều nằm trong danh sách.
export const SEED_ACCOUNT_EMAILS: readonly string[] = [
  "admin@demo.local",
  "staff@demo.local",
  "customer@demo.local",
  "khach2@demo.local",
];
