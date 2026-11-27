import { Construction } from "lucide-react";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { cn } from "@/lib/utils";

/** Trang giữ chỗ cho màn hình thuộc chức năng làm ở bước sau trong lộ trình. */
export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-1 flex-col gap-4 py-8")}>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
        <Construction className="size-10 text-muted-foreground" aria-hidden="true" />
        <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
