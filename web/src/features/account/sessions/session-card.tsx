import { Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import type { SessionItem } from "./sessions-api";
import { UNKNOWN_IP, deviceLabel, isMobileOs } from "./session-label";

// Thẻ một phiên (account-tabs 9.7): thiết bị, IP rút gọn, "Đang hoạt động" hoặc lần cuối dùng
// (giờ Việt Nam), nhãn "Thiết bị này", nút đăng xuất ≥ 44px. Không bao giờ có IP đầy đủ hay sid.

export function SessionCard({
  session,
  pending = false,
  onSignOut,
}: {
  session: SessionItem;
  pending?: boolean;
  onSignOut: () => void;
}) {
  const label = deviceLabel(session);
  const Icon = isMobileOs(session.os) ? Smartphone : Monitor;
  return (
    <li className="flex items-center gap-3 rounded-xl border p-4">
      <Icon className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <span className="truncate">{label}</span>
          {session.current && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              Thiết bị này
            </span>
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {session.ipPrefix ?? UNKNOWN_IP}
          {" · "}
          {session.activeNow ? "Đang hoạt động" : formatDateTime(session.lastSeenAt)}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        disabled={pending}
        aria-label={`Đăng xuất ${label}`}
        onClick={onSignOut}
      >
        Đăng xuất
      </Button>
    </li>
  );
}
