import { z } from "zod";
import { CHECK_IN_CODE_MAX_LENGTH } from "./checkInCode";

// POST /api/staff/check-in-codes/verify – body { code }. Chỉ kiểm kiểu và độ dài (≤ 100 ký tự);
// đúng / sai định dạng và chữ ký do service quyết định (400 INVALID_CHECK_IN_CODE), không phân biệt lý do.
export const verifyCheckInCodeSchema = z.object({
  code: z.string().max(CHECK_IN_CODE_MAX_LENGTH, "Mã quá dài"),
});

export type VerifyCheckInCodeInput = z.infer<typeof verifyCheckInCodeSchema>;
