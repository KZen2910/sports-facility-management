"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { useMe } from "@/features/auth/hooks";
import { setChatOpen, useTourActive } from "@/features/guided-tours/tour-store";
import { useCustomerUnread } from "@/features/live-chat/unread-store";
import { clearChatHistoryUnlessOwner, historyOwner } from "../clear-history";
import { fabBottomOffset, isChatVisible } from "../visibility";
import { ChatLauncher } from "./chat-launcher";
import { ChatSpacer } from "./chat-spacer";
import { PanelShell } from "./panel-shell";
import { loadPanel, preloadPanel } from "./panel-loader";

// Gốc của widget chat, mount trong app/layout.tsx (TẦNG 0: nút nổi + khối đệm + khung chờ, vài KB).
// Khung chat thật (tầng 1) chỉ được nạp bằng import() động khi rê chuột / focus / bấm nút; KHÔNG import
// tĩnh chat-panel ở đây (chat-widget.bundle.test.ts canh điều này). Layout gốc không remount khi đổi
// trang nên trạng thái mở / đóng tự giữ qua các trang (AC-01.4); lịch sử hội thoại còn nhờ sessionStorage.

export type PanelProps = {
  /** restoreFocus = false khi đóng vì bấm liên kết (focus thuộc về trang mới). */
  onClose: (options?: { restoreFocus?: boolean }) => void;
  navRem: number;
};

type PanelState =
  { status: "idle" | "loading" | "error" } | { status: "ready"; Panel: ComponentType<PanelProps> };

export function ChatWidget() {
  const pathname = usePathname();
  const me = useMe();
  const visible = isChatVisible(pathname);
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<PanelState>({ status: "idle" });
  const launcherRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(true);
  const wasOpen = useRef(false);
  // Bài hướng dẫn đang chạy: đóng khung (không trả focus) và ẩn nút nổi (guided-tours BR-09)
  const tourActive = useTourActive();

  // Biết ai đang đăng nhập thì xoá lịch sử của chủ khác (đăng nhập / đổi tài khoản khi chưa mở khung).
  const userId = me.data?.id;
  const meSettled = !me.isPending;
  useEffect(() => {
    if (meSettled) clearChatHistoryUnlessOwner(historyOwner(userId));
  }, [meSettled, userId]);

  // Huy hiệu tin chưa đọc (live-chat AC-03.4): chỉ khách đã đăng nhập (CUSTOMER) nạp watcher, bằng
  // import() động để người chưa đăng nhập, nhân viên và Quản lý không tải mã chat và không gọi /api/chat/*
  // (BR-01, BR-13). Watcher tự mở luồng SSE chỉ khi khách đang có cuộc mở.
  const isCustomer = me.data?.role === "CUSTOMER";
  const unread = useCustomerUnread();
  useEffect(() => {
    if (!isCustomer) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    import("@/features/live-chat/unread-watcher").then(
      (module) => {
        if (!cancelled) stop = module.startUnreadWatcher();
      },
      () => {
        // Không tải được watcher (mạng): chỉ mất huy hiệu tin chưa đọc, khung chat vẫn dùng được
      },
    );
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [isCustomer, userId]);

  // Sang trang ẩn widget (/staff/scan, /offline) thì đóng khung; quay lại khung vẫn đóng (Q7).
  // Chỉnh state ngay trong lúc render thay vì useEffect: effect chạy SAU khi vẽ nên một khung hình
  // mang trạng thái mở cũ (khung nháy lên ở trang ẩn) rồi mới đóng.
  if (!visible && open) setOpen(false);
  if (tourActive && open) setOpen(false);
  useEffect(() => {
    if (tourActive) restoreFocus.current = false;
  }, [tourActive]);
  // Cho gợi ý lần đầu biết khung chat đang mở (không gợi ý đè lên khung)
  useEffect(() => {
    setChatOpen(open);
  }, [open]);

  const load = useCallback(() => {
    setPanel((current) => (current.status === "ready" ? current : { status: "loading" }));
    loadPanel().then(
      (module) => setPanel({ status: "ready", Panel: module.default }),
      () => setPanel({ status: "error" }),
    );
  }, []);

  const handleToggle = () => {
    if (open) {
      restoreFocus.current = true;
      setOpen(false);
      return;
    }
    setOpen(true);
    if (panel.status !== "ready") load();
  };

  const handleClose = useCallback((options?: { restoreFocus?: boolean }) => {
    restoreFocus.current = options?.restoreFocus ?? true;
    setOpen(false);
  }, []);

  // Đóng xong thì trả focus về nút nổi (AC-01.4)
  useEffect(() => {
    if (wasOpen.current && !open && restoreFocus.current) launcherRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!visible) return null;

  const navRem = fabBottomOffset(pathname, me.data?.role ?? null);

  return (
    <>
      <ChatSpacer />
      <ChatLauncher
        ref={launcherRef}
        open={open}
        navRem={navRem}
        onToggle={handleToggle}
        unread={isCustomer ? unread : 0}
        onPreload={preloadPanel}
        hidden={tourActive}
      />
      {open && panel.status === "ready" ? (
        <panel.Panel onClose={handleClose} navRem={navRem} />
      ) : null}
      {open && (panel.status === "loading" || panel.status === "idle") ? (
        <PanelShell variant="loading" navRem={navRem} onClose={handleClose} />
      ) : null}
      {open && panel.status === "error" ? (
        <PanelShell variant="error" navRem={navRem} onClose={handleClose} onRetry={load} />
      ) : null}
    </>
  );
}
