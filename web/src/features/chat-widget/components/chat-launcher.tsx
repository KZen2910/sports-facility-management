"use client";

import { forwardRef } from "react";
import { badgeText } from "@/features/live-chat/unread-store";
import { cn } from "@/lib/utils";
import { ActiveBadge } from "../mascot/active-badge";
import { PANEL_ID } from "./panel-layout";

type Props = {
  open: boolean;
  /** Nâng nút lên bấy nhiêu rem để nằm trên BottomNav (chỉ màn dưới md). */
  navRem: number;
  onToggle: () => void;
  /** Tải sớm chunk khung chat khi rê chuột / focus / chạm. */
  onPreload: () => void;
  /** Số tin nhân viên chưa đọc (khách đã đăng nhập, live-chat AC-03.4); 0 = không hiện huy hiệu. */
  unread?: number;
  /** Đang có bài hướng dẫn chạy: ẩn nút nổi (giữ nguyên chỗ trong cây, guided-tours BR-09). */
  hidden?: boolean;
};

/**
 * Nút nổi Rái Cá (tầng 0). `fixed`, 56×56 (vùng bấm ≥ 48), cách mép 16px + vùng an toàn. Vị trí chỉ
 * đổi bằng transform (thanh đáy, thanh xác nhận) nên không gây dịch chuyển bố cục (CLS 0). Z-index 40
 * như BottomNav, dưới lớp phủ hộp thoại (z-50). Mờ và không bắt chuột khi đang kéo thẻ Kanban.
 * Huy hiệu tin chưa đọc: ≥ 10 hiện "9+", nhưng aria-label luôn đọc số thật.
 */
export const ChatLauncher = forwardRef<HTMLButtonElement, Props>(function ChatLauncher(
  { open, navRem, onToggle, onPreload, unread = 0, hidden = false },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      hidden={hidden}
      aria-label={unread > 0 ? `Mở trò chuyện, ${unread} tin mới` : "Mở trò chuyện với Rái Cá"}
      aria-expanded={open}
      aria-controls={PANEL_ID}
      data-nav={navRem > 0 ? "true" : "false"}
      onClick={onToggle}
      onPointerEnter={onPreload}
      onFocus={onPreload}
      onPointerDown={onPreload}
      className={cn(
        "focus-ring fixed z-40 size-14 rounded-full bg-primary p-1 text-primary-foreground shadow-lg ring-1 ring-foreground/10",
        "right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))]",
        "[transform:translateY(calc(var(--chat-lift,0px)*-1_-_var(--sfc-bottom-bar,0px)))]",
        "data-[nav=true]:max-md:[--chat-lift:3.5rem]",
        "motion-safe:transition-transform motion-safe:duration-150",
        "[html[data-dragging]_&]:pointer-events-none [html[data-dragging]_&]:opacity-0",
      )}
    >
      <ActiveBadge className="size-full" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          data-testid="chat-unread"
          className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-xs font-bold text-background ring-2 ring-background"
        >
          {badgeText(unread)}
        </span>
      ) : null}
    </button>
  );
});
