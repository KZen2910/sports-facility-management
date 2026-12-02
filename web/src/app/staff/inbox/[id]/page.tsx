import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { InboxThread } from "@/features/live-chat/components/inbox-thread";
import { parseInboxId } from "@/features/live-chat/components/inbox-id";

// Một cuộc trò chuyện (live-chat AC-05.2). Mã sai / ngoài phạm vi: máy chủ trả 404 CHAT_NOT_FOUND và
// trang hiện "Không tìm thấy cuộc trò chuyện", không lộ nội dung (AC-05.6).
export const metadata: Metadata = { title: "Cuộc trò chuyện" };

export default async function Page({ params }: PageProps<"/staff/inbox/[id]">) {
  await requireArea("/staff/inbox");
  const { id } = await params;
  return <InboxThread id={parseInboxId(id)} />;
}
