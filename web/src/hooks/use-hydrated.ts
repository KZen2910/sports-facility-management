"use client";

import { useSyncExternalStore } from "react";

// true sau khi React đã hydrate ở trình duyệt; false khi render trên server và ở lần render hydrate
// đầu tiên. Dùng để khoá nút submit của form trước khi JS chạy (review my-account L2): bấm sớm sẽ gửi
// form theo kiểu HTML thuần, bỏ qua kiểm tra Zod và lời gọi API.

const subscribe = () => () => {};

export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
