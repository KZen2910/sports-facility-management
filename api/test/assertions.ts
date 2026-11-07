import { expect } from "vitest";

// TC-140: response không bao giờ chứa mật khẩu hay chuỗi băm (BR-05, BR-14).
const FORBIDDEN_KEYS = ["passwordHash", "password_hash", "password", "confirmPassword"];

const collectKeys = (value: unknown, keys: string[] = []): string[] => {
  if (Array.isArray(value)) value.forEach((v) => collectKeys(v, keys));
  else if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      keys.push(k);
      collectKeys(v, keys);
    }
  }
  return keys;
};

export const expectNoSecrets = (body: unknown) => {
  const keys = collectKeys(body);
  for (const k of FORBIDDEN_KEYS) expect(keys).not.toContain(k);
  expect(JSON.stringify(body ?? null)).not.toMatch(/\$2[aby]\$/);
};
