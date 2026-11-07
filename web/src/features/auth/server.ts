import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canAccess } from "@/lib/roles";
import { PATH_HEADER } from "@/lib/request-path";
import type { CurrentUser } from "./types";

// Dùng chung cho layout các khu vực cần đăng nhập (/account, /booking, /staff, /admin).

/** Metadata chung của trang riêng tư: không cho lập chỉ mục. */
export const privateMetadata: Metadata = { robots: { index: false, follow: false } };

export type AreaAccess = { user: CurrentUser; allowed: boolean };

/**
 * Lấy người đang đăng nhập cho một khu vực.
 * Chưa đăng nhập / phiên hết hạn / tài khoản đã bị xoá → chuyển /login?next=<trang đang mở>
 * (không có thông báo hết phiên, Q-QA-10). Sai vai trò → allowed = false để layout hiện <Forbidden />.
 * Page trong khu vực có lấy dữ liệu ở server thì gọi lại hàm này (đã cache trong request) và
 * không fetch khi allowed = false, vì layout và page của Next render song song.
 */
export async function getAreaAccess(areaPath: string): Promise<AreaAccess> {
  const user = await getCurrentUser();
  if (!user) {
    const current = (await headers()).get(PATH_HEADER) ?? areaPath;
    redirect(`/login?next=${encodeURIComponent(current)}`);
  }
  return { user, allowed: canAccess(user.role, areaPath) };
}
