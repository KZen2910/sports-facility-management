// Nhận diện trình duyệt / hệ điều hành từ User-Agent (account-tabs design 9.4.6). Tự viết, không dùng
// thư viện (ua-parser-js bản 2 là AGPL). Chỉ cần nhãn gần đúng để người dùng nhận ra thiết bị; nhận
// sai không ảnh hưởng an toàn. Không nhận ra → null. Không log UA.
//
// Chống ReDoS / chuỗi dài: cắt 512 ký tự trước khi chạy; mọi regex đều phẳng (không lồng lượng từ).

export const UA_MAX_LENGTH = 512;
export const UA_LABEL_MAX = 30;

export type ParsedUserAgent = { browser: string | null; os: string | null };

// Thứ tự quan trọng: Edge / Opera / Samsung / Cốc Cốc đều chứa "Chrome"; Chrome chứa "Safari".
const BROWSERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\b/, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\bcoc_coc_browser\//, "Cốc Cốc"],
  [/\bZalo\b/i, "Zalo"],
  [/\bFxiOS\/|\bFirefox\//, "Firefox"],
  [/\bCriOS\/|\bChrome\//, "Chrome"],
  [/\bSafari\//, "Safari"],
];

// iOS trước macOS (UA iPhone chứa "like Mac OS X"); Android trước Linux (UA Android chứa "Linux")
const SYSTEMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bWindows\b/, "Windows"],
  [/\biPhone\b|\biPad\b|\biPod\b/, "iOS"],
  [/\bAndroid\b/, "Android"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bMac OS X\b|\bMacintosh\b/, "macOS"],
  [/\bLinux\b|\bX11\b/, "Linux"],
];

const firstMatch = (ua: string, table: ReadonlyArray<readonly [RegExp, string]>): string | null => {
  for (const [pattern, label] of table) {
    if (pattern.test(ua)) return label.slice(0, UA_LABEL_MAX);
  }
  return null;
};

export const parseUserAgent = (ua: string | undefined | null): ParsedUserAgent => {
  if (typeof ua !== "string" || ua === "") return { browser: null, os: null };
  const text = ua.slice(0, UA_MAX_LENGTH);
  return { browser: firstMatch(text, BROWSERS), os: firstMatch(text, SYSTEMS) };
};
