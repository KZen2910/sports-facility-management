import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { clientIp } from "../../middlewares/rateLimit";
import { truncateIp } from "./ip";

// account-tabs TC-967: IP rút gọn; clientIp theo luật tin cậy của clientKey.
describe("truncateIp", () => {
  it.each([
    ["1.2.3.4", "1.2.3.x"],
    ["113.161.72.45", "113.161.72.x"],
    ["::ffff:1.2.3.4", "1.2.3.x"],
    ["2001:db8:abcd:12::1", "2001:db8:abcd::/48"],
    ["2001:0DB8:ABCD:0012:0000:0000:0000:0001", "2001:db8:abcd::/48"],
    ["::1", "0:0:0::/48"],
    ["fe80::1%eth0", "fe80:0:0::/48"],
  ])("%s → %s", (input, expected) => {
    expect(truncateIp(input)).toBe(expected);
  });

  it.each([undefined, null, "", "   ", "abc", "1.2.3", "999.1.1.1", "1.2.3.4.5", "::g"])(
    "%j → null",
    (input) => {
      expect(truncateIp(input)).toBeNull();
    },
  );

  it("không bao giờ trả IP đầy đủ", () => {
    expect(truncateIp("113.161.72.45")).not.toContain("45");
    expect(truncateIp("2001:db8:abcd:12::1")).not.toContain("12");
  });
});

describe("clientIp", () => {
  const req = (ip: string | undefined, headers: Record<string, string> = {}): Request =>
    ({ ip, headers }) as unknown as Request;
  const KEY = "k".repeat(32);

  it("không có khoá nội bộ → req.ip", () => {
    expect(clientIp(req("9.9.9.9", { "x-client-ip": "1.1.1.1" }), undefined)).toBe("9.9.9.9");
  });

  it("khoá nội bộ đúng + x-client-ip hợp lệ → IP đó; sai khoá → req.ip", () => {
    const good = { "x-internal-key": KEY, "x-client-ip": "1.2.3.4" };
    expect(clientIp(req("9.9.9.9", good), KEY)).toBe("1.2.3.4");
    expect(clientIp(req("9.9.9.9", { ...good, "x-internal-key": "sai" }), KEY)).toBe("9.9.9.9");
  });

  it("khoá đúng nhưng thiếu / sai x-client-ip → undefined (không dùng IP của server Next)", () => {
    expect(clientIp(req("9.9.9.9", { "x-internal-key": KEY }), KEY)).toBeUndefined();
    expect(
      clientIp(req("9.9.9.9", { "x-internal-key": KEY, "x-client-ip": "không phải ip" }), KEY),
    ).toBeUndefined();
  });
});
