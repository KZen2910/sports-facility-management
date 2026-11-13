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
 * SITE_URL khi chạy production (bảo mật T-1). proxy.ts dựng Location chuyển hướng (/login?next=…)
 * từ SITE_URL, canonical / Open Graph / sitemap cũng vậy; thiếu hoặc sai mà lặng lẽ dùng
 * http://localhost:3000 thì bản deploy chuyển khách sang localhost và khai báo sai trang với Google.
 * Production: bắt buộc origin http(s) hợp lệ, không đường dẫn / query / hash / tài khoản → sai thì ném
 * lỗi (dừng `next build` / `next start`). Môi trường khác: không kiểm, lib/site.ts tự mặc định
 * http://localhost:3000. Trả về giá trị đã bỏ "/" cuối, hoặc undefined khi không kiểm.
 */
export function assertSiteUrl(env: Env): string | undefined {
  if (env.NODE_ENV !== "production") return undefined;
  const example = "ví dụ SITE_URL=https://datsan.example.com";
  const raw = env.SITE_URL?.trim().replace(/\/+$/, "");
  if (!raw) {
    throw new Error(
      `Thiếu SITE_URL khi NODE_ENV=production (${example}). Mỗi môi trường (bản preview, tên miền ` +
        "khác) cần SITE_URL của chính nó.",
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`SITE_URL không phải URL hợp lệ (${example}).`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("SITE_URL phải bắt đầu bằng http:// hoặc https://.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(
      `SITE_URL chỉ gồm giao thức + tên miền (+ cổng), không có đường dẫn, query hay tài khoản (${example}).`,
    );
  }
  return raw;
}

/** Bỏ scheme, cổng, đường dẫn; IPv6 trong ngoặc vuông giữ nguyên dạng `[::1]` như `URL.hostname`. */
function toHostname(item: string): string {
  const rest = item.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  if (rest.startsWith("[")) {
    const end = rest.indexOf("]");
    return end > 1 ? rest.slice(0, end + 1).toLowerCase() : "";
  }
  return rest.replace(/[/:?#].*$/, "").toLowerCase();
}

/**
 * Wildcard quá rộng: `*`, `**`, `*.*`, hay `*.com` (ít hơn 2 nhãn cụ thể). Cho phép thì trang lạ bất kỳ
 * tải được `/_next/*` và HMR của dev server. Giữ wildcard có tên miền cụ thể như `*.example.com`.
 */
function isTooBroad(hostname: string): boolean {
  if (!hostname.includes("*")) return false;
  const concreteLabels = hostname
    .split(".")
    .filter((label) => label !== "" && !label.includes("*"));
  return concreteLabels.length < 2;
}

/**
 * Hostname được phép mở `next dev` ngoài localhost (ví dụ IP LAN để thử trên điện thoại), từ biến tuỳ
 * chọn `DEV_ALLOWED_ORIGINS` tách bằng dấu phẩy. Chấp nhận cả dạng có scheme / cổng và chỉ giữ hostname,
 * vì Next chỉ so khớp hostname (tài liệu allowedDevOrigins). Mục wildcard quá rộng bị bỏ và cảnh báo
 * một lần qua `warn`.
 */
export function parseDevOrigins(
  value: string | undefined,
  warn: (message: string) => void = console.warn,
): string[] {
  if (!value) return [];
  const hostnames = value
    .split(",")
    .map((item) => toHostname(item.trim()))
    .filter(Boolean);

  const rejected = hostnames.filter(isTooBroad);
  if (rejected.length > 0) {
    warn(
      `DEV_ALLOWED_ORIGINS: bỏ qua ${rejected.join(", ")} vì wildcard quá rộng ` +
        "(mọi trang lạ sẽ tải được JS dev và HMR). Ghi hostname cụ thể hoặc dạng *.example.com.",
    );
  }
  return hostnames.filter((hostname) => !isTooBroad(hostname));
}
