"use client";

import { lazy, Suspense, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/features/auth/hooks";
import { useModifierLabel } from "./platform";
import { useQuickSearchHotkey } from "./use-hotkey";

// Gốc của khung Tìm nhanh (design ux-power 4.2, FE-8). Mount trong layout /admin, /staff, /account,
// BÊN TRONG AreaGate. Chỉ Quản lý / Nhân viên mới có nút và phím tắt; Khách và người chưa đăng nhập
// render null, không gắn trình nghe phím nên Ctrl+K của trình duyệt không bị chặn (AC-02.4, BR-01).
// Khung (cmdk + Radix Dialog + hàng kết quả) là chunk tải lười: chỉ tải khi bấm phím / nút lần đầu,
// hoặc khi rê chuột / focus vào nút. Trang công khai không import file này (BR-19).

/** Mã phần tử trống trong SiteHeader mà nút kính lúp được đưa vào (portal). */
export const HEADER_ACTIONS_ID = "header-actions";

const loadDialog = () => import("./quick-search-dialog");
const QuickSearchDialog = lazy(loadDialog);

const subscribe = () => () => {};
const headerSlot = () => document.getElementById(HEADER_ACTIONS_ID);

export function QuickSearchRoot() {
  const me = useMe();
  const user = me.data;
  if (!user || (user.role !== "ADMIN" && user.role !== "STAFF")) return null;
  return <QuickSearch role={user.role} userId={user.id} />;
}

function QuickSearch({ role, userId }: { role: "ADMIN" | "STAFF"; userId: number }) {
  const [open, setOpen] = useState(false);
  // Đã từng mở: giữ khung được dựng (Radix tự gỡ nội dung khi đóng) để lần sau mở không phải tải lại
  const [requested, setRequested] = useState(false);
  const modifier = useModifierLabel();
  // Ô #header-actions nằm trong SiteHeader (server component) nên chỉ có trên trình duyệt
  const slot = useSyncExternalStore(subscribe, headerSlot, () => null);

  // Radix chỉ trả focus về DialogTrigger, mà khung này không có trigger (nút nằm ngoài, qua portal).
  // Nhớ phần tử đang focus lúc mở (nút kính lúp, hoặc chỗ đang gõ khi dùng Ctrl+K) để trả về khi đóng.
  const openerRef = useRef<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const show = (from?: HTMLElement) => {
    if (!open) {
      const active = document.activeElement;
      openerRef.current =
        from ?? (active instanceof HTMLElement && active !== document.body ? active : null);
    }
    setRequested(true);
    setOpen(true);
  };
  useQuickSearchHotkey(() => {
    if (open) setOpen(false);
    else show();
  });

  const restoreFocus = (event: Event) => {
    event.preventDefault();
    const opener = openerRef.current;
    openerRef.current = null;
    // Focus đã ra ngoài khung (vd. RouteTransition vừa đưa vào h1 của trang mới sau khi chọn một trang):
    // không giành lại, nếu không focus sẽ về nút kính lúp (ux-power TC-198)
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !active.closest('[role="dialog"]')
    )
      return;
    // Phần tử cũ có thể đã bị gỡ (render lại): về nút kính lúp nếu còn
    const target = opener?.isConnected ? opener : buttonRef.current;
    target?.focus();
  };

  const button = (
    <Button
      ref={buttonRef}
      type="button"
      variant="ghost"
      className="size-11 gap-2 px-0 lg:h-9 lg:w-auto lg:px-2.5"
      aria-label="Tìm nhanh"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={(event) => show(event.currentTarget)}
      onPointerEnter={() => void loadDialog()}
      onFocus={() => void loadDialog()}
    >
      <Search aria-hidden="true" />
      {/* Chữ phím tắt vẽ bằng ::after (data-key) để không tính là chữ hiển thị của nút: tên truy cập
          "Tìm nhanh" không chứa "Ctrl K" sẽ vi phạm axe label-content-name-mismatch (WCAG 2.5.3) */}
      <kbd
        aria-hidden="true"
        data-key={`${modifier} K`}
        className="hidden rounded border bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground after:content-[attr(data-key)] lg:inline"
      />
    </Button>
  );

  return (
    <>
      {slot ? createPortal(button, slot) : null}
      {requested ? (
        <Suspense fallback={null}>
          <QuickSearchDialog
            open={open}
            onOpenChange={setOpen}
            role={role}
            userId={userId}
            onCloseAutoFocus={restoreFocus}
          />
        </Suspense>
      ) : null}
    </>
  );
}
