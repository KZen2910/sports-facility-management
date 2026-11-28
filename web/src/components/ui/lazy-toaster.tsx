"use client";

import dynamic from "next/dynamic";

// Toaster (sonner + theo giao diện sáng / tối) chỉ cần sau khi người dùng thao tác: tải sau khi trang hydrate thay
// vì nằm trong JS ban đầu của mọi trang (Lighthouse Mobile, BUG-03 venue-browse). toast() gọi trước
// khi Toaster kịp tải thì không hiện – trang công khai không gọi toast lúc mở.
export const LazyToaster = dynamic(() => import("./sonner").then((mod) => mod.Toaster), {
  ssr: false,
});
