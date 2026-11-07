import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client";

// Prisma 7 kết nối database qua driver adapter. MySQL dùng adapter MariaDB (tương thích MySQL 8).
// Tách DATABASE_URL (mysql://user:pass@host:port/db) thành các trường adapter cần.
const createAdapter = () => {
  const raw = process.env["DATABASE_URL"];
  if (!raw) throw new Error("Thiếu biến môi trường DATABASE_URL");
  const url = new URL(raw);

  return new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 10,
    // MySQL 8 mặc định dùng caching_sha2_password; khi kết nối không có SSL (máy dev, CI)
    // cần cho phép lấy public key của server để đăng nhập lần đầu.
    allowPublicKeyRetrieval: true,
  });
};

// Một PrismaClient dùng chung cho cả app (mỗi client giữ một connection pool riêng).
export const prisma = new PrismaClient({
  adapter: createAdapter(),
  // Không bật mức "error": mọi lỗi truy vấn đều được ném lên code gọi. Lỗi đã xử lý (ví dụ P2002
  // → 409 EMAIL_TAKEN) không nên in ra log; lỗi chưa xử lý đi tới errorHandler và được log dạng
  // tóm tắt (không có tham số truy vấn như email, passwordHash).
  log: ["warn"],
});
