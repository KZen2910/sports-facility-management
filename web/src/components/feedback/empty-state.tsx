import type { ReactNode } from "react";

// Dùng chung cho mọi màn hình lấy dữ liệu (trạng thái rỗng, docs/plan.md 6.2).

/** Khối trạng thái rỗng: câu chính, hướng dẫn và nút hành động. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
      <span className="text-muted-foreground [&_svg]:size-10">{icon}</span>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}
