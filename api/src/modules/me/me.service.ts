import bcrypt from "bcryptjs";
import { type Role, SessionRevokeReason } from "../../generated/prisma/enums";
import { hub } from "../../lib/realtime/hub";
import { revokeUserSessions } from "../../lib/sessions/sessions";
import { AppError, conflict, sessionExpired } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isRecordNotFound } from "../../lib/prismaErrors";
import {
  BCRYPT_ROUNDS,
  type PublicUser,
  publicUserSelect,
  toPublicUser,
} from "../auth/auth.service";
import { revokeAllTokens } from "../mcp/mcpTokens.service";
import { toDbDate } from "../../utils/time";
import type { ChangePasswordInput, UpdateProfileInput } from "./me.schema";

// Hồ sơ và đổi mật khẩu của người đang đăng nhập (design my-account 2.4, 2.5). Mọi vai trò.
// userId luôn lấy từ phiên. Không log mật khẩu, hash, token (BR-11).

export const invalidCurrentPassword = () =>
  new AppError(422, "INVALID_CURRENT_PASSWORD", "Mật khẩu hiện tại không đúng");

export const passwordChangeConflict = () =>
  conflict("PASSWORD_CHANGE_CONFLICT", "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang");

// PATCH /api/me – thay cả họ tên và số điện thoại [TL-8]; thiếu số → xoá (AC-04.3). Ngày sinh, giới
// tính: thiếu = giữ. Một câu theo khoá chính. Chỉ ghi các cột này: email, vai trò, mật khẩu, ảnh không
// đổi qua route này.
export const updateProfile = async (
  userId: number,
  input: UpdateProfileInput,
): Promise<PublicUser> => {
  try {
    const row = await prisma.user.update({
      where: { id: userId },
      data: {
        name: input.name,
        phone: input.phone ?? null,
        // Thiếu = giữ nguyên (TQ-3); null = xoá; chuỗi → nửa đêm UTC của ngày lịch
        ...(input.birthDate === undefined
          ? {}
          : { birthDate: input.birthDate === null ? null : toDbDate(input.birthDate) }),
        ...(input.gender === undefined ? {} : { gender: input.gender }),
      },
      select: publicUserSelect,
    });
    return toPublicUser(row);
  } catch (err) {
    // Tài khoản bị xoá giữa lúc requireAuth và lúc ghi → mất phiên (errorHandler xoá cookie)
    if (isRecordNotFound(err)) throw sessionExpired();
    throw err;
  }
};

export type ChangedSession = { id: number; role: Role; tokenVersion: number; sessionId: string };

// POST /api/me/password (ADR-0008). `user.tokenVersion` là giá trị requireAuth vừa đọc (= `tv` của
// cookie đang dùng).
//   1. đọc hash + token_version (không còn tài khoản → 401 SESSION_EXPIRED)
//   2. token_version đã khác giá trị của phiên → một lần đổi khác vừa commit sau requireAuth →
//      409 PASSWORD_CHANGE_CONFLICT NGAY, trước bcrypt: không so với hash mới của người khác (nếu
//      so thì ra 422 và bị đếm vào limiter oan) và đỡ ~70 ms
//   3. so mật khẩu hiện tại; sai → 422 (không 401: 401 làm web chuyển /login – BR-11)
//   4. băm mật khẩu mới NGOÀI mọi khoá (bcrypt ~70 ms)
//   5. ghi có điều kiện: WHERE id AND token_version = giá trị của phiên, tăng 1. 0 dòng → một lần
//      đổi khác vừa commit trước → 409 PASSWORD_CHANGE_CONFLICT, KHÔNG xoá cookie [Q-QA-02]
//      CÙNG transaction: thu hồi mọi token MCP của người này (mcp-server BR-04). UPDATE users trước
//      (giữ khoá dòng), thu hồi token sau: xếp hàng đúng với POST /api/me/mcp-tokens (khoá users)
//   6. trả tokenVersion mới để controller cấp cookie mới cho phiên hiện tại
export const changePassword = async (
  user: { id: number; role: Role; tokenVersion: number; sessionId: string },
  input: ChangePasswordInput,
): Promise<ChangedSession> => {
  const stored = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true, tokenVersion: true },
  });
  if (!stored) throw sessionExpired();
  if (stored.tokenVersion !== user.tokenVersion) throw passwordChangeConflict();

  const matches = await bcrypt.compare(input.currentPassword, stored.passwordHash);
  if (!matches) throw invalidCurrentPassword();

  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  const changed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: user.id, tokenVersion: user.tokenVersion },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    if (count === 0) return false;
    await revokeAllTokens(tx, user.id);
    // ADR-0030: thu hồi mọi phiên KHÁC (cookie mới giữ `sid` cũ nên phiên hiện tại vẫn là một dòng).
    // Thứ tự khoá users → mcp_tokens → sessions.
    await revokeUserSessions(tx, user.id, {
      except: user.sessionId,
      reason: SessionRevokeReason.PASSWORD_CHANGED,
    });
    return true;
  }, LOCKING_TX_OPTIONS);
  if (!changed) throw passwordChangeConflict();

  // Sau commit: đóng luồng SSE của các phiên khác
  hub.closeUserSessions(user.id, { except: user.sessionId });
  // Luồng của phiên hiện tại còn mở: nhận token_version mới (S2, notification-center)
  hub.updateTokenVersion(user.id, user.sessionId, user.tokenVersion + 1);
  return {
    id: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion + 1,
    sessionId: user.sessionId,
  };
};
