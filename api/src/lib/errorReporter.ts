// Nơi errorHandler báo lỗi 500 ra dịch vụ theo dõi lỗi (Sentry). Tách khỏi lib/sentry.ts để app và
// test không phải nạp @sentry/node (nặng): chỉ src/instrument.ts (server thật) nạp Sentry và đăng ký
// reporter khi có SENTRY_DSN. Chưa đăng ký → không làm gì.

type Reporter = (err: unknown) => void;
let reporter: Reporter | undefined;

export const setErrorReporter = (next: Reporter | undefined): void => {
  reporter = next;
};

export const reportError = (err: unknown): void => {
  if (!reporter) return;
  try {
    reporter(err);
  } catch {
    // Báo lỗi hỏng không được làm hỏng response 500
  }
};
