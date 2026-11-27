"use client";

import { Button } from "@/components/ui/button";
import { MASKED_CONTACT_NOTE } from "@/components/contact/customer-contact";
import { StatusBadge } from "@/features/venues/components/shared";
import { EMPTY_VALUE, displayPhone, formatDate, formatInteger } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  DataTableFrame,
  CELL,
  ROW_ACTION,
  STICKY_HEAD,
} from "@/components/data-table/data-table-frame";
import { PlainHeader, SortHeader } from "@/components/data-table/sort-header";
import { cn } from "@/lib/utils";
import type { CustomerSort } from "@/lib/validation/people";
import type { CustomerItem } from "../types";

// Danh sách khách (people design 4.2, AC-05.1): < 768px thẻ (cả thẻ là <button> mở chi tiết), từ
// 768px bảng có <th scope>, mỗi dòng nút "Xem". Phần tử mở chi tiết mang data-customer-id để bảng
// chi tiết trả focus về đúng chỗ khi đóng. Ngày theo giờ VN qua lib/format.

type Props = {
  customers: readonly CustomerItem[];
  wide: boolean;
  onOpen: (id: number) => void;
  /** Kiểu sắp đang dùng và hàm đổi (tiêu đề cột ở bảng, wave5 2.2). */
  sort: CustomerSort;
  onSort: (sort: CustomerSort) => void;
};

const lastPlayed = (c: CustomerItem) =>
  c.stats.lastPlayedAt ? formatDate(c.stats.lastPlayedAt) : EMPTY_VALUE;

const phoneText = (c: CustomerItem) =>
  c.phone ? displayPhone(c.phone, c.contactMasked) : EMPTY_VALUE;

export function CustomerList({ customers, wide, onOpen, sort, onSort }: Props) {
  if (wide)
    return <CustomerTable customers={customers} onOpen={onOpen} sort={sort} onSort={onSort} />;
  return (
    <ul className="flex flex-col gap-3" data-testid="customer-cards">
      {customers.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            data-customer-id={c.id}
            onClick={() => onOpen(c.id)}
            className="flex w-full flex-col gap-2 rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:bg-muted/50 focus-ring"
          >
            <span className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="text-base font-semibold break-words">{c.name}</span>
              <StatusBadge active={c.isActive} />
            </span>
            <span className="flex flex-col text-sm text-foreground/80">
              <span className="break-all">{c.email}</span>
              <span className="tabular-nums">{phoneText(c)}</span>
              {c.contactMasked && (
                <span className="text-xs text-muted-foreground">{MASKED_CONTACT_NOTE}</span>
              )}
            </span>
            <span className="grid w-full grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <span>
                Đã đặt: <strong>{formatInteger(c.stats.bookedCount)}</strong>
              </span>
              <span>
                Sắp tới: <strong>{formatInteger(c.stats.upcomingCount)}</strong>
              </span>
              <span>Chơi gần nhất: {lastPlayed(c)}</span>
              <span>Đăng ký: {formatDate(c.createdAt)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function CustomerTable({ customers, onOpen, sort, onSort }: Omit<Props, "wide">) {
  // API chỉ có một chiều cho mỗi kiểu sắp (tên A–Z, nhiều đơn sắp tới nhất, mới đăng ký nhất)
  const header = (
    label: string,
    value: CustomerSort,
    direction: "ascending" | "descending",
    actionLabel: string,
  ) => (
    <SortHeader
      label={label}
      direction={sort === value ? direction : null}
      actionLabel={actionLabel}
      onSort={() => onSort(value)}
    />
  );
  return (
    <DataTableFrame>
      <table className="w-full text-sm">
        <caption className="sr-only">Danh sách khách hàng</caption>
        <thead className={STICKY_HEAD}>
          <tr>
            {header("Họ tên", "name_asc", "ascending", "sắp xếp theo tên A–Z")}
            <PlainHeader>Liên hệ</PlainHeader>
            <PlainHeader>Đã đặt</PlainHeader>
            {header("Sắp tới", "upcoming_desc", "descending", "sắp xếp nhiều đơn sắp tới nhất")}
            <PlainHeader>Ngày chơi gần nhất</PlainHeader>
            {header("Ngày đăng ký", "created_desc", "descending", "sắp xếp mới đăng ký nhất")}
            <PlainHeader>Trạng thái</PlainHeader>
            <th scope="col" className={CELL}>
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {customers.map((c) => (
            <tr key={c.id} className="border-t align-top hover:bg-muted/30">
              <th scope="row" className={cn(CELL, "text-left font-medium")}>
                {c.name}
              </th>
              <td className={CELL}>
                <span className="flex flex-col">
                  <span className="break-all">{c.email}</span>
                  <span className="tabular-nums">{phoneText(c)}</span>
                  {c.contactMasked && (
                    <span className="text-xs text-muted-foreground">{MASKED_CONTACT_NOTE}</span>
                  )}
                </span>
              </td>
              <td className={cn(CELL, "tabular-nums")}>{formatInteger(c.stats.bookedCount)}</td>
              <td className={cn(CELL, "tabular-nums")}>{formatInteger(c.stats.upcomingCount)}</td>
              <td className={cn(CELL, "whitespace-nowrap tabular-nums")}>{lastPlayed(c)}</td>
              <td className={cn(CELL, "whitespace-nowrap tabular-nums")}>
                {formatDate(c.createdAt)}
              </td>
              <td className={CELL}>
                <StatusBadge active={c.isActive} />
              </td>
              <td className={cn(CELL, "text-right")}>
                <Button
                  type="button"
                  variant="outline"
                  data-customer-id={c.id}
                  className={cn(TOUCH_TARGET, ROW_ACTION)}
                  aria-label={`Xem khách ${c.name}`}
                  onClick={() => onOpen(c.id)}
                >
                  Xem
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableFrame>
  );
}
