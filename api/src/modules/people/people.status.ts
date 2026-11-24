import type { Prisma } from "../../generated/prisma/client";
import type { Role } from "../../generated/prisma/enums";
import type { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { accountStatusChanged } from "./people.errors";

// Ngừng / mở lại tài khoản (people 2.8, 2.11, ADR-0012): MỘT câu UPDATE có điều kiện.
//   ngừng:  SET is_active = false, token_version = token_version + 1
//           WHERE id = ? AND role = ? AND is_active = true   (mọi phiên chết ở request kế tiếp)
//   mở lại: SET is_active = true WHERE id = ? AND role = ? AND is_active = false
//           (KHÔNG tăng token_version, KHÔNG đổi mật khẩu – phiên cũ vẫn hỏng, AC-07.3)
// `role` nằm trong câu ghi: Quản lý (kể cả chính mình) không bao giờ bị khoá (BR-07).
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
  return count === 1;
};

// Câu ghi khớp 0 dòng → phân loại (đọc SAU câu ghi, thấy bản mới nhất): không có / sai vai trò →
// 404 của route; còn lại (trạng thái đã là giá trị muốn đặt) → 409 ACCOUNT_STATUS_CHANGED. Luôn ném.
export const assertStatusChanged = async (
  id: number,
  role: Role,
  _isActive: boolean,
  notFound: () => AppError,
): Promise<never> => {
  const row = await prisma.user.findUnique({
    where: { id },
    select: { role: true, isActive: true },
  });
  if (!row || row.role !== role) throw notFound();
  throw accountStatusChanged();
};
