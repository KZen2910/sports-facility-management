// Tách tên database từ DATABASE_URL (phần path). Dùng chung cho khoá an toàn E2E: script
// e2e-prepare và kiểm tra E2E_RELAX_RATE_LIMIT trong envSchema. Không in / trả lại URL.
export const E2E_DATABASE_SUFFIX = "_e2e";

export const databaseNameOf = (url: string | undefined): string => {
  if (!url) return "";
  try {
    return new URL(url).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
};

export const isE2eDatabaseUrl = (url: string | undefined): boolean =>
  databaseNameOf(url).endsWith(E2E_DATABASE_SUFFIX);
