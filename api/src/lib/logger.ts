import pino, { type DestinationStream, type Logger, type LoggerOptions } from "pino";
import { env } from "../config/env";

// Logger dùng chung của API (plan 6.5, bước 14). Thay cho console.*:
// - production: một dòng JSON mỗi bản ghi (Railway / Render đọc được, lọc theo level);
// - development: pino-pretty (devDependency) cho dễ đọc; không cài được thì vẫn in JSON;
// - test: ghi vào bộ nhớ, không in ra màn hình; test đọc bằng captureLogs().
// Không bao giờ log body request, mật khẩu, token, cookie, nội dung .env. REDACT_PATHS là lưới an
// toàn cuối cùng: lỡ truyền object có các khoá này thì giá trị bị thay bằng "[REDACTED]".

export const REDACT_CENSOR = "[REDACTED]";

// Khoá nhạy cảm, che ở cấp gốc và một cấp lồng (vd. { user: { password } }).
const SENSITIVE_KEYS = [
  "password",
  "passwordHash",
  "currentPassword",
  "newPassword",
  "confirmPassword",
  "token",
  "accessToken",
  "access_token",
  "JWT_SECRET",
  "INTERNAL_API_KEY",
  "SMTP_PASS",
  "SENTRY_DSN",
  "DATABASE_URL",
];

export const REDACT_PATHS: readonly string[] = [
  // Request / response do pino-http ghi (req.headers, res.headers)
  "req.headers.cookie",
  "req.headers.authorization",
  'req.headers["x-internal-key"]',
  // IP người dùng do server Next chuyển tiếp / proxy thêm (T-2, realtime-slots): không ghi vào log
  'req.headers["x-client-ip"]',
  'req.headers["x-forwarded-for"]',
  'res.headers["set-cookie"]',
  // Tên file tải lên (nhập Excel, AC-05.5): web không gửi, nhưng client lạ có thể gửi kèm header
  'req.headers["content-disposition"]',
  'req.headers["x-file-name"]',
  // Object header truyền thẳng vào log
  "headers.cookie",
  "headers.authorization",
  'headers["x-internal-key"]',
  'headers["x-client-ip"]',
  'headers["x-forwarded-for"]',
  'headers["set-cookie"]',
  'headers["content-disposition"]',
  'headers["x-file-name"]',
  // Mã OTP đặt lại mật khẩu (forgot-password-otp): chỉ che `code` bên trong object sự kiện / dữ liệu,
  // KHÔNG che `code` ở gốc hay `err.code` (mã lỗi như P2028 vẫn cần để chẩn đoán)
  "event.code",
  "data.code",
  "input.code",
  "body.code",
  ...SENSITIVE_KEYS,
  ...SENSITIVE_KEYS.map((key) => `*.${key}`),
];

export const buildLoggerOptions = (level: string): LoggerOptions => ({
  level,
  redact: { paths: [...REDACT_PATHS], censor: REDACT_CENSOR },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export const createLogger = (level: string, destination?: DestinationStream): Logger =>
  destination ? pino(buildLoggerOptions(level), destination) : pino(buildLoggerOptions(level));

// ----- Ghi log khi chạy test -----
export type LogEntry = { level: number; msg?: string } & Record<string, unknown>;
type LogListener = (line: string) => void;
const listeners = new Set<LogListener>();
const memoryStream: DestinationStream = {
  write: (line: string) => {
    for (const listener of listeners) listener(line);
  },
};

export const LOG_LEVEL_VALUE = { error: 50, warn: 40, info: 30, debug: 20 } as const;

export type LogCapture = {
  // Dòng JSON thô (đúng như sẽ in ra) – dùng để kiểm "không chứa bí mật"
  lines: string[];
  entries: () => LogEntry[];
  // msg của các bản ghi đúng level (vd. "warn")
  messages: (level: keyof typeof LOG_LEVEL_VALUE) => string[];
  stop: () => void;
};

// Chỉ dùng trong test (NODE_ENV=test): nghe mọi dòng log của `logger` cho tới khi stop().
export const captureLogs = (): LogCapture => {
  const lines: string[] = [];
  const listener: LogListener = (line) => lines.push(line);
  listeners.add(listener);
  const entries = () => lines.map((line) => JSON.parse(line) as LogEntry);
  return {
    lines,
    entries,
    messages: (level) =>
      entries()
        .filter((e) => e.level === LOG_LEVEL_VALUE[level])
        .map((e) => e.msg ?? ""),
    stop: () => {
      listeners.delete(listener);
    },
  };
};

const hasPinoPretty = (): boolean => {
  try {
    require.resolve("pino-pretty");
    return true;
  } catch {
    return false;
  }
};

const createAppLogger = (): Logger => {
  if (env.NODE_ENV === "test") return createLogger(env.LOG_LEVEL, memoryStream);
  if (env.NODE_ENV === "development" && hasPinoPretty()) {
    return pino(
      buildLoggerOptions(env.LOG_LEVEL),
      pino.transport({
        target: "pino-pretty",
        options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" },
      }),
    );
  }
  return createLogger(env.LOG_LEVEL);
};

export const logger: Logger = createAppLogger();
