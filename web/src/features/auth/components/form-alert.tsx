import { CircleAlert } from "lucide-react";

/** Thông báo lỗi chung phía trên form (sai thông tin đăng nhập, giới hạn số lần, lỗi mạng...). */
export function FormAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}
