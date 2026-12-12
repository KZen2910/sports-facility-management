import type { AccountMenuItem } from "./account-menu-items";

/** Huy hiệu số cuộc chưa đọc của "Hộp thư"; chữ sr-only đọc đầy đủ cho trình đọc màn hình. */
export function AccountBadge({ item }: { item: AccountMenuItem }) {
  if (item.badge <= 0) return null;
  return (
    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
      <span aria-hidden="true">{item.badgeLabel}</span>
      <span className="sr-only">{item.badge} cuộc chưa đọc</span>
    </span>
  );
}
