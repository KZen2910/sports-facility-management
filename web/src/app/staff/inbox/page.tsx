import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";

// Danh sách nằm trong layout (InboxShell, giữ nguyên khi chuyển giữa các cuộc); trang này là phần bên
// phải khi chưa chọn cuộc nào (chỉ hiện từ 1024px).
export const metadata: Metadata = { title: "Hộp thư" };

export default async function Page() {
  await requireArea("/staff/inbox");
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
      Chọn một cuộc trò chuyện ở bên trái để xem và trả lời.
    </div>
  );
}
