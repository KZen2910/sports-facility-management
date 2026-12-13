import { Prisma } from "../../generated/prisma/client";
import { MediaPurpose, Role } from "../../generated/prisma/enums";
import { AppError, forbidden, sessionExpired } from "../../lib/errors";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isTrue } from "../../lib/rawSql";
import { type PublicUser, publicUserSelect, toPublicUser } from "../auth/auth.service";
import { MEDIA_MESSAGES } from "../media/media.messages";
import { uploadImage } from "../media/media.service";

// Ảnh hồ sơ (account-tabs design 2.4, 2.5, ADR-0029): "tải là áp dụng". Thứ tự khoá cố định
// users → media_assets (id tăng dần), cùng chiều với venues → media_assets; job dọn chỉ khoá
// media_assets nên không có vòng chờ. KHÔNG gọi Cloudinary khi đang giữ khoá.

export type ProfileImagePurpose =
  typeof MediaPurpose.USER_AVATAR | typeof MediaPurpose.PROFILE_COVER;

type LockedUser = {
  id: number;
  role: Role;
  isActive: unknown;
  avatarMediaId: number | null;
  coverMediaId: number | null;
};

const storageFailed = () => new AppError(502, "MEDIA_STORAGE_FAILED", MEDIA_MESSAGES.storageFailed);

const isCover = (purpose: ProfileImagePurpose) => purpose === MediaPurpose.PROFILE_COVER;

// Khoá dòng users rồi kiểm lại trong khoá: còn tài khoản, còn hoạt động, ảnh bìa chỉ ADMIN / STAFF
const lockUser = async (
  tx: Prisma.TransactionClient,
  userId: number,
  purpose: ProfileImagePurpose,
): Promise<{ current: number | null }> => {
  const rows = await tx.$queryRaw<LockedUser[]>`
    SELECT id, role, is_active AS isActive, avatar_media_id AS avatarMediaId,
      cover_media_id AS coverMediaId
    FROM users WHERE id = ${userId} FOR UPDATE`;
  const user = rows[0];
  if (!user || !isTrue(user.isActive)) throw sessionExpired();
  if (isCover(purpose) && user.role === Role.CUSTOMER) throw forbidden();
  return { current: isCover(purpose) ? user.coverMediaId : user.avatarMediaId };
};

const readPublicUser = async (userId: number): Promise<PublicUser> => {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  if (!row) throw sessionExpired();
  return toPublicUser(row);
};

const setColumn = (
  tx: Prisma.TransactionClient,
  userId: number,
  purpose: ProfileImagePurpose,
  mediaId: number | null,
) =>
  tx.user.update({
    where: { id: userId },
    data: isCover(purpose) ? { coverMediaId: mediaId } : { avatarMediaId: mediaId },
    select: { id: true },
  });

export type SetProfileImageInput = {
  userId: number;
  purpose: ProfileImagePurpose;
  file: Buffer;
  storage: ImageStorage;
  storageTimeoutMs?: number;
};

export const setProfileImage = async ({
  userId,
  purpose,
  file,
  storage,
  storageTimeoutMs,
}: SetProfileImageInput): Promise<{ user: PublicUser; mediaId: number; bytes: number }> => {
  // 1. Kiểm + mã hoá lại + lưu Cloudinary, ngoài transaction → ảnh PENDING
  const uploaded = await uploadImage({
    file,
    userId,
    purpose,
    storage,
    ...(storageTimeoutMs === undefined ? {} : { storageTimeoutMs }),
  });

  // 2. Transaction ngắn: ảnh mới ATTACHED, ảnh cũ DETACHED. Lỗi ở đây → ảnh mới nằm PENDING (job dọn
  // sau 24 giờ), ảnh cũ không đổi.
  await prisma.$transaction(async (tx) => {
    const { current } = await lockUser(tx, userId, purpose);
    const ids = [...new Set([uploaded.mediaId, ...(current === null ? [] : [current])])].sort(
      (a, b) => a - b,
    );
    await tx.$queryRaw`SELECT id, status FROM media_assets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;

    const attached = await tx.$executeRaw`
      UPDATE media_assets SET status = 'ATTACHED', owner_id = ${userId},
        attached_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
      WHERE id = ${uploaded.mediaId} AND status = 'PENDING' AND purpose = ${purpose}
        AND uploaded_by_id = ${userId}`;
    // Job dọn vừa nhận ảnh (không thể xảy ra trong 24 giờ): rollback
    if (attached === 0) throw storageFailed();

    if (current !== null && current !== uploaded.mediaId) {
      await tx.$executeRaw`
        UPDATE media_assets SET status = 'DETACHED', detached_at = UTC_TIMESTAMP(3),
          updated_at = UTC_TIMESTAMP(3)
        WHERE id = ${current} AND status = 'ATTACHED'`;
    }
    await setColumn(tx, userId, purpose, uploaded.mediaId);
  }, LOCKING_TX_OPTIONS);

  return { user: await readPublicUser(userId), mediaId: uploaded.mediaId, bytes: uploaded.bytes };
};

// DELETE: gỡ ảnh (về chữ cái đầu / nền mặc định). Cột đã NULL vẫn thành công (idempotent).
export const removeProfileImage = async (
  userId: number,
  purpose: ProfileImagePurpose,
): Promise<PublicUser> => {
  await prisma.$transaction(async (tx) => {
    const { current } = await lockUser(tx, userId, purpose);
    if (current === null) return;
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${current} FOR UPDATE`;
    await tx.$executeRaw`
      UPDATE media_assets SET status = 'DETACHED', detached_at = UTC_TIMESTAMP(3),
        updated_at = UTC_TIMESTAMP(3)
      WHERE id = ${current} AND status = 'ATTACHED'`;
    await setColumn(tx, userId, purpose, null);
  }, LOCKING_TX_OPTIONS);
  return readPublicUser(userId);
};
