// Đọc biến môi trường cho next.config.ts và lib/auth.ts. Hàm thuần (nhận env làm tham số) để test được.
// next.config.ts import file này bằng đường dẫn tương đối: không dùng alias "@/" và không import gói
// chỉ chạy trong Next ở đây.

type Env = Record<string, string | undefined>;

const DEFAULT_API_URL = "http://localhost:5000";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Địa chỉ API (bỏ "/" cuối). TH-B: khi `NODE_ENV=production` và có `INTERNAL_API_KEY`, server Next gửi
 * khoá bí mật trong header `x-internal-key` tới API, nên `API_URL` bắt buộc `https://` để khoá không đi
 * qua mạng dạng chữ thường. Ngoại lệ: `localhost` / `127.0.0.1` (CI chạy `next build` / `next start` trên
 * cùng máy với API). Sai thì ném lỗi (dừng build / khởi động), chỉ in tên biến, không in khoá.
 */
export function resolveApiUrl(env: Env): string {
  const raw = (env.API_URL ?? DEFAULT_API_URL).trim().replace(/\/+$/, "");

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`API_URL không phải URL hợp lệ (ví dụ: ${DEFAULT_API_URL}).`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("API_URL phải bắt đầu bằng http:// hoặc https://.");
  }

  const sendsInternalKey = env.NODE_ENV === "production" && Boolean(env.INTERNAL_API_KEY);
  if (sendsInternalKey && url.protocol !== "https:" && !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      "API_URL phải dùng https:// khi NODE_ENV=production và có INTERNAL_API_KEY " +
        "(khoá nội bộ được gửi kèm mỗi request tới API). Chỉ localhost / 127.0.0.1 được dùng http://.",
    );
  }
  return raw;
}

/**
 * Hostname được phép mở `next dev` ngoài localhost (ví dụ IP LAN để thử trên điện thoại), từ biến tuỳ
 * chọn `DEV_ALLOWED_ORIGINS` tách bằng dấu phẩy. Chấp nhận cả dạng có scheme / cổng và chỉ giữ hostname,
 * vì Next chỉ so khớp hostname (tài liệu allowedDevOrigins).
 */
export function parseDevOrigins(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => item.replace(/^[a-z]+:\/\//i, "").replace(/[/:].*$/, ""))
    .filter(Boolean);
}
