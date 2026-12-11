"use client";

import { useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { RouteTransition } from "../route-transition";
import { WIDE_FRAME_CLASS } from "../site-width";
import { activeNavItem } from "./nav-items";
import { AdminNav } from "./admin-nav";
import { AdminPolicyLinks } from "./admin-policy-links";

/**
 * Khung khu vực quản trị (design 4, AC-01.1): màn ≥ 1024px có menu cột trái; màn nhỏ hơn có thanh
 * trên cùng với nút "Mở menu" mở ngăn kéo (Sheet). Chỉ render khi AreaGate đã cho phép (ADMIN).
 * Khổ rộng tới 1920px (WIDE_FRAME_CLASS, cùng khung với header khu riêng): menu bám mép trái, nội
 * dung giãn hết phần còn lại. Khu này không có chân trang của khách; ba link chính sách nằm cuối menu
 * (AdminPolicyLinks, wave2 điểm 9). Menu lề px-5 + mục px-3 = 32px, thẳng hàng logo (header lg:px-8).
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Đóng ngăn kéo vì bấm một link menu: để RouteTransition đưa focus vào h1 trang mới, Radix không trả
  // focus về nút "Mở menu" (ux-power PR-3 T1)
  const closedByNavigation = useRef(false);
  const pathname = usePathname();
  const current = activeNavItem(pathname);
  const closeForNavigation = () => {
    closedByNavigation.current = true;
    setOpen(false);
  };

  return (
    <div className={cn(WIDE_FRAME_CLASS, "flex flex-1 flex-col lg:flex-row")}>
      <aside
        data-season-slot="sidebar"
        className="relative hidden w-60 shrink-0 flex-col border-r px-5 py-6 lg:flex"
      >
        <p className="px-3 pb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Quản trị
        </p>
        <AdminNav />
        <div className="mt-auto pt-6">
          <AdminPolicyLinks />
        </div>
      </aside>

      <div className="flex items-center gap-2 border-b px-4 py-2 lg:hidden">
        <Sheet
          open={open}
          onOpenChange={(next) => {
            if (next) closedByNavigation.current = false;
            setOpen(next);
          }}
        >
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" className="size-11" aria-label="Mở menu">
              <Menu aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-72 max-w-[85vw] gap-0 overflow-y-auto"
            onCloseAutoFocus={(event) => {
              const active = document.activeElement;
              const focusLeft =
                active instanceof HTMLElement &&
                active !== document.body &&
                !active.closest('[data-slot="sheet-content"]');
              if (closedByNavigation.current || focusLeft) event.preventDefault();
              closedByNavigation.current = false;
            }}
          >
            <SheetHeader>
              <SheetTitle>Quản trị</SheetTitle>
              <SheetDescription className="sr-only">
                Chuyển giữa các trang quản trị
              </SheetDescription>
            </SheetHeader>
            <div className="px-3 pb-6">
              <AdminNav onNavigate={closeForNavigation} />
              <div className="pt-6">
                <AdminPolicyLinks onNavigate={closeForNavigation} />
              </div>
            </div>
          </SheetContent>
        </Sheet>
        <span className="truncate text-sm font-medium">
          Quản trị{current ? ` / ${current.label}` : ""}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <RouteTransition>{children}</RouteTransition>
      </div>
    </div>
  );
}
