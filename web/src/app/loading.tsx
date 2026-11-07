import { Skeleton } from "@/components/ui/skeleton";

// Khung chờ khi trang đang render ở server (ví dụ layout khu vực đang hỏi /api/auth/me).
export default function Loading() {
  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-8"
      aria-busy="true"
      aria-label="Đang tải trang"
    >
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-full max-w-md" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
