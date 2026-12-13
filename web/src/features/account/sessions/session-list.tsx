"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/feedback/empty-state";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLogout } from "@/features/auth/hooks";
import { isApiError } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { accountLoginUrl } from "../login-url";
import { SessionCard } from "./session-card";
import { deviceLabel } from "./session-label";
import {
  SESSIONS_KEY,
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
  type SessionItem,
} from "./sessions-api";
import { useQueryClient } from "@tanstack/react-query";

// Danh sách phiên đăng nhập (account-tabs 9.7, US-07): 4 trạng thái, đăng xuất từng thiết bị khác,
// "Đăng xuất mọi thiết bị khác" (có hộp xác nhận), chế độ `restricted` cho tài khoản demo.

const isExpired = (error: unknown) =>
  isApiError(error) && (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED");

export function SessionList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useSessions();
  const logout = useLogout();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [target, setTarget] = useState<SessionItem | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const expired = query.isError && isExpired(query.error);
  useEffect(() => {
    if (expired) router.push(accountLoginUrl("/account/sessions"));
  }, [expired, router]);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" data-testid="sessions-skeleton">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[76px] w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <SectionError
        title="Không tải được danh sách phiên"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { items, restricted } = query.data;
  const current = items.find((item) => item.current);
  const others = items.filter((item) => !item.current);

  const handleError = (error: unknown) => {
    setTarget(null);
    setConfirmAll(false);
    if (isExpired(error)) {
      router.push(accountLoginUrl("/account/sessions"));
      return;
    }
    toast.error(getErrorMessage(error));
    // Phiên không còn (đã đăng xuất nơi khác / bị dọn): tải lại danh sách cho đúng
    if (isApiError(error) && error.code === "SESSION_NOT_FOUND") {
      void queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
    }
  };

  const onRevokeOne = () => {
    if (!target) return;
    revoke.mutate(target.id, {
      onSuccess: () => {
        setTarget(null);
        toast.success("Đã đăng xuất thiết bị");
      },
      onError: handleError,
    });
  };

  const onRevokeAll = () => {
    revokeOthers.mutate(undefined, {
      onSuccess: () => {
        setConfirmAll(false);
        toast.success("Đã đăng xuất các thiết bị khác");
      },
      onError: handleError,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {restricted && (
        <p
          role="status"
          className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          Tài khoản demo chỉ xem phiên của thiết bị này
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {current && (
          <SessionCard
            session={current}
            pending={logout.isPending}
            onSignOut={() => logout.mutate()}
          />
        )}
        {others.map((session) => (
          <SessionCard
            key={session.id}
            session={session}
            pending={revoke.isPending && target?.id === session.id}
            onSignOut={() => setTarget(session)}
          />
        ))}
      </ul>
      {!restricted && others.length === 0 && (
        <EmptyState
          title="Không có thiết bị nào khác đang đăng nhập"
          description="Khi bạn đăng nhập ở thiết bị khác, thiết bị đó sẽ hiện ở đây."
        />
      )}
      {!restricted && others.length > 0 && (
        <div>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            onClick={() => setConfirmAll(true)}
          >
            Đăng xuất mọi thiết bị khác
          </Button>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Token ứng dụng AI quản lý ở tab{" "}
        <Link
          href="/account/ai"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Kết nối ứng dụng AI
        </Link>
        .
      </p>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="Đăng xuất thiết bị này?"
        description={
          target
            ? `${deviceLabel(target)} sẽ bị đăng xuất. Người dùng thiết bị đó cần đăng nhập lại.`
            : ""
        }
        confirmLabel="Đăng xuất"
        destructive
        pending={revoke.isPending}
        onConfirm={onRevokeOne}
      />
      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Đăng xuất mọi thiết bị khác?"
        description="Tất cả thiết bị khác sẽ bị đăng xuất. Thiết bị này vẫn đăng nhập."
        confirmLabel="Đăng xuất mọi thiết bị khác"
        destructive
        pending={revokeOthers.isPending}
        onConfirm={onRevokeAll}
      />
    </div>
  );
}
