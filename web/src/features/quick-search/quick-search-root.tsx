"use client";

import { lazy, Suspense, useState, useSyncExternalStore } from "react";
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

  const show = () => {
    setRequested(true);
    setOpen(true);
  };
  useQuickSearchHotkey(() => {
    if (open) setOpen(false);
    else show();
  });

  const button = (
    <Button
      type="button"
      variant="ghost"
      className="size-11 gap-2 px-0 lg:h-9 lg:w-auto lg:px-2.5"
      aria-label="Tìm nhanh"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={show}
      onPointerEnter={() => void loadDialog()}
      onFocus={() => void loadDialog()}
    >
      <Search aria-hidden="true" />
      <kbd
        aria-hidden="true"
        className="hidden rounded border bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground lg:inline"
      >
        {modifier} K
      </kbd>
    </Button>
  );

  return (
    <>
      {slot ? createPortal(button, slot) : null}
      {requested ? (
        <Suspense fallback={null}>
          <QuickSearchDialog open={open} onOpenChange={setOpen} role={role} userId={userId} />
        </Suspense>
      ) : null}
    </>
  );
}
