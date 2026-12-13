"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MailX } from "lucide-react";
import { SectionError } from "@/components/feedback/section-error";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { isApiError } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { accountLoginUrl } from "../login-url";
import { useProfileMediaStatus } from "../media-api";
import { EMAIL_GROUP_COPY, REQUIRED_GROUP_NOTE } from "./email-groups";
import {
  useNotificationPrefs,
  useUpdateNotificationPref,
  type NotificationGroup,
  type OptionalGroupKey,
} from "./notifications-api";

// Tab "Thông báo" (account-tabs 9.7, US-06): công tắc từng nhóm email, lưu ngay; lỗi thì công tắc trở về
// như cũ. Nhóm bắt buộc khoá. Cờ gửi email tắt → báo "Hệ thống hiện chưa gửi email". Demo → khoá.

export function NotificationPreferences() {
  const router = useRouter();
  const prefs = useNotificationPrefs();
  const update = useUpdateNotificationPref();
  const mediaStatus = useProfileMediaStatus();
  const demo = mediaStatus.data?.reason === "DEMO_READONLY";
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const expired = prefs.isError && isApiError(prefs.error) && prefs.error.status === 401;
  useEffect(() => {
    if (expired) router.push(accountLoginUrl("/account/notifications"));
  }, [expired, router]);

  if (prefs.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" data-testid="notifications-skeleton">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    );
  }
  if (prefs.isError) {
    return (
      <SectionError
        title="Không tải được tuỳ chọn"
        message={getErrorMessage(prefs.error)}
        onRetry={() => void prefs.refetch()}
      />
    );
  }

  const toggle = (group: NotificationGroup, enabled: boolean) => {
    if (group.required) return;
    const key = group.key as OptionalGroupKey;
    setPending((prev) => new Set(prev).add(key));
    update.mutate(
      { group: key, enabled },
      {
        onSuccess: () => toast.success("Đã lưu tuỳ chọn thông báo"),
        onError: (error) => {
          if (
            isApiError(error) &&
            (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED")
          ) {
            router.push(accountLoginUrl("/account/notifications"));
            return;
          }
          toast.error(getErrorMessage(error), {
            action: { label: "Thử lại", onClick: () => toggle(group, enabled) },
          });
        },
        onSettled: () =>
          setPending((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          }),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {!prefs.data.emailDeliveryEnabled && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          <MailX className="size-4 shrink-0" aria-hidden="true" />
          Hệ thống hiện chưa gửi email
        </p>
      )}
      {demo && (
        <p
          role="status"
          className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          Tài khoản demo chỉ xem
        </p>
      )}
      <ul className="flex flex-col divide-y rounded-xl border">
        {prefs.data.groups.map((group) => {
          const copy = EMAIL_GROUP_COPY[group.key];
          const id = `notify-${group.key}`;
          const locked = group.required || demo || pending.has(group.key);
          return (
            <li key={group.key} className="flex items-start justify-between gap-4 p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={id} className="text-sm font-medium">
                  {copy.title}
                </Label>
                <p id={`${id}-desc`} className="text-sm text-muted-foreground">
                  {copy.description}
                </p>
                {group.required && (
                  <p className="text-xs text-muted-foreground">{REQUIRED_GROUP_NOTE}</p>
                )}
              </div>
              <Switch
                id={id}
                checked={group.enabled}
                disabled={locked}
                aria-describedby={`${id}-desc`}
                onCheckedChange={(checked) => toggle(group, checked)}
                className="mt-0.5"
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
