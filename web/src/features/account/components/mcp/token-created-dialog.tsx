"use client";

import { useRef } from "react";
import { TriangleAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/roles";
import { TOUCH_TARGET } from "@/lib/touch";
import { ConnectGuide } from "./connect-guide";
import { CopyButton } from "./copy-button";

/**
 * Hiện token đầy đủ MỘT lần (AC-01.1). Token chỉ nằm trong props của hộp thoại này; nơi gọi xoá khỏi
 * state khi `onClose` nên không còn trong DOM, cache hay storage.
 */
export function TokenCreatedDialog({
  secret,
  siteUrl,
  role,
  onClose,
}: {
  secret: string;
  siteUrl: string;
  role: Role;
  onClose: () => void;
}) {
  const secretRef = useRef<HTMLElement>(null);

  // Clipboard lỗi: bôi đen token để người dùng nhấn Ctrl/Cmd+C
  const selectSecret = () => {
    const node = secretRef.current;
    if (!node) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
        // Bấm ra ngoài không đóng (tránh mất token do bấm nhầm); chỉ nút "Tôi đã lưu token" và Esc
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Token đã tạo</DialogTitle>
          <DialogDescription>
            Dán token vào ứng dụng AI của bạn theo hướng dẫn bên dưới.
          </DialogDescription>
        </DialogHeader>

        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>Token chỉ hiện một lần. Hãy lưu lại ngay, không chia sẻ cho người khác.</p>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Token của bạn</p>
          <code
            ref={secretRef}
            data-testid="mcp-secret"
            className="rounded-md border bg-muted px-3 py-2 text-xs break-all select-all"
          >
            {secret}
          </code>
          <CopyButton text={secret} label="Sao chép token" onFail={selectSecret} />
        </div>

        <ConnectGuide siteUrl={siteUrl} role={role} token={secret} />

        <DialogFooter showCloseButton={false}>
          <Button type="button" className={TOUCH_TARGET} onClick={onClose}>
            Tôi đã lưu token
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
