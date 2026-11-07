import type { ReactNode } from "react";
import { ErrorState } from "@/components/layout/error-state";
import { getErrorMessage } from "@/lib/error-messages";
import { AREA_ERROR_MESSAGES } from "../errors";
import { getAreaAccess } from "../server";
import { Forbidden } from "./forbidden";

/**
 * Bọc nội dung một khu vực cần đăng nhập (layout): chưa đăng nhập → /login, sai vai trò → <Forbidden />
 * (giữ URL, AC-05.2), API bận (429) → thông báo kèm nút thử lại. Page trong khu vực vẫn phải gọi
 * requireArea() vì Next render page song song với layout.
 */
export async function AreaGate({ area, children }: { area: string; children: ReactNode }) {
  const access = await getAreaAccess(area);
  if (access.status === "busy") {
    return (
      <ErrorState
        title="Không tải được trang"
        message={getErrorMessage(access.error, AREA_ERROR_MESSAGES)}
      />
    );
  }
  if (access.status === "forbidden") return <Forbidden role={access.user.role} />;
  return children;
}
