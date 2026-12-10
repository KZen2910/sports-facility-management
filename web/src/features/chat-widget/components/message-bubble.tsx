"use client";

import Link from "next/link";
import { startTour } from "@/features/guided-tours/tour-store";
import { cn } from "@/lib/utils";
import type { CardView } from "../answers/ai-types";
import type { BotReply } from "../answers/types";
import type { ChatMessage } from "../conversation";
import type { MascotLive } from "../mascot/types";
import { AnswerLinks } from "./answer-links";
import { ConfirmCard } from "./confirm-card";
import { TypingText } from "./typing-text";

const ACTION_CLASS =
  "focus-ring mt-2 inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover";

type Props = {
  message: ChatMessage;
  /** Nội dung bot dựng lại từ script.ts (chỉ có với tin bot). */
  reply?: BotReply;
  /** Tin bot này đang chạy chữ. */
  typing: boolean;
  liveRef: { current: MascotLive };
  onTypingDone: () => void;
  /** Bấm vào tin đang chạy chữ: hiện hết ngay. */
  onReveal: () => void;
  onNavigate?: () => void;
  onHandoff?: () => void;
  /** Mở danh sách hướng dẫn trong khung chat (intent "tours"). */
  onOpenTours?: () => void;
  loginHref?: string;
  /** Thẻ xác nhận của tin AI đổi trạng thái (đã đặt, hết hạn, bỏ qua…). */
  onCardChange?: (card: CardView) => void;
};

/**
 * Một tin nhắn. MỌI chữ render dạng text (không HTML, không Markdown), xuống dòng giữ nguyên bằng
 * whitespace-pre-line (BR-10). Bong bóng đang chạy chữ là aria-hidden: trình đọc màn hình chỉ đọc
 * toàn văn một lần qua LiveAnnouncer (AC-05.2). Nút liên kết chỉ hiện sau khi chữ chạy xong.
 */
export function MessageBubble({
  message,
  reply,
  typing,
  liveRef,
  onTypingDone,
  onReveal,
  onNavigate,
  onHandoff,
  onOpenTours,
  loginHref,
  onCardChange,
}: Props) {
  if (message.from === "user") {
    return (
      <li className="flex justify-end" data-from="user">
        <p className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2 text-sm break-words whitespace-pre-line text-primary-foreground">
          {message.text}
        </p>
      </li>
    );
  }

  const text = reply?.text ?? "";
  return (
    <li className="flex flex-col items-start" data-from="bot">
      <div
        // a11y: lúc đang chạy chữ bong bóng bị ẩn khỏi trình đọc màn hình; LiveAnnouncer đọc toàn văn
        // một lần khi xong. Bấm chuột để hiện hết là tiện ích thêm, không phải đường duy nhất (người
        // dùng bàn phím chỉ cần chờ, hoặc gửi câu mới).
        aria-hidden={typing ? true : undefined}
        onClick={typing ? onReveal : undefined}
        data-typing={typing ? "true" : undefined}
        className={cn(
          "max-w-[85%] rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2 text-sm text-foreground",
          typing && "cursor-pointer",
        )}
      >
        <p className="break-words whitespace-pre-line">
          <TypingText text={text} animate={typing} liveRef={liveRef} onDone={onTypingDone} />
        </p>
      </div>
      {!typing && reply?.ai?.card && onCardChange ? (
        <ConfirmCard card={reply.ai.card} onChange={onCardChange} onNavigate={onNavigate} />
      ) : null}
      {!typing && reply ? <AnswerLinks links={reply.links} onNavigate={onNavigate} /> : null}
      {!typing && reply?.action === "handoff" && onHandoff ? (
        <button type="button" onClick={onHandoff} className={ACTION_CLASS}>
          Gặp nhân viên
        </button>
      ) : null}
      {!typing && reply?.action === "tours" && onOpenTours ? (
        <button type="button" onClick={onOpenTours} className={ACTION_CLASS}>
          Mở hướng dẫn sử dụng
        </button>
      ) : null}
      {!typing && reply?.tour ? (
        // Là hành động, không phải liên kết: không tính vào 2 nút liên kết (QT-4). Bấm = chạy bài.
        <button type="button" onClick={() => startTour(reply.tour!)} className={ACTION_CLASS}>
          Xem hướng dẫn từng bước
        </button>
      ) : null}
      {!typing && reply?.action === "login" && loginHref ? (
        <Link href={loginHref} prefetch={false} onClick={onNavigate} className={ACTION_CLASS}>
          Đăng nhập
        </Link>
      ) : null}
    </li>
  );
}
