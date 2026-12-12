import type { ComponentProps } from "react";
import { ChevronDown, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

/**
 * Nút tài khoản ở header, dùng chung cho dropdown (≥ 640px) và ngăn kéo (< 640px) nên đổi hình thức
 * không làm nút đổi kích thước (CLS 0). Nhận ref / props của Radix Trigger qua asChild.
 */
export function AccountTrigger({
  name,
  className,
  ...props
}: { name: string } & Omit<ComponentProps<typeof Button>, "children" | "variant" | "size">) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("max-w-[40vw] sm:max-w-xs", TOUCH_TARGET, className)}
      {...props}
    >
      <UserRound aria-hidden="true" />
      {/* React tự escape chuỗi: tên có thẻ HTML vẫn hiện nguyên văn (TC-229) */}
      <span className="truncate">{name}</span>
      <ChevronDown aria-hidden="true" />
    </Button>
  );
}
