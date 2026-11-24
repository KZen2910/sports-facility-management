import { CircleAlert } from "lucide-react";

/**
 * Thông báo lỗi chung phía trên form (sai thông tin đăng nhập, giới hạn số lần, lỗi mạng...). Chữ đỏ
 * đậm (red-800) thay cho text-destructive: trên nền destructive/10 text-destructive chỉ đạt 4:1, dưới
 * mức AA 4.5:1 (axe color-contrast, people FE-9).
 */
export function FormAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-200"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}
