// Nạp ĐẦU TIÊN trong server.ts (trước express): Sentry cần khởi tạo trước khi các module khác được
// nạp. Không có SENTRY_DSN thì không làm gì.
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { initSentry } from "./lib/sentry";

const enabled = initSentry({
  dsn: env.SENTRY_DSN,
  environment: env.SENTRY_ENVIRONMENT,
  release: env.SENTRY_RELEASE,
});
// Không log DSN
if (enabled) logger.info({ environment: env.SENTRY_ENVIRONMENT }, "Sentry đã bật");
