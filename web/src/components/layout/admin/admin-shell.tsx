"use client";

import { useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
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
import { writeSidebarCookie } from "./sidebar-state";

const NAV_ID = "admin-sidebar-nav";

/**
 * Khung khu vực quản trị (design 4, AC-01.1): màn ≥ 1024px có menu cột trái; màn nhỏ hơn có thanh
 * trên cùng với nút "Mở menu" mở ngăn kéo (Sheet). Chỉ render khi AreaGate đã cho phép (ADMIN).
 * Khổ rộng tới 1920px (WIDE_FRAME_CLASS, cùng khung với header khu riêng): menu bám mép trái, nội
 * dung giãn hết phần còn lại. Khu này không có chân trang của khách; ba link chính sách nằm cuối menu
 * (AdminPolicyLinks, wave2 điểm 9). Menu lề px-5 + mục px-3 = 32px, thẳng hàng logo (header lg:px-8).
 */
export function AdminShell({
  children,
  initialCollapsed = false,
}: {
  children: ReactNode;
  /** Đọc từ cookie ở server (layout /admin) nên HTML đầu đã đúng bề rộng, không nháy */
  initialCollapsed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [animateLabels, setAnimateLabels] = useState(false);
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    setAnimateLabels(!next);
    writeSidebarCookie(next);
  };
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
        data-collapsed={collapsed ? "" : undefined}
        className={cn(
          "relative hidden shrink-0 flex-col border-r py-6 lg:flex",
          collapsed ? "w-16 px-2" : "w-60 px-5",
        )}
      >
        <div
          className={cn("flex items-center pb-3", collapsed ? "justify-center" : "justify-between")}
        >
          <p
            className={cn(
              "px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase",
              collapsed && "sr-only",
            )}
          >
            Quản trị
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 lg:size-9"
            aria-expanded={!collapsed}
            aria-controls={NAV_ID}
            aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"}
            onClick={toggleCollapsed}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" />
            ) : (
              <PanelLeftClose aria-hidden="true" />
            )}
          </Button>
        </div>
        <AdminNav id={NAV_ID} collapsed={collapsed} animateLabels={animateLabels} />
        {collapsed ? null : (
          <div className="mt-auto pt-6">
            <AdminPolicyLinks />
          </div>
        )}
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
