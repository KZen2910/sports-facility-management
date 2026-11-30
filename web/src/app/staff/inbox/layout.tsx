import { InboxShell } from "@/features/live-chat/components/inbox-shell";

// Hộp thư của Nhân viên / Quản lý (live-chat, design 4.2). Riêng tư: layout /staff đã đặt noindex +
// AreaGate; page nào cũng gọi requireArea đầu tiên. 2 cột từ 1024px, 2 màn riêng ở điện thoại.
export default function Layout({ children }: LayoutProps<"/staff/inbox">) {
  return <InboxShell>{children}</InboxShell>;
}
