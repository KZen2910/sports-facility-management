import { eventStream } from "@/lib/realtime/event-stream";
import { fetchCustomerUnread } from "./api";
import {
  bumpCustomerUnread,
  getChatState,
  resetChatState,
  setCustomerUnread,
  setOpenConversationId,
  subscribeChatState,
} from "./unread-store";

// Theo dõi tin chưa đọc cho huy hiệu nút nổi (design live-chat 4.1, TẦNG 0 nạp bằng import() động CHỈ khi
// useMe trả vai trò CUSTOMER). Gọi GET /api/chat/unread một lần; chỉ mở luồng SSE khi khách ĐANG CÓ cuộc
// mở (nhân viên không chủ động mở cuộc được), và đóng khi không còn. Không import component, không Zod.

export function startUnreadWatcher(): () => void {
  let disposed = false;
  let unsubscribeStream: (() => void) | null = null;

  const sync = () => {
    fetchCustomerUnread()
      .then((data) => {
        if (disposed) return;
        setCustomerUnread(data.count);
        setOpenConversationId(data.conversationId);
      })
      .catch(() => {
        // Lỗi mạng: giữ số cũ, lần sau (nối lại luồng) tải lại
      });
  };

  const attach = () => {
    if (unsubscribeStream) return;
    unsubscribeStream = eventStream.subscribe((event) => {
      switch (event.type) {
        case "message": {
          const { message } = event;
          const fromStaff = message.kind === "TEXT" && message.sender?.role !== "CUSTOMER";
          if (fromStaff && message.conversationId === getChatState().openConversationId) {
            bumpCustomerUnread();
          }
          break;
        }
        case "conversation":
          if (event.action === "closed") sync();
          break;
        case "ready":
          if (event.reconnected) sync();
          break;
        default:
          break;
      }
    }, "customer");
  };

  const detach = () => {
    unsubscribeStream?.();
    unsubscribeStream = null;
  };

  let epoch = getChatState().sessionEpoch;
  const follow = () => {
    // Vừa đăng nhập lại (startSession): số đếm đã bị xoá, tải lại từ máy chủ
    if (getChatState().sessionEpoch !== epoch) {
      epoch = getChatState().sessionEpoch;
      sync();
    }
    if (getChatState().openConversationId !== null) attach();
    else detach();
  };

  const unsubscribeStore = subscribeChatState(follow);
  sync();
  follow();

  return () => {
    disposed = true;
    unsubscribeStore();
    detach();
    resetChatState();
  };
}
