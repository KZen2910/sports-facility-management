"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InboxList } from "./inbox-list";
import { parseInboxId } from "./inbox-id";

// Khung Hộp thư (design live-chat 4.2, AC-05.3): từ 1024px là 2 cột (danh sách + cuộc đang chọn); dưới
// 1024px là 2 màn riêng: danh sách, bấm vào một cuộc thì chỉ còn nội dung cuộc (có nút quay lại).
// Đúng một h1 cho cả hai; chỉ ẩn bằng sr-only khi đang xem một cuộc trên điện thoại.

export function InboxShell({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const hasSelection = segment !== null;
  const selectedId = parseInboxId(segment);

  return (
    <div className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col">
      {/* Móc minh họa đầu trang mùa Noel (noel.css, chỉ ≥ lg): khung relative bọc h1, không đổi chữ */}
      <div data-season-slot="page-head" data-season-frame="head-inbox" className="relative">
        <h1
          className={cn(
            "px-4 pt-4 pb-2 text-xl font-semibold lg:px-8 lg:pt-6",
            hasSelection && "max-lg:sr-only",
          )}
        >
          Hộp thư
        </h1>
      </div>
      <div className="flex h-[calc(100dvh-8rem)] min-h-96 min-w-0 border-t lg:h-[calc(100dvh-9rem)]">
        <aside
          aria-label="Danh sách cuộc trò chuyện"
          className={cn(
            "min-w-0 flex-col lg:flex lg:w-96 lg:shrink-0 lg:border-r",
            hasSelection ? "hidden w-full" : "flex w-full",
          )}
        >
          <InboxList selectedId={selectedId} />
        </aside>
        <section
          aria-label="Cuộc trò chuyện"
          className={cn("min-w-0 flex-1 flex-col lg:flex", hasSelection ? "flex" : "hidden")}
        >
          {children}
        </section>
      </div>
    </div>
  );
}
