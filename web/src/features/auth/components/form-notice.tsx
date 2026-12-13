import { CircleCheck } from "lucide-react";

/** Thông báo thành công phía trên form (đọc tự động bằng trình đọc màn hình, role="status"). */
export function FormNotice({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-foreground"
    >
      <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}
