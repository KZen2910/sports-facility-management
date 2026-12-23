"use client";

import type { Role } from "@/lib/roles";
import dynamic from "next/dynamic";
import { BellPlaceholder } from "./bell-placeholder";

// Phần NHỎ nằm trong JS của header (import thẳng vào UserNav). Chuông thật, danh sách, popover, sheet và
// luồng SSE ở chunk riêng, chỉ tải khi UserNav đã biết người dùng đăng nhập (BR-12, ADR-0016):
// khách chưa đăng nhập không tải gì thêm.
const BellRoot = dynamic(() => import("./bell-root").then((mod) => mod.BellRoot), {
  ssr: false,
  loading: BellPlaceholder,
});

export function NotificationBell({ role }: { role: Role }) {
  return <BellRoot role={role} />;
}
