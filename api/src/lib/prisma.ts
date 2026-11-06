import { PrismaClient } from "@prisma/client";

// Một PrismaClient dùng chung cho cả app (mỗi client giữ một connection pool riêng).
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
