import type { ReactNode } from "react";
import { getAreaAccess } from "../server";
import { Forbidden } from "./forbidden";

/** Bọc nội dung một khu vực cần đăng nhập: chưa đăng nhập → /login, sai vai trò → <Forbidden />. */
export async function AreaGate({ area, children }: { area: string; children: ReactNode }) {
  const { user, allowed } = await getAreaAccess(area);
  if (!allowed) return <Forbidden role={user.role} />;
  return children;
}
