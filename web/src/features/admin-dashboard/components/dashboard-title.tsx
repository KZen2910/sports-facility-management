import { cn } from "@/lib/utils";

// Tiêu đề h1 "Tổng quan" dùng chung cho khung chờ của trang server, trạng thái chưa có cụm và đầu
// trang (một chỗ giữ cỡ chữ theo Figma). Không "use client": trang server import được.

export function DashboardTitle({ className }: { className?: string }) {
  return <h1 className={cn("type-h1", className)}>Tổng quan</h1>;
}
