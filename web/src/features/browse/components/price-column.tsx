"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Cột phải dính của `/venues/[slug]` (ui-polish-2 4.2, TQ-5): từ 1024px dính khi cuộn, cao tối đa bằng
// khung nhìn và tự cuộn bên trong. Vùng cuộn được cần `tabIndex=0` + `role="group"` + tên để dùng bàn phím (axe
// scrollable-region-focusable), nhưng CHỈ gắn khi nội dung thật sự tràn để không thừa điểm dừng Tab.
// `children` là phần tử server nên bảng giá vẫn render sẵn trong HTML.

export function PriceColumn({ children, labelledBy }: { children: ReactNode; labelledBy: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      const overflowing = el.scrollHeight > el.clientHeight + 1;
      if (overflowing) {
        el.tabIndex = 0;
        // aria-labelledby chỉ hợp lệ trên phần tử có vai trò: dùng group (không dùng region để khỏi
        // thêm một landmark)
        el.setAttribute("role", "group");
        el.setAttribute("aria-labelledby", labelledBy);
      } else {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-labelledby");
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [labelledBy]);

  return (
    <div
      ref={ref}
      className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:p-1"
    >
      {children}
    </div>
  );
}
