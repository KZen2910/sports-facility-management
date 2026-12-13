import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

/**
 * Nút tài khoản ở header, dùng chung cho dropdown (≥ 640px) và ngăn kéo (< 640px) nên đổi hình thức
 * không làm nút đổi kích thước (CLS 0). Nhận ref / props của Radix Trigger qua asChild.
 */
export function AccountTrigger({
  user,
  className,
  ...props
}: { user: { id: number; name: string; avatarUrl: string | null } } & Omit<
  ComponentProps<typeof Button>,
  "children" | "variant" | "size"
>) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("max-w-[40vw] sm:max-w-xs", TOUCH_TARGET, className)}
      {...props}
    >
      {/* Ô 32px cố định: ảnh tải xong hay lỗi đều không đổi kích thước nút (CLS 0) */}
      <UserAvatar user={user} size={32} />
      {/* React tự escape chuỗi: tên có thẻ HTML vẫn hiện nguyên văn (TC-229) */}
      <span className="truncate">{user.name}</span>
      <ChevronDown aria-hidden="true" />
    </Button>
  );
}
