"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { accountTabHref, activeTab, tabsFor } from "../tabs";

// Thanh tab của /account: danh sách liên kết (mỗi tab là một trang, không phải role="tablist").
// < 1024px: cuộn ngang, tab đang mở tự cuộn vào giữa; ≥ 1024px: cột dọc bên trái [Q12].

export function AccountTabs({ role }: { role: Role }) {
  const pathname = usePathname();
  const current = activeTab(pathname);
  const activeRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    // Chỉ cuộn ngang trong thanh tab, không kéo cả trang (block: "nearest")
    activeRef.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [current]);

  return (
    <nav aria-label="Hồ sơ" data-season-frame="profile-tabs" className="-mx-4 lg:mx-0">
      <ul className="flex snap-x gap-1 overflow-x-auto border-b px-4 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-l lg:px-0">
        {tabsFor(role).map((tab) => {
          const active = tab.slug === current;
          return (
            <li key={tab.slug} className="shrink-0 snap-center lg:shrink">
              <Link
                ref={active ? activeRef : undefined}
                href={accountTabHref(tab.slug)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors focus-ring lg:-ml-px lg:min-h-9 lg:border-b-0 lg:border-l-[3px]",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
