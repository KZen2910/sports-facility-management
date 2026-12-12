// Cấu hình ảnh tải lên ở web (media-upload design 3.4). Web chỉ biết TÊN cloud (không phải bí mật),
// không bao giờ có khoá API / secret của Cloudinary (TC-719). Hàm thuần, không import gói của Next:
// next.config.ts import file này bằng đường dẫn tương đối.

/** Tên cloud hợp lệ: chữ thường không dấu, số, "_" và "-" (1–64 ký tự). Khác → coi như chưa cấu hình. */
const CLOUD_NAME_PATTERN = /^[a-z0-9_-]{1,64}$/;

export const CLOUDINARY_HOST = "res.cloudinary.com";

/** Tên cloud đã kiểm; thiếu / sai định dạng → null (không ném lỗi: build không được sập vì thiếu biến). */
export function parseCloudName(value: string | undefined): string | null {
  const name = value?.trim();
  return name && CLOUD_NAME_PATTERN.test(name) ? name : null;
}

/** Tên cloud đang cấu hình ở web (biến NEXT_PUBLIC được Next thay bằng giá trị lúc build). */
export const configuredCloudName = (): string | null =>
  parseCloudName(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME);

export type MediaRemotePattern = {
  protocol: "https";
  hostname: string;
  pathname: string;
};

/** `images.remotePatterns` của next.config.ts: chỉ ảnh đã tải lên cloud của dự án; chưa cấu hình → []. */
export function mediaRemotePatterns(cloudName: string | null | undefined): MediaRemotePattern[] {
  const name = parseCloudName(cloudName ?? undefined);
  return name
    ? [{ protocol: "https", hostname: CLOUDINARY_HOST, pathname: `/${name}/image/upload/**` }]
    : [];
}

/**
 * URL ảnh tải lên có nằm trong phạm vi cho phép không: https, đúng host Cloudinary, đúng cloud của dự án,
 * dưới /image/upload/, không tài khoản / cổng. Khác → false (hiển thị như không có ảnh, không ô vỡ,
 * `next/image` không ném lỗi host lạ).
 */
export function isAllowedMediaUrl(
  url: unknown,
  cloudName: string | null = configuredCloudName(),
): boolean {
  if (typeof url !== "string" || cloudName === null) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    parsed.hostname === CLOUDINARY_HOST &&
    parsed.port === "" &&
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.pathname.startsWith(`/${cloudName}/image/upload/`) &&
    parsed.pathname.length > `/${cloudName}/image/upload/`.length
  );
}
