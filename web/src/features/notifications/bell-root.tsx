"use client";

import type { Role } from "@/lib/roles";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { NotificationPanel } from "./notification-panel";
import { BELL_BOX } from "./bell-placeholder";
import { useNotificationStream } from "./use-notification-stream";
import { useUnreadCount } from "./use-unread-count";

/** Từ 768px: Popover neo dưới chuông; dưới 768px: Sheet trượt từ dưới lên (design 4). */
export const DESKTOP_QUERY = "(min-width: 768px)";

/** Huy hiệu: 1–9 hiện số, từ 10 hiện "9+" (BR-08). */
export const badgeLabel = (count: number): string => (count >= 10 ? "9+" : String(count));

/** `aria-label` đọc số thật, không đọc "9+" (AC-01.1). */
export const bellAriaLabel = (count: number | undefined): string =>
  count && count > 0 ? `Thông báo, ${count} chưa đọc` : "Thông báo";

/**
 * Chuông thông báo + huy hiệu + danh sách. Chunk riêng (next/dynamic từ notification-bell.tsx), chỉ được
 * tải khi đã đăng nhập (BR-12). Mount là bắt đầu hỏi số chưa đọc và nghe SSE.
 */
export function BellRoot({ role }: { role: Role }) {
  const { count, refetch } = useUnreadCount();
  useNotificationStream(role);
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const [open, setOpen] = useState(false);

  // Đổi cỡ màn khi đang mở (xoay máy): hình thức cũ bị gỡ, đóng để không giữ khoá cuộn / lớp phủ
  const [seenDesktop, setSeenDesktop] = useState(desktop);
  if (seenDesktop !== desktop) {
    setSeenDesktop(desktop);
    setOpen(false);
  }

  // Mở chuông thì tải lại số chưa đọc cho khớp danh sách vừa tải (BR-09)
  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  const trigger = (
    <Button
      type="button"
      variant="ghost"
      aria-label={bellAriaLabel(count)}
      className={`${BELL_BOX} relative p-0`}
    >
      <Bell aria-hidden="true" className="size-5 lg:size-[18px]" />
      {count !== undefined && count > 0 && (
        <span
          aria-hidden="true"
          data-testid="bell-badge"
          className="pointer-events-none absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white tabular-nums lg:top-0.5 lg:right-0.5"
        >
          {badgeLabel(count)}
        </span>
      )}
    </Button>
  );

  const close = () => setOpen(false);
  const panel = <NotificationPanel unreadCount={count} onNavigate={close} />;

  if (desktop) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          aria-label="Thông báo"
          className="flex max-h-[480px] w-[380px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden p-0"
        >
          {panel}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        className="gap-0 rounded-t-2xl p-0 data-[side=bottom]:h-[85dvh] data-[side=bottom]:max-h-[85dvh]"
      >
        <SheetTitle className="sr-only">Thông báo</SheetTitle>
        <SheetDescription className="sr-only">
          Danh sách thông báo mới nhất của bạn
        </SheetDescription>
        {panel}
      </SheetContent>
    </Sheet>
  );
}
