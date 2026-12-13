import { MediaPurpose } from "../../generated/prisma/enums";
import { MEDIA_PROFILES } from "./mediaLimits";

// URL hiển thị (design 3.4): chèn transform cố định sau `/image/upload/` của URL gốc Cloudinary.
// Chạy lại không chèn đôi; URL không phải Cloudinary giữ nguyên.
const UPLOAD_PREFIX = /^(https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/)(.+)$/;

// `purpose` mặc định = ảnh cụm sân (hành vi cũ); avatar / ảnh bìa dùng transform riêng (account-tabs 2.4).
export const mediaDisplayUrl = (
  url: string,
  purpose: MediaPurpose = MediaPurpose.VENUE_PHOTO,
): string => {
  const transform = MEDIA_PROFILES[purpose].transform;
  const match = UPLOAD_PREFIX.exec(url);
  if (!match) return url;
  const [, prefix, rest] = match;
  if (rest === undefined || rest.startsWith(`${transform}/`)) return url;
  return `${prefix}${transform}/${rest}`;
};
