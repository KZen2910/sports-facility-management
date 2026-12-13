import { describe, expect, it } from "vitest";
import { UA_LABEL_MAX, parseUserAgent } from "./userAgent";

// account-tabs TC-968: nhãn gần đúng, không nhận ra → null, mỗi nhãn ≤ 30 ký tự, không ReDoS.
const CASES: Array<[string, string, string | null, string | null]> = [
  [
    "Chrome Windows",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Chrome",
    "Windows",
  ],
  [
    "Edge Windows",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
    "Edge",
    "Windows",
  ],
  [
    "Safari iPhone",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    "Safari",
    "iOS",
  ],
  [
    "Chrome iPhone",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1",
    "Chrome",
    "iOS",
  ],
  [
    "Firefox Linux",
    "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
    "Firefox",
    "Linux",
  ],
  [
    "Cốc Cốc",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) coc_coc_browser/116.0.200 Chrome/110.0.5481.200 Safari/537.36",
    "Cốc Cốc",
    "Windows",
  ],
  [
    "Samsung Internet",
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
    "Samsung Internet",
    "Android",
  ],
  [
    "Chrome Android",
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
    "Chrome",
    "Android",
  ],
  [
    "Safari macOS",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
    "Safari",
    "macOS",
  ],
  [
    "Opera",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 OPR/111.0.0.0",
    "Opera",
    "Windows",
  ],
  [
    "Zalo trong ứng dụng",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/12345",
    "Zalo",
    "iOS",
  ],
  [
    "Chrome ChromeOS",
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Chrome",
    "ChromeOS",
  ],
];

describe("parseUserAgent", () => {
  it.each(CASES)("%s", (_name, ua, browser, os) => {
    expect(parseUserAgent(ua)).toEqual({ browser, os });
  });

  it("rỗng / thiếu / rác → null", () => {
    for (const ua of [undefined, null, "", "curl/8.0", "xyz 123"]) {
      expect(parseUserAgent(ua)).toEqual({ browser: null, os: null });
    }
  });

  it("nhãn không dài quá giới hạn", () => {
    for (const [, ua] of CASES) {
      const { browser, os } = parseUserAgent(ua);
      expect((browser ?? "").length).toBeLessThanOrEqual(UA_LABEL_MAX);
      expect((os ?? "").length).toBeLessThanOrEqual(UA_LABEL_MAX);
    }
  });

  it("chuỗi 10 KB chạy dưới 5 ms (cắt 512 ký tự, không ReDoS)", () => {
    const attacks = [
      "a".repeat(10_000),
      `Mozilla/5.0 ${"(".repeat(5_000)}`,
      "Chrome/".repeat(2_000),
    ];
    for (const ua of attacks) {
      const start = performance.now();
      parseUserAgent(ua);
      expect(performance.now() - start).toBeLessThan(5);
    }
  });

  it("chỉ đọc 512 ký tự đầu", () => {
    const ua = `${"x".repeat(520)} Firefox/127.0`;
    expect(parseUserAgent(ua).browser).toBeNull();
  });
});
