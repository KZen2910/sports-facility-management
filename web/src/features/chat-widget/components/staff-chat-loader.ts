import { lazy } from "react";

// Chế độ "nhân viên" của khung chat (TẦNG 1b): chỉ nạp khi khách đã đăng nhập bấm "Gặp nhân viên" (hoặc
// mở khung khi đang có tin chưa đọc). chat-panel.tsx KHÔNG import tĩnh features/live-chat/components.
export const loadStaffChat = () => import("@/features/live-chat/components/staff-chat");
export const StaffChat = lazy(loadStaffChat);
