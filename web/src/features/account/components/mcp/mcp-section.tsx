"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { accountLoginUrl } from "../../login-url";
import { Plus } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Role } from "@/lib/roles";
import { TOUCH_TARGET } from "@/lib/touch";
import { isAuthError } from "@/features/my-bookings/errors";
import { mcpErrorMessage, useMcpTokens, type McpTokenView } from "../../mcp-api";
import { ConnectGuide } from "./connect-guide";
import { CreateTokenDialog } from "./create-token-dialog";
import { McpTokenList } from "./mcp-token-list";
import { TokenCreatedDialog } from "./token-created-dialog";

// Mục "Kết nối ứng dụng AI (MCP)" trong /account (design 6): 4 trạng thái + trạng thái tắt.

type Created = { secret: string; token: McpTokenView };

export function McpSection({ role, siteUrl }: { role: Role; siteUrl: string }) {
  const query = useMcpTokens();
  const router = useRouter();
  const pathname = usePathname();
  const sessionExpired = query.isError && isAuthError(query.error);
  useEffect(() => {
    if (sessionExpired) router.push(accountLoginUrl(pathname));
  }, [sessionExpired, router, pathname]);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  // Hộp thoại render có điều kiện nên Radix không tự trả focus về nút mở: tự trả sau khi đóng hẳn
  // (setTimeout để chạy sau bước dọn focus của Radix).
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (creating || created || !restoreFocus.current) return;
    restoreFocus.current = false;
    const id = setTimeout(() => createButtonRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, [creating, created]);

  const enabled = query.data?.enabled ?? true;
  const createButton = (
    <Button
      ref={createButtonRef}
      type="button"
      className={TOUCH_TARGET}
      onClick={() => setCreating(true)}
    >
      <Plus aria-hidden="true" />
      Tạo token
    </Button>
  );

  let body;
  if (query.isPending) {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true" data-testid="mcp-skeleton">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  } else if (query.isError) {
    body = (
      <SectionError
        title="Không tải được danh sách token"
        message={mcpErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const { tokens } = query.data;
    body = (
      <div className="flex flex-col gap-4">
        {!enabled && (
          <p
            role="status"
            className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground"
          >
            Kết nối ứng dụng AI đang tạm tắt
          </p>
        )}
        {tokens.length === 0 ? (
          <EmptyState
            title="Chưa có token nào"
            description="Tạo token để kết nối Claude Desktop hoặc IDE"
            action={enabled ? createButton : undefined}
          />
        ) : (
          <>
            {enabled && <div>{createButton}</div>}
            <McpTokenList tokens={tokens} />
          </>
        )}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Kết nối ứng dụng AI (MCP)</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Cho Claude Code, Claude Desktop hoặc VS Code đọc dữ liệu theo quyền tài khoản của bạn. Đổi
          mật khẩu sẽ thu hồi mọi token.
        </p>
        {body}
        <details className="rounded-lg border px-3 py-2">
          <summary className="min-h-11 cursor-pointer text-sm font-medium lg:min-h-9">
            Hướng dẫn kết nối
          </summary>
          <div className="pt-3 pb-1">
            <ConnectGuide siteUrl={siteUrl} role={role} />
          </div>
        </details>
      </CardContent>
      {creating && (
        <CreateTokenDialog
          role={role}
          onClose={() => {
            restoreFocus.current = true;
            setCreating(false);
          }}
          onCreated={(secret, token) => {
            setCreated({ secret, token });
            setCreating(false);
          }}
        />
      )}
      {created && (
        <TokenCreatedDialog
          secret={created.secret}
          siteUrl={siteUrl}
          role={role}
          onClose={() => {
            restoreFocus.current = true;
            setCreated(null);
          }}
        />
      )}
    </Card>
  );
}
