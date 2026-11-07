import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { TOO_MANY_REQUESTS, isApiError, type ApiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { canAccess } from "@/lib/roles";
import { PATH_HEADER } from "@/lib/request-path";
import type { CurrentUser } from "./types";

// Dùng chung cho layout và page các khu vực cần đăng nhập (/account, /booking, /staff, /admin).

/** Metadata chung của trang riêng tư: không cho lập chỉ mục. */
export const privateMetadata: Metadata = { robots: { index: false, follow: false } };

export type AreaAccess =
  | { status: "allowed"; user: CurrentUser }
  /** Sai vai trò: layout hiện <Forbidden /> (AC-05.2). */
  | { status: "forbidden"; user: CurrentUser }
  /** API từ chối vì quá nhiều request (429): lỗi dự đoán được, trả về thay vì ném (xem app/error.tsx). */
  | { status: "busy"; error: ApiError };

/**
 * Lấy người đang đăng nhập cho một khu vực.
 * Chưa đăng nhập / phiên hết hạn / tài khoản đã bị xoá → chuyển /login?next=<trang đang mở>
 * (không có thông báo hết phiên, Q-QA-10). Lỗi khác của API (5xx, không chạy) vẫn ném cho error.tsx.
 */
export async function getAreaAccess(areaPath: string): Promise<AreaAccess> {
  let user: CurrentUser | null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (isApiError(error) && error.code === TOO_MANY_REQUESTS) return { status: "busy", error };
    throw error;
  }
  if (!user) {
    const current = (await headers()).get(PATH_HEADER) ?? areaPath;
    redirect(`/login?next=${encodeURIComponent(current)}`);
  }
  return { status: canAccess(user.role, areaPath) ? "allowed" : "forbidden", user };
}

/**
 * Gọi ĐẦU TIÊN trong mọi page.tsx của khu vực cần đăng nhập (TB-2).
 * Next render layout và page song song (và khi chuyển trang phía client có thể chỉ render lại page),
 * nên không thể chỉ dựa vào AreaGate ở layout. Chưa đăng nhập → /login?next=; sai vai trò → notFound()
 * (dừng render page, không lộ dữ liệu; giao diện "không có quyền" do AreaGate ở layout hiện);
 * API bận → ném lại lỗi 429 để page dừng (layout đã hiện thông báo "Hệ thống đang bận").
 * Chỉ là lớp trải nghiệm: quyền thật do API kiểm tra (requireAuth, requireRole).
 */
export async function requireArea(areaPath: string): Promise<CurrentUser> {
  const access = await getAreaAccess(areaPath);
  if (access.status === "busy") throw access.error;
  if (access.status === "forbidden") notFound();
  return access.user;
}
