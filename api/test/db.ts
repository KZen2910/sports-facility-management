import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { assertTestDatabaseUrl } from "./load-test-env";

// Tiện ích cho test tích hợp (*.int.test.ts) – cần MySQL thật, database tên "*_test".
// Mỗi test tạo user với email riêng, tiền tố "test-", và dọn sau khi chạy.

export const TEST_EMAIL_PREFIX = "test-";
export const TEST_PASSWORD = "abcd1234";

export const uniqueEmail = (label = "user") =>
  `${TEST_EMAIL_PREFIX}${label}-${randomUUID().slice(0, 8)}@test.local`;

// Gọi trong beforeAll: dừng ngay nếu đang trỏ nhầm database và kiểm tra kết nối được.
export const ensureTestDatabase = async () => {
  const name = assertTestDatabaseUrl();
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (err) {
    throw new Error(
      `Không kết nối được database test "${name}". Test tích hợp cần MySQL: tạo api/.env.test ` +
        `theo api/.env.test.example rồi chạy "npm run test:db:prepare".`,
      { cause: err },
    );
  }
};

export const createUser = async (opts: { role?: Role; email?: string; password?: string } = {}) => {
  const email = opts.email ?? uniqueEmail((opts.role ?? Role.CUSTOMER).toLowerCase());
  return prisma.user.create({
    data: {
      email,
      name: "Người dùng test",
      role: opts.role ?? Role.CUSTOMER,
      passwordHash: await bcrypt.hash(opts.password ?? TEST_PASSWORD, 10),
    },
  });
};

// Xoá mọi user test (và việc, đơn, đơn định kỳ của họ, vì user_id là khoá ngoại). Việc trước:
// tasks.created_by_id là RESTRICT (tasks design 3.1).
export const cleanupTestUsers = async () => {
  const where = { email: { startsWith: TEST_EMAIL_PREFIX } };
  await prisma.task.deleteMany({ where: { OR: [{ createdBy: where }, { assignee: where }] } });
  await prisma.booking.deleteMany({ where: { user: where } });
  await prisma.recurringBooking.deleteMany({ where: { user: where } });
  await prisma.user.deleteMany({ where });
};
