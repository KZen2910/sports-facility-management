import { isE2eDatabaseUrl } from "./databaseName";

// Tham số của api/scripts/e2e-reset-code.ts (helper E2E chèn mã đặt lại mật khẩu đã biết, TQ-6). Tách ra để
// test thuần (không DB). Không in mã.
export const DEFAULT_EXPIRES_IN_SECONDS = 600;
const MAX_EXPIRES_IN_SECONDS = 24 * 3600;

export type ResetCodeArgs = { email: string; code: string; expiresInSeconds: number };

export const parseResetCodeArgs = (
  argv: readonly string[],
  databaseUrl: string | undefined,
): ResetCodeArgs => {
  if (!isE2eDatabaseUrl(databaseUrl)) {
    throw new Error('DATABASE_URL phải trỏ tới database có tên kết thúc "_e2e"');
  }
  const [rawEmail, code, rawExpires] = argv;
  const email = rawEmail?.trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Thiếu hoặc sai <email>");
  if (!code || !/^\d{6}$/.test(code)) throw new Error("<code> phải gồm đúng 6 chữ số");
  let expiresInSeconds = DEFAULT_EXPIRES_IN_SECONDS;
  if (rawExpires !== undefined) {
    if (!/^-?\d+$/.test(rawExpires)) throw new Error("[expiresInSeconds] phải là số nguyên");
    expiresInSeconds = Number(rawExpires);
    if (Math.abs(expiresInSeconds) > MAX_EXPIRES_IN_SECONDS) {
      throw new Error("[expiresInSeconds] quá lớn");
    }
  }
  return { email, code, expiresInSeconds };
};
