"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useTransition,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import { VenueResultsSkeleton } from "./venue-results-skeleton";

// Chuyển trang trong /venues (đổi bộ lọc, sang trang khác) có skeleton mà không cần Suspense
// (BUG-02). Trang render kết quả ngay trong HTML ban đầu (không loading.tsx, không Suspense) để tắt
// JavaScript vẫn thấy bộ lọc và kết quả. Khi có JS, điều hướng chạy trong startTransition: Next giữ
// trang cũ tới khi có dữ liệu mới, còn vùng kết quả đổi sang skeleton 6 thẻ (AC-02.7).

type SearchTransition = { pending: boolean; navigate: (href: string) => void };

const SearchTransitionContext = createContext<SearchTransition | null>(null);

export function SearchTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const navigate = (href: string) => startTransition(() => router.push(href));
  return (
    <SearchTransitionContext value={{ pending, navigate }}>{children}</SearchTransitionContext>
  );
}

/** Ngoài provider (không xảy ra trong /venues): điều hướng thường, không có trạng thái chờ. */
export function useSearchTransition(): SearchTransition {
  const router = useRouter();
  return use(SearchTransitionContext) ?? { pending: false, navigate: (href) => router.push(href) };
}

/** Vùng kết quả: đang chuyển trang → skeleton, xong → kết quả mới (render trên server). */
export function PendingResults({ children }: { children: ReactNode }) {
  const { pending } = useSearchTransition();
  return pending ? <VenueResultsSkeleton /> : children;
}

const isPlainClick = (event: MouseEvent<HTMLAnchorElement>) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey &&
  !event.defaultPrevented;

/**
 * Link trong /venues (phân trang, "Xoá bộ lọc"): vẫn là thẻ a có href thật (Google đọc được, chạy
 * khi tắt JS, mở tab mới bằng Ctrl / giữa chuột); bấm thường thì điều hướng trong transition.
 */
export function SearchLink({
  href,
  onClick,
  ...props
}: ComponentProps<typeof Link> & { href: string }) {
  const { navigate } = useSearchTransition();
  return (
    <Link
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (!isPlainClick(event)) return;
        event.preventDefault();
        navigate(href);
      }}
      {...props}
    />
  );
}
