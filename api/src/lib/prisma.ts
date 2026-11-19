import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client";

// Thời gian tối đa (giây) một câu chờ khoá dòng InnoDB trước khi MySQL báo 1205 (mặc định MySQL là
// 50 giây). Đặt cho mọi kết nối của app qua `initSql`. Phải NHỎ HƠN `timeout` của mọi transaction có
// khoá (LOCKING_TX_OPTIONS): chờ khoá quá lâu thì MySQL huỷ câu đang chờ và trả 1205 (→ 503
// SERVER_BUSY), kết nối được trả về pool ngay; nếu để Prisma cắt transaction trước (P2028) thì câu
// đang chờ vẫn treo trên kết nối tới khi MySQL tự hết hạn. Design pricing 2.12, ADR-0005.
export const LOCK_WAIT_TIMEOUT_SECONDS = 5;

// Tuỳ chọn cho mọi transaction có khoá dòng (đặt sân, đặt chuỗi, ghi bảng giá, sửa sân con / cụm):
// - maxWait 2 giây (mặc định của Prisma) để lấy kết nối và mở transaction;
// - timeout 12 giây = HAI lần chờ khoá, mỗi lần tối đa LOCK_WAIT_TIMEOUT_SECONDS (đặt sân / đặt
//   chuỗi chờ khoá courts rồi khoá users – ADR-0007, ADR-0010) + thời gian làm việc (sao chép bảng
//   giá tối đa 16.800 dòng đo được khoảng 1–1,3 giây, ngưỡng test 2,5 giây – pricing.load.int.test.ts;
//   giao dịch đó chỉ chờ một khoá). Với 10 giây, request chờ ~5 giây ở courts rồi chờ tiếp ở users
//   có thể bị Prisma cắt (P2028) TRƯỚC khi MySQL trả 1205 ở lần chờ thứ hai – đúng trường hợp nêu ở
//   trên: câu đang chờ vẫn treo trên kết nối. 12 giây giữ "1205 luôn tới trước P2028".
// Quá timeout → Prisma P2028 → 503 SERVER_BUSY (errorHandler).
export const LOCKING_TX_OPTIONS = { maxWait: 2_000, timeout: 12_000 } as const;

// Prisma 7 kết nối database qua driver adapter. MySQL dùng adapter MariaDB (tương thích MySQL 8).
// Tách DATABASE_URL (mysql://user:pass@host:port/db) thành các trường adapter cần.
// Export để test đếm câu truy vấn tạo client riêng có log "query" (browse.query.int.test.ts).
export const createAdapter = () => {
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
    initSql: `SET SESSION innodb_lock_wait_timeout = ${LOCK_WAIT_TIMEOUT_SECONDS}`,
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
