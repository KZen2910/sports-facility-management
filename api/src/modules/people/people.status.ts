import type { Prisma } from "../../generated/prisma/client";
import { type Role, SessionRevokeReason } from "../../generated/prisma/enums";
import { hub } from "../../lib/realtime/hub";
import { revokeUserSessions } from "../../lib/sessions/sessions";
import type { AppError } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { accountStatusChanged } from "./people.errors";

// Ngừng / mở lại tài khoản (people 2.8, 2.11, ADR-0012): MỘT câu UPDATE có điều kiện.
//   ngừng:  SET is_active = false, token_version = token_version + 1
//           WHERE id = ? AND role = ? AND is_active = true   (mọi phiên chết ở request kế tiếp)
//   mở lại: SET is_active = true WHERE id = ? AND role = ? AND is_active = false
//           (KHÔNG tăng token_version, KHÔNG đổi mật khẩu – phiên cũ vẫn hỏng, AC-07.3)
// `role` nằm trong câu ghi: Quản lý (kể cả chính mình) không bao giờ bị khoá (BR-07).
// KHÔNG đóng SSE ở đây (đang trong transaction, có thể rollback): người gọi đóng SAU commit (L-1).
// Trả true khi đổi đúng 1 dòng. `client`: prisma (autocommit) hoặc tx (ngừng kèm huỷ đơn).
export const setAccountStatus = async (
  client: Prisma.TransactionClient,
  id: number,
  role: Role,
  isActive: boolean,
): Promise<boolean> => {
  const { count } = await client.user.updateMany({
    where: { id, role, isActive: !isActive },
    data: isActive ? { isActive: true } : { isActive: false, tokenVersion: { increment: 1 } },
  });
  // ADR-0030: ngừng tài khoản tăng token_version nên phải thu hồi cả dòng sessions (cùng client). Mở lại
  // tài khoản giữ nguyên: phiên cũ đã bị thu hồi.
  if (count === 1 && !isActive) {
    await revokeUserSessions(client, id, { reason: SessionRevokeReason.ADMIN });
  }
  return count === 1;
};

// Ngừng / mở lại ngoài transaction của người gọi: bọc trong MỘT transaction để câu ghi users và câu thu
// hồi sessions cùng khoá theo thứ tự users → sessions (tránh deadlock với đặt lại mật khẩu, ADR-0030).
export const setAccountStatusAtomic = async (
  id: number,
  role: Role,
  isActive: boolean,
): Promise<boolean> => {
  const changed = await prisma.$transaction(
    (tx) => setAccountStatus(tx, id, role, isActive),
    LOCKING_TX_OPTIONS,
  );
  // Sau commit (L-1): rollback thì không đóng luồng của người dùng vẫn đang hoạt động
  if (changed && !isActive) hub.closeUserSessions(id);
  return changed;
};

// Câu ghi khớp 0 dòng → phân loại (đọc SAU câu ghi, thấy bản mới nhất): không có / sai vai trò →
// 404 của route; còn lại (trạng thái đã là giá trị muốn đặt) → 409 ACCOUNT_STATUS_CHANGED. Luôn ném.
export const assertStatusChanged = async (
  id: number,
  role: Role,
  notFound: () => AppError,
): Promise<never> => {
  const row = await prisma.user.findUnique({
    where: { id },
    select: { role: true, isActive: true },
  });
  if (!row || row.role !== role) throw notFound();
  throw accountStatusChanged();
};
