"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TOUCH_TARGET } from "@/lib/touch";

// Hộp "Mật khẩu tạm" dùng chung cho tạo nhân viên và đặt lại mật khẩu (people design 4.1, BR-03,
// BR-15). Mật khẩu chỉ đến từ props (state của mutation ở nơi gọi, gcTime 0); khi đóng, nơi gọi
// reset() mutation nên chuỗi biến khỏi DOM và bộ nhớ của TanStack Query. KHÔNG đưa vào URL, toast,
// console, storage. Đóng bằng "Tôi đã lưu mật khẩu" hoặc Esc; bấm ra ngoài không đóng (tránh mất
// mật khẩu vì lỡ tay).

export const ONE_TIME_NOTE = "Mật khẩu chỉ hiện một lần, hãy gửi cho nhân viên.";
export const CHANGE_NOTE = "Nhắc nhân viên đổi mật khẩu ở trang Tài khoản sau khi đăng nhập.";

type Props = {
  /** null = đóng. */
  password: string | null;
  /** Tên nhân viên (tiêu đề phụ). */
  staffName: string | null;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
};

type CopyState = "idle" | "copied" | "manual";

export function TempPasswordDialog({ password, staffName, onClose, onCloseAutoFocus }: Props) {
  const [copy, setCopy] = useState<CopyState>("idle");
  const textRef = useRef<HTMLParagraphElement>(null);
  // Mở lần sau bắt đầu lại từ "Sao chép"
  if (password === null && copy !== "idle") setCopy("idle");

  const selectText = () => {
    const node = textRef.current;
    const selection = window.getSelection();
    if (!node || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const copyPassword = async () => {
    if (password === null) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopy("copied");
    } catch {
      selectText();
      setCopy("manual");
    }
  };

  return (
    <Dialog open={password !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-[calc(100%-2rem)] sm:max-w-md"
        showCloseButton={false}
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>Mật khẩu tạm</DialogTitle>
          <DialogDescription>
            {staffName ? `Mật khẩu đăng nhập của ${staffName}. ` : ""}
            {ONE_TIME_NOTE}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <p
            ref={textRef}
            aria-live="polite"
            data-testid="temp-password"
            className="rounded-lg border bg-muted px-3 py-3 text-center font-mono text-2xl font-semibold tracking-wider whitespace-nowrap select-all"
          >
            {password}
          </p>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            onClick={() => void copyPassword()}
          >
            {copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copy === "copied" ? "Đã sao chép" : "Sao chép"}
          </Button>
          <p role="status" className="min-h-5 text-sm">
            {copy === "manual" && "Hãy sao chép thủ công (đã chọn sẵn mật khẩu)"}
          </p>
          <p className="text-sm text-muted-foreground">{CHANGE_NOTE}</p>
        </div>
        <DialogFooter>
          <Button type="button" className={TOUCH_TARGET} onClick={onClose}>
            Tôi đã lưu mật khẩu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
