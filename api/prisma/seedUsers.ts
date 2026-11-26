import { Role } from "../src/generated/prisma/enums";

// Tài khoản seed (bản demo công khai, mật khẩu chung trong docs/api/README.md). Tách khỏi seed.ts để
// test kiểm không cần DB (seedUsers.test.ts): mọi tài khoản ở đây PHẢI có trong SEED_ACCOUNT_EMAILS
// (src/lib/seedAccounts.ts) – nếu không, khi bật chế độ demo, nhân viên / Quản lý seed có mật khẩu
// công khai lại không bị coi là tài khoản demo (people H-1), và liên hệ của nó bị che như khách thật.
export type SeedUser = {
  email: string;
  name: string;
  role: Role;
  phone: string | null;
  isActive: boolean;
};

export const SEED_USERS: readonly SeedUser[] = [
  {
    email: "admin@demo.local",
    name: "Quản lý Demo",
    role: Role.ADMIN,
    phone: null,
    isActive: true,
  },
  {
    email: "staff@demo.local",
    name: "Nhân viên Demo",
    role: Role.STAFF,
    phone: null,
    isActive: true,
  },
  {
    email: "customer@demo.local",
    name: "Khách hàng Demo",
    role: Role.CUSTOMER,
    phone: "0900000000",
    isActive: true,
  },
  // Khách thứ hai: đơn mẫu cho lưới giờ trống (venue-browse TL-11); bước 6 dùng để kiểm
  // "chỉ xem đơn của mình"
  {
    email: "khach2@demo.local",
    name: "Khách hàng Demo 2",
    role: Role.CUSTOMER,
    phone: "0900000002",
    isActive: true,
  },
  // people TL-7: nhân viên gán 1 cụm KHÁC staff@ (Bình Minh) để thử gán / gỡ cụm (AC-03.1)
  {
    email: "staff2@demo.local",
    name: "Nhân viên Demo 2",
    role: Role.STAFF,
    phone: "0900000012",
    isActive: true,
  },
  // people TL-7: khách ĐANG NGỪNG hoạt động (1 đơn đã qua) để thử câu đăng nhập BR-08
  {
    email: "khach-ngung@demo.local",
    name: "Khách Ngừng Demo",
    role: Role.CUSTOMER,
    phone: "0900000003",
    isActive: false,
  },
  // admin-dashboard (TL-9, Q-QA-01): 3 khách chủ đơn mẫu cho trang tổng quan /admin (tháng trước +
  // tháng này). Không đưa vào bảng tài khoản thử của README.
  {
    email: "khach3@demo.local",
    name: "Nguyễn Minh Anh",
    role: Role.CUSTOMER,
    phone: "0900000004",
    isActive: true,
  },
  {
    email: "khach4@demo.local",
    name: "Trần Quốc Bảo",
    role: Role.CUSTOMER,
    phone: "0900000005",
    isActive: true,
  },
  {
    email: "khach5@demo.local",
    name: "Lê Thị Cúc",
    role: Role.CUSTOMER,
    phone: "0900000006",
    isActive: true,
  },
];

// Email seed không có trong danh sách cố định (so chữ thường). Rỗng = hợp lệ.
export const unlistedSeedEmails = (
  users: readonly { email: string }[],
  listed: readonly string[],
): string[] => {
  const set = new Set(listed.map((e) => e.toLowerCase()));
  return users.map((u) => u.email).filter((e) => !set.has(e.toLowerCase()));
};
