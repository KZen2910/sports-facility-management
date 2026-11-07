import Link from "next/link";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { defaultPathFor, type Role } from "@/lib/roles";

/**
 * Hiện thay cho nội dung khu vực khi sai vai trò (AC-05.2), giữ nguyên URL.
 * Chỉ là trải nghiệm; quyền thật do API chặn (403 FORBIDDEN).
 */
export function Forbidden({ role }: { role: Role }) {
  const home = defaultPathFor(role);
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <ShieldX className="size-12 text-destructive" aria-hidden="true" />
      <h1 className="text-xl font-semibold">Bạn không có quyền truy cập trang này</h1>
      <p className="text-sm text-muted-foreground">
        Tài khoản của bạn không được phép xem khu vực này. Nếu cần quyền, hãy liên hệ quản lý sân.
      </p>
      <Button asChild>
        <Link href={home}>{home === "/" ? "Về trang chủ" : "Về trang của tôi"}</Link>
      </Button>
    </div>
  );
}
