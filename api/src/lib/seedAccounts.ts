// Tài khoản do `prisma/seed.ts` tạo (bản demo công khai, mật khẩu chung trong docs/api/README.md).
// Dùng để phân biệt dữ liệu mẫu với khách thật khi người xem là tài khoản demo chỉ đọc
// (admin-bookings, review bảo mật C-1 / TB-1):
//   - liên hệ (email, số điện thoại) của tài khoản seed được hiện đủ; của người khác bị che;
//   - Quản lý demo chỉ huỷ hộ đơn / chuỗi của tài khoản seed.
// Chọn DANH SÁCH CỐ ĐỊNH thay vì "email đuôi @demo.local": đăng ký không chặn đuôi đó, ai cũng tạo
// được `x@demo.local` rồi được coi là dữ liệu mẫu. Bốn email này đã tồn tại sau khi seed (email
// unique) nên không ai đăng ký lại được. seed.ts kiểm mọi tài khoản nó tạo đều nằm trong danh sách.
// Người lạ đăng ký trước một email seed mới trên bản demo: seed ghi đè vai trò, mật khẩu, trạng thái
// và tăng token_version (people BR-18, Q-QA-05) nên không giữ được quyền vào tài khoản đó.
export const SEED_ACCOUNT_EMAILS: readonly string[] = [
  "admin@demo.local",
  "staff@demo.local",
  "customer@demo.local",
  "khach2@demo.local",
  // people (TL-7): nhân viên thứ hai gán cụm khác staff@ (thử gán / gỡ cụm), khách đang ngừng hoạt
  // động (thử câu đăng nhập ACCOUNT_DISABLED)
  "staff2@demo.local",
  "khach-ngung@demo.local",
  // admin-dashboard (TL-9, Q-QA-01): chủ ~1.000–1.500 đơn mẫu của trang tổng quan, không dùng để
  // đăng nhập thử. Thuộc danh sách để bản demo không che liên hệ và Quản lý demo huỷ hộ / check-in
  // được đơn mẫu như các tài khoản seed khác.
  "khach3@demo.local",
  "khach4@demo.local",
  "khach5@demo.local",
];
