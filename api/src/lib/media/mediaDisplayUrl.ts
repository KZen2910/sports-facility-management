import { DISPLAY_TRANSFORM } from "./mediaLimits";

// URL hiển thị (design 3.4): chèn transform cố định sau `/image/upload/` của URL gốc Cloudinary.
// Chạy lại không chèn đôi; URL không phải Cloudinary giữ nguyên.
const UPLOAD_PREFIX = /^(https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/)(.+)$/;

export const mediaDisplayUrl = (url: string): string => {
  const match = UPLOAD_PREFIX.exec(url);
  if (!match) return url;
  const [, prefix, rest] = match;
  if (rest === undefined || rest.startsWith(`${DISPLAY_TRANSFORM}/`)) return url;
  return `${prefix}${DISPLAY_TRANSFORM}/${rest}`;
};
