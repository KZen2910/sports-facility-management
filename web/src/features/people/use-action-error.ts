"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { actionErrorOutcome, loginHref } from "./errors";

/**
 * Một chỗ quyết định lỗi ghi nào đóng hộp, lỗi nào giữ hộp (people design 4.3, dùng ở cả 4 hộp:
 * thêm nhân viên, gán cụm, đặt lại mật khẩu / ngừng nhân viên, ngừng / mở lại khách).
 * - 401 → chuyển /login?next=<trang đang mở>, hộp giữ nguyên (trang sắp rời đi).
 * - 403 vai trò đổi → đóng hộp, router.refresh() để AreaGate hiện "Không có quyền".
 * - Đối tượng đã đổi / không còn → đóng hộp, toast lỗi (mutation tự tải lại danh sách).
 * - Còn lại (400, cụm sai, email trùng, demo, 429, lỗi tạm thời) → trả câu để hiện trong hộp.
 *
 * Trả về hàm nhận lỗi: `null` khi đã xử lý xong (chuyển trang / đóng hộp), hoặc câu cần hiện trong hộp.
 */
export function useActionError(onClose: () => void): (error: unknown) => string | null {
  const router = useRouter();
  return (error) => {
    const outcome = actionErrorOutcome(error);
    switch (outcome.kind) {
      case "login":
        router.push(loginHref());
        return null;
      case "forbidden":
        onClose();
        router.refresh();
        return null;
      case "stale":
        onClose();
        toast.error(outcome.message);
        return null;
      case "inline":
        return outcome.message;
    }
  };
}
