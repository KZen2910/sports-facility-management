// Tên file tải về (design excel-export 4, BR-11). Ưu tiên `filename*` rồi `filename` của header
// Content-Disposition; mọi tên đều phải qua kiểm tra chặt (chỉ [a-z0-9._-], đuôi .xlsx, không `..`,
// không tên dành riêng của Windows) vì tên này đi vào thuộc tính `download` của thẻ <a>. Không đạt
// thì dùng tên tự dựng theo BR-11, giống hàm exportFileName của API.

export const EXPORT_FILE_PREFIX = "bao-cao-dat-san";

const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*\.xlsx$/;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/;
const SAFE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Tên file tự dựng: bao-cao-dat-san[_slug cụm]_từ_đến.xlsx (chỉ nhận ngày và slug đúng dạng). */
export function fallbackFileName(from: string, to: string, venueSlug?: string | null): string {
  const parts = [EXPORT_FILE_PREFIX];
  if (venueSlug && SAFE_SLUG.test(venueSlug)) parts.push(venueSlug);
  if (SAFE_DATE.test(from)) parts.push(from);
  if (SAFE_DATE.test(to)) parts.push(to);
  return `${parts.join("_")}.xlsx`;
}

function isSafeName(name: string): boolean {
  return SAFE_NAME.test(name) && !name.includes("..") && !WINDOWS_RESERVED.test(name);
}

const decode = (value: string): string | null => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

function fromExtended(header: string): string | null {
  const match = /filename\*\s*=\s*([^;]+)/i.exec(header);
  if (!match) return null;
  const value = match[1].trim();
  const quote = /^([A-Za-z0-9-]+)'[^']*'(.*)$/.exec(value);
  return quote ? decode(quote[2]) : null;
}

function fromPlain(header: string): string | null {
  const match = /filename\s*=\s*(?:"([^"]*)"|([^;\s]+))/i.exec(header);
  if (!match) return null;
  return match[1] ?? match[2] ?? null;
}

/** Tên file từ Content-Disposition; header thiếu hoặc tên không an toàn → `fallback`. */
export function resolveFileName(header: string | null, fallback: string): string {
  if (header) {
    for (const candidate of [fromExtended(header), fromPlain(header)]) {
      if (candidate !== null && isSafeName(candidate)) return candidate;
    }
  }
  return fallback;
}
