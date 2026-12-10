import { afterEach, describe, expect, it } from "vitest";
import { AI_DAILY_TURNS_CUSTOMER, AI_DAILY_TURNS_GUEST } from "./ai.config";
import { AiQuota, resetAtOf } from "./ai.quota";

// TC-079: lượt theo ngày VN. Mốc 00:00 giờ VN = 17:00 UTC hôm trước.
const at = (iso: string) => new Date(iso);

afterEach(() => {
  delete process.env["TZ"];
});

describe.each(["UTC", "America/New_York"])("TC-079 AiQuota (TZ=%s)", (tz) => {
  it("lượt mở lại đúng 00:00 giờ VN: 23:59:59 còn tính ngày cũ, 00:00:00 là ngày mới", () => {
    process.env["TZ"] = tz;
    const quota = new AiQuota();
    const before = at("2026-12-10T16:59:59.000Z"); // 23:59:59 giờ VN 10/12
    const after = at("2026-12-10T17:00:00.000Z"); // 00:00:00 giờ VN 11/12
    for (let i = 0; i < AI_DAILY_TURNS_GUEST; i++) quota.consume("ip:1", before);
    expect(quota.remaining("ip:1", "guest", before)).toBe(0);
    expect(quota.remaining("ip:1", "guest", after)).toBe(AI_DAILY_TURNS_GUEST);
  });

  it("resetAt là 00:00 giờ VN của ngày kế tiếp (UTC)", () => {
    process.env["TZ"] = tz;
    expect(resetAtOf(at("2026-12-10T07:05:00.000Z")).toISOString()).toBe(
      "2026-12-10T17:00:00.000Z",
    );
    expect(resetAtOf(at("2026-12-10T16:59:59.000Z")).toISOString()).toBe(
      "2026-12-10T17:00:00.000Z",
    );
    expect(resetAtOf(at("2026-12-10T17:00:00.000Z")).toISOString()).toBe(
      "2026-12-11T17:00:00.000Z",
    );
  });
});

describe("AiQuota – hạn mức và khoá", () => {
  const now = at("2026-12-10T07:05:00.000Z");

  it("khách 30 lượt, vãng lai 10 lượt, mỗi khoá đếm riêng", () => {
    const quota = new AiQuota();
    expect(quota.view("user:1", "customer", now).limit).toBe(AI_DAILY_TURNS_CUSTOMER);
    expect(quota.view("1.2.3.4", "guest", now).limit).toBe(AI_DAILY_TURNS_GUEST);
    quota.consume("user:1", now);
    expect(quota.remaining("user:1", "customer", now)).toBe(29);
    expect(quota.remaining("user:2", "customer", now)).toBe(30);
  });

  it("remaining không âm khi vượt", () => {
    const quota = new AiQuota();
    for (let i = 0; i < 40; i++) quota.consume("x", now);
    expect(quota.remaining("x", "customer", now)).toBe(0);
  });

  it("view có resetAt dạng ISO UTC", () => {
    expect(new AiQuota().view("x", "guest", now).resetAt).toBe("2026-12-10T17:00:00.000Z");
  });
});
