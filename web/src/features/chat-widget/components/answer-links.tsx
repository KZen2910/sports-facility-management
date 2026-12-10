"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { BotLink } from "../answers/types";
import { isSafeHref } from "../links";

type Props = {
  links: readonly BotLink[];
  /** Gọi khi bấm một liên kết (điện thoại: đóng khung để thấy trang, BR-07). */
  onNavigate?: () => void;
};

/**
 * Nút liên kết dưới câu trả lời (BR-07): tối đa 2, chỉ đường dẫn nội bộ trong danh sách cho phép
 * (kiểm lại lúc chạy: allowlist, /venues/<slug>, /booking/new đúng khoảng; bỏ link lạ). Là thành phần riêng, không phân tích từ chữ. prefetch tắt: tránh
 * prefetch /account/bookings bị proxy.ts chuyển hướng với khách chưa đăng nhập.
 */
export function AnswerLinks({ links, onNavigate }: Props) {
  const safe = links.filter((link) => isSafeHref(link.href)).slice(0, 2);
  if (safe.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {safe.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          prefetch={false}
          onClick={onNavigate}
          className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          {link.label}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
