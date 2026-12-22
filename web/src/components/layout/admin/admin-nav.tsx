"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { MOTION_MS } from "@/lib/motion-timing";
import { cn } from "@/lib/utils";
import { adminNavIcon } from "./nav-icons";
import { ADMIN_NAV, isNavItemActive } from "./nav-items";

const itemClass =
  "relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors";

// Chữ của mục hiện dần khi mở rộng lại (200ms, chỉ opacity + translate); giảm chuyển động thì tắt
const LABEL_IN = `animate-in fade-in-0 slide-in-from-left-1 motion-reduce:animate-none`;
const LABEL_IN_STYLE = { animationDuration: `${MOTION_MS.sidebarText}ms` };

type Props = {
  onNavigate?: () => void;
  /** Thu gọn còn icon (sidebar ≥ 1024px): chữ thành sr-only, có tooltip */
  collapsed?: boolean;
  /** Vừa mở rộng do người dùng bấm: cho chữ hiện dần */
  animateLabels?: boolean;
  id?: string;
};

/**
 * Menu khu vực quản trị (AC-01.1, AC-01.2). Mục đang mở có aria-current="page".
 * Mục chưa làm là <span aria-disabled> kèm nhãn "Sắp có", không bấm được (Q8).
 * Thu gọn: mỗi mục chỉ còn icon, tên truy cập vẫn là nhãn (sr-only) và có tooltip (hover, focus bàn phím).
 */
export function AdminNav({ onNavigate, collapsed = false, animateLabels = false, id }: Props) {
  const pathname = usePathname();
  const labelProps = (): { className?: string; style?: typeof LABEL_IN_STYLE } =>
    collapsed
      ? { className: "sr-only" }
      : animateLabels
        ? { className: LABEL_IN, style: LABEL_IN_STYLE }
        : {};

  const withTip = (label: string, node: ReactElement) =>
    collapsed ? (
      <Tooltip>
        <TooltipTrigger asChild>{node}</TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    ) : (
      node
    );

  return (
    <TooltipProvider delayDuration={300}>
      <nav aria-label="Menu quản trị" id={id}>
        <ul className="flex flex-col gap-1">
          {ADMIN_NAV.map((item) => {
            const Icon = adminNavIcon(item.href);
            if (item.comingSoon) {
              return (
                <li key={item.href}>
                  {withTip(
                    `${item.label} (Sắp có)`,
                    <span
                      aria-disabled="true"
                      className={cn(
                        itemClass,
                        "text-muted-foreground/70",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span {...labelProps()} data-nav-label="">
                        {item.label}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-xs font-normal",
                          collapsed && "sr-only",
                        )}
                      >
                        Sắp có
                      </span>
                    </span>,
                  )}
                </li>
              );
            }
            const active = isNavItemActive(pathname, item.href);
            return (
              <li key={item.href}>
                {withTip(
                  item.label,
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                    className={cn(
                      itemClass,
                      "focus-ring",
                      collapsed && "justify-center px-0",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span {...labelProps()} data-nav-label="">
                      {item.label}
                    </span>
                  </Link>,
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </TooltipProvider>
  );
}
