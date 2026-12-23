// instrument PHẢI là import đầu tiên (Sentry khởi tạo trước khi nạp express)
import "./instrument";
import { env } from "./config/env";
import { app } from "./app";
import { logger } from "./lib/logger";
import { hub } from "./lib/realtime/hub";
import { publicHub } from "./lib/realtime/public-hub";
import { prisma } from "./lib/prisma";
import { startChatMaintenance } from "./modules/chat/chat.maintenance";
import { startSessionMaintenance } from "./lib/sessions/sessions.maintenance";
import { startPasswordResetMaintenance } from "./modules/auth/passwordReset.maintenance";
import { startNotificationsMaintenance } from "./modules/notifications/notifications.maintenance";
import { startMediaMaintenance } from "./modules/media/media.maintenance";

const server = app.listen(env.PORT, () => {
  logger.info(`API chạy tại http://localhost:${env.PORT}/api/health`);
  if (env.apiDocsEnabled) logger.info(`Tài liệu API: http://localhost:${env.PORT}/api/docs`);
});

// Job tự kết thúc cuộc chat 24 giờ, xoá 90 ngày (chat.maintenance.ts). Chạy trong API, chỉ 1 instance.
const maintenance = startChatMaintenance();
// Job dọn ảnh tải lên mồ côi / đã gỡ sau 24 giờ (media.maintenance.ts); không làm gì khi chưa bật Cloudinary.
const mediaMaintenance = startMediaMaintenance();
// Job xoá phiên đăng nhập hết hạn / thu hồi quá 30 ngày (lib/sessions/sessions.maintenance.ts)
const sessionMaintenance = startSessionMaintenance();
// Job xoá mã OTP đặt lại mật khẩu quá 24 giờ (modules/auth/passwordReset.maintenance.ts)
const passwordResetMaintenance = startPasswordResetMaintenance();
// Job xoá thông báo trong web quá 30 ngày (modules/notifications/notifications.maintenance.ts)
const notificationsMaintenance = startNotificationsMaintenance();

// Tắt gọn gàng: báo `rotate` cho mọi luồng SSE TRƯỚC server.close() (nếu không close chờ luồng tới
// 90 giây), ngừng nhận request mới rồi đóng kết nối DB.
// Chỉ chạy một lần: SIGINT rồi SIGTERM liên tiếp không gọi server.close hai lần (review 3.1)
let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  maintenance.stop();
  mediaMaintenance.stop();
  sessionMaintenance.stop();
  passwordResetMaintenance.stop();
  notificationsMaintenance.stop();
  hub.shutdown();
  publicHub.shutdown();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
