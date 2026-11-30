"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { useMe } from "@/features/auth/hooks";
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

  // Biết ai đang đăng nhập thì xoá lịch sử của chủ khác (đăng nhập / đổi tài khoản khi chưa mở khung).
  const userId = me.data?.id;
  const meSettled = !me.isPending;
  useEffect(() => {
    if (meSettled) clearChatHistoryUnlessOwner(historyOwner(userId));
  }, [meSettled, userId]);

  // Sang trang ẩn widget (/staff/scan, /offline) thì đóng khung; quay lại khung vẫn đóng (Q7).
  // Chỉnh state ngay trong lúc render thay vì useEffect: effect chạy SAU khi vẽ nên một khung hình
  // mang trạng thái mở cũ (khung nháy lên ở trang ẩn) rồi mới đóng.
  if (!visible && open) setOpen(false);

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
        onPreload={preloadPanel}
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
