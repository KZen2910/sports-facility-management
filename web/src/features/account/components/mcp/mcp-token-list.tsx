"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { accountLoginUrl } from "../../login-url";
import { FormAlert } from "@/components/form/form-alert";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/format";
import { isAuthError } from "@/features/my-bookings/errors";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { SCOPE_LABEL, mcpErrorMessage, useRevokeMcpToken, type McpTokenView } from "../../mcp-api";

// Danh sách token: thẻ ở 375px, bảng từ 768px (design 6). Chỉ hiện `display`, không có cách xem lại
// token đầy đủ. Thu hồi có xác nhận.

function Meta({ token }: { token: McpTokenView }) {
  return (
    <>
      <span>Tạo {formatDate(token.createdAt)}</span>
      <span>Hạn {formatDate(token.expiresAt)}</span>
      <span>
        Lần dùng gần nhất: {token.lastUsedAt ? formatDateTime(token.lastUsedAt) : "Chưa dùng"}
      </span>
    </>
  );
}

export function McpTokenList({ tokens }: { tokens: McpTokenView[] }) {
  const [target, setTarget] = useState<McpTokenView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const revoke = useRevokeMcpToken();

  const confirm = () => {
    if (!target || revoke.isPending) return;
    setError(null);
    const name = target.name;
    revoke.mutate(target.id, {
      onSuccess: () => {
        setTarget(null);
        toast.success(`Đã thu hồi token ${name}`);
      },
      onError: (err) => {
        setTarget(null);
        if (isAuthError(err)) {
          router.push(accountLoginUrl(pathname));
          return;
        }
        setError(mcpErrorMessage(err));
      },
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {error && <FormAlert message={error} />}
      <ul className="flex flex-col gap-3">
        {tokens.map((token) => (
          <li
            key={token.id}
            className="flex flex-col gap-2 rounded-lg border p-3 md:flex-row md:items-center md:justify-between"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium break-words">{token.name}</span>
                <Badge variant="secondary">{SCOPE_LABEL[token.scope]}</Badge>
                {token.status === "EXPIRED" && <Badge variant="destructive">Đã hết hạn</Badge>}
              </div>
              <code className="text-xs text-muted-foreground">{token.display}</code>
              <div className="flex flex-col gap-0.5 text-xs text-muted-foreground md:flex-row md:flex-wrap md:gap-x-4">
                <Meta token={token} />
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className={`${TOUCH_TARGET} md:shrink-0`}
              aria-label={`Thu hồi token ${token.name}`}
              onClick={() => setTarget(token)}
            >
              Thu hồi
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="Thu hồi token?"
        description={
          <p>
            Ứng dụng AI đang dùng token {target?.name} sẽ mất kết nối ngay. Không hoàn tác được.
          </p>
        }
        confirmLabel="Thu hồi"
        destructive
        pending={revoke.isPending}
        onConfirm={confirm}
      />
    </div>
  );
}
