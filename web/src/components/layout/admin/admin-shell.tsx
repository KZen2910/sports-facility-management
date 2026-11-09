"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { activeNavItem } from "./nav-items";
import { AdminNav } from "./admin-nav";

/**
 * Khung khu vực quản trị (design 4, AC-01.1): màn ≥ 1024px có menu cột trái; màn nhỏ hơn có thanh
 * trên cùng với nút "Mở menu" mở ngăn kéo (Sheet). Chỉ render khi AreaGate đã cho phép (ADMIN).
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = activeNavItem(pathname);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
      <aside className="hidden w-60 shrink-0 border-r px-3 py-6 lg:block">
        <p className="px-3 pb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Quản trị
        </p>
        <AdminNav />
      </aside>

      <div className="flex items-center gap-2 border-b px-4 py-2 lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" className="size-11" aria-label="Mở menu">
              <Menu aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 max-w-[85vw] gap-0 overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Quản trị</SheetTitle>
              <SheetDescription className="sr-only">
                Chuyển giữa các trang quản trị
              </SheetDescription>
            </SheetHeader>
            <div className="px-3 pb-6">
              <AdminNav onNavigate={() => setOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
        <span className="truncate text-sm font-medium">
          Quản trị{current ? ` / ${current.label}` : ""}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
