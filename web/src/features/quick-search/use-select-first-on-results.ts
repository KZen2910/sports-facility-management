"use client";

import { useEffect, type RefObject } from "react";

/**
 * cmdk chỉ tự chọn dòng đầu khi chưa có dòng nào được chọn, nên khi kết quả máy chủ về (hoặc chữ gõ đổi)
 * ta đưa lựa chọn về dòng đầu bằng một phím Home giả, để Enter mở đúng kết quả tốt nhất (đơn khớp mã)
 * thay vì dòng "Trang" đã được chọn lúc chưa có kết quả. Không dùng `value` điều khiển của cmdk: chế độ
 * đó làm mất aria-activedescendant của ô nhập.
 *
 * `selectionKey` đổi mỗi khi chữ gõ hoặc chuỗi đã có kết quả đổi; "|" (cả hai rỗng) = trạng thái đầu,
 * không cần đưa lựa chọn về đâu.
 */
export function useSelectFirstOnResults(
  rootRef: RefObject<HTMLElement | null>,
  typed: string,
  resultsFor: string,
): void {
  const selectionKey = `${typed}|${resultsFor}`;
  useEffect(() => {
    if (selectionKey === "|") return;
    rootRef.current?.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
  }, [rootRef, selectionKey]);
}
