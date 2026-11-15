"use client";

import type { ComponentProps, MouseEvent } from "react";

// Link đổi tab / trang của /account/bookings (design my-account 4.1): là thẻ <a> thật (mở tab mới,
// copy link được), nhưng bấm thường thì chỉ ghi URL bằng history.pushState – Next đồng bộ
// useSearchParams, nút Back quay lại tab / trang trước, và server không phải render lại trang
// (force-dynamic → requireArea → /api/auth/me mỗi lần bấm, cùng lý do booking 4.8).

const isPlainClick = (event: MouseEvent<HTMLAnchorElement>) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

type Props = Omit<ComponentProps<"a">, "href"> & { href: string };

export function HistoryLink({ href, onClick, ...props }: Props) {
  return (
    <a
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        if (`${window.location.pathname}${window.location.search}` !== href) {
          window.history.pushState(null, "", href);
        }
      }}
      {...props}
    />
  );
}
