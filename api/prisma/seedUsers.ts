import { randomBytes } from "node:crypto";
import { Role } from "../src/generated/prisma/enums";

// Mật khẩu chung của tài khoản demo đăng nhập thử được. CHỈ dùng cho dev / demo, không dùng ở môi
// trường thật.
export const DEMO_PASSWORD = "Demo@12345";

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
  // true: mật khẩu DEMO_PASSWORD (tài khoản thử trong README). false: mật khẩu ngẫu nhiên mỗi lần
  // seed, không in ra, không ai biết → không đăng nhập được (admin-dashboard review M-1).
  demoLogin: boolean;
};

export const SEED_USERS: readonly SeedUser[] = [
  {
    email: "admin@demo.local",
    name: "Quản lý Demo",
    role: Role.ADMIN,
    phone: null,
    isActive: true,
    demoLogin: true,
  },
  {
    email: "staff@demo.local",
    name: "Nhân viên Demo",
    role: Role.STAFF,
    phone: null,
    isActive: true,
    demoLogin: true,
  },
  {
    email: "customer@demo.local",
    name: "Khách hàng Demo",
    role: Role.CUSTOMER,
    phone: "0900000000",
    isActive: true,
    demoLogin: true,
  },
  // Khách thứ hai: đơn mẫu cho lưới giờ trống (venue-browse TL-11); bước 6 dùng để kiểm
  // "chỉ xem đơn của mình"
  {
    email: "khach2@demo.local",
    name: "Khách hàng Demo 2",
    role: Role.CUSTOMER,
    phone: "0900000002",
    isActive: true,
    demoLogin: true,
  },
  // people TL-7: nhân viên gán 1 cụm KHÁC staff@ (Bình Minh) để thử gán / gỡ cụm (AC-03.1)
  {
    email: "staff2@demo.local",
    name: "Nhân viên Demo 2",
    role: Role.STAFF,
    phone: "0900000012",
    isActive: true,
    demoLogin: true,
  },
  // people TL-7: khách ĐANG NGỪNG hoạt động (1 đơn đã qua) để thử câu đăng nhập BR-08
  {
    email: "khach-ngung@demo.local",
    name: "Khách Ngừng Demo",
    role: Role.CUSTOMER,
    phone: "0900000003",
    isActive: false,
    demoLogin: true,
  },
  // admin-dashboard (TL-9, Q-QA-01): 3 khách chủ đơn mẫu cho trang tổng quan /admin (tháng trước +
  // tháng này). Không đưa vào bảng tài khoản thử của README. Mật khẩu ngẫu nhiên (review M-1): bản
  // demo không có tài khoản khách đăng nhập được mà README không nhắc tới.
  {
    email: "khach3@demo.local",
    name: "Nguyễn Minh Anh",
    role: Role.CUSTOMER,
    phone: "0900000004",
    isActive: true,
    demoLogin: false,
  },
  {
    email: "khach4@demo.local",
    name: "Trần Quốc Bảo",
    role: Role.CUSTOMER,
    phone: "0900000005",
    isActive: true,
    demoLogin: false,
  },
  {
    email: "khach5@demo.local",
    name: "Lê Thị Cúc",
    role: Role.CUSTOMER,
    phone: "0900000006",
    isActive: true,
    demoLogin: false,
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

// Mật khẩu (chưa hash) seed ghi cho tài khoản: DEMO_PASSWORD, hoặc 32 byte ngẫu nhiên (base64url,
// 43 ký tự) cho tài khoản không dùng để đăng nhập thử. Không bao giờ log giá trị trả về.
export const seedPasswordOf = (
  user: Pick<SeedUser, "demoLogin">,
  random: () => string = () => randomBytes(32).toString("base64url"),
): string => (user.demoLogin ? DEMO_PASSWORD : random());
