// Cấu hình Prisma CLI (Prisma ORM 7): đường dẫn schema, migration, lệnh seed và URL database.
// Prisma 7 không tự đọc file .env, nên nạp bằng dotenv ở đây.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
