// Hằng số PWA dùng chung (ui-polish đợt 6, mục 3). Không import code của service worker: public/sw.js
// là file thuần chạy ngoài bundle; lib/pwa-sw.test.ts nạp thẳng file đó để kiểm quy tắc cache.

export const SW_PATH = "/sw.js";
export const OFFLINE_PATH = "/offline";

/** Mã build gắn vào URL đăng ký để mỗi bản build có cache riêng (next.config.ts đặt biến này). */
export const buildId = (): string => process.env.NEXT_PUBLIC_BUILD_ID || "dev";

/** URL đăng ký service worker, kèm mã build (đổi mã build → trình duyệt tải bản mới). */
export const serviceWorkerUrl = (): string => `${SW_PATH}?v=${encodeURIComponent(buildId())}`;

/** Màu theo token: màu nền = --background (sáng), màu thanh = --primary (sáng). */
export const PWA_COLORS = { background: "#ffffff", theme: "#0f6b3a" } as const;
