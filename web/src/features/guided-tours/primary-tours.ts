import type { Role } from "@/lib/roles";
import type { TourId } from "./config";

// Bài chính của từng vai trò (AC-02.2). Tách khỏi config.ts để chunk gợi ý lần đầu chỉ cần 3 mã này,
// không kéo cả file cấu hình 10 bài (design 4.3). Chỉ `import type` từ config nên không có chi phí chạy.
export const PRIMARY_TOUR: Record<Role, TourId> = {
  CUSTOMER: "book-once",
  STAFF: "staff-checkin",
  ADMIN: "admin-pricing",
};
