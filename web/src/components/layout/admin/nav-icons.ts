import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  MapPin,
  ReceiptText,
  Settings,
  Tags,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

// Icon của từng mục menu quản trị, dùng chung cho menu bên trái và "Truy cập nhanh" của trang tổng
// quan (admin-dashboard FE-7) để hai nơi luôn cùng icon.

const ICONS: Record<string, LucideIcon> = {
  "/admin": LayoutDashboard,
  "/admin/analytics": BarChart3,
  "/admin/venues": MapPin,
  "/admin/pricing": Tags,
  "/admin/bookings": ReceiptText,
  "/admin/calendar": CalendarDays,
  "/admin/tasks": ClipboardList,
  "/admin/staff": UserCog,
  "/admin/customers": Users,
  "/admin/settings": Settings,
};

/** Icon của mục menu theo đường dẫn; mục lạ → icon Tổng quan. */
export const adminNavIcon = (href: string): LucideIcon => ICONS[href] ?? LayoutDashboard;
