// instrument PHẢI là import đầu tiên (Sentry khởi tạo trước khi nạp express)
import "./instrument";
import { env } from "./config/env";
import { app } from "./app";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";

const server = app.listen(env.PORT, () => {
  logger.info(`API chạy tại http://localhost:${env.PORT}/api/health`);
  if (env.apiDocsEnabled) logger.info(`Tài liệu API: http://localhost:${env.PORT}/api/docs`);
});

// Tắt gọn gàng: ngừng nhận request mới rồi đóng kết nối DB.
const shutdown = () => {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
