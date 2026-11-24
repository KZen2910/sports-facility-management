"use client";

import { Button } from "@/components/ui/button";
import { MASKED_CONTACT_NOTE } from "@/components/contact/customer-contact";
import { StatusBadge } from "@/features/venues/components/shared";
import { EMPTY_VALUE, displayPhone, formatDate, formatInteger } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import type { CustomerItem } from "../types";

// Danh sách khách (people design 4.2, AC-05.1): < 768px thẻ (cả thẻ là <button> mở chi tiết), từ
// 768px bảng có <th scope>, mỗi dòng nút "Xem". Phần tử mở chi tiết mang data-customer-id để bảng
// chi tiết trả focus về đúng chỗ khi đóng. Ngày theo giờ VN qua lib/format.

type Props = {
  customers: readonly CustomerItem[];
  wide: boolean;
  onOpen: (id: number) => void;
};

const lastPlayed = (c: CustomerItem) =>
  c.stats.lastPlayedAt ? formatDate(c.stats.lastPlayedAt) : EMPTY_VALUE;

const phoneText = (c: CustomerItem) =>
  c.phone ? displayPhone(c.phone, c.contactMasked) : EMPTY_VALUE;

export function CustomerList({ customers, wide, onOpen }: Props) {
  if (wide) return <CustomerTable customers={customers} onOpen={onOpen} />;
  return (
    <ul className="flex flex-col gap-3" data-testid="customer-cards">
      {customers.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            data-customer-id={c.id}
            onClick={() => onOpen(c.id)}
            className="flex w-full flex-col gap-2 rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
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

function CustomerTable({ customers, onOpen }: Omit<Props, "wide">) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">Danh sách khách hàng</caption>
        <thead className="bg-muted/50 text-left">
          <tr>
            {[
              "Họ tên",
              "Liên hệ",
              "Đã đặt",
              "Sắp tới",
              "Ngày chơi gần nhất",
              "Ngày đăng ký",
              "Trạng thái",
            ].map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
            <th scope="col" className="px-3 py-2">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {customers.map((c) => (
            <tr key={c.id} className="border-t align-top hover:bg-muted/30">
              <th scope="row" className="px-3 py-2 text-left font-medium">
                {c.name}
              </th>
              <td className="px-3 py-2">
                <span className="flex flex-col">
                  <span className="break-all">{c.email}</span>
                  <span className="tabular-nums">{phoneText(c)}</span>
                  {c.contactMasked && (
                    <span className="text-xs text-muted-foreground">{MASKED_CONTACT_NOTE}</span>
                  )}
                </span>
              </td>
              <td className="px-3 py-2 tabular-nums">{formatInteger(c.stats.bookedCount)}</td>
              <td className="px-3 py-2 tabular-nums">{formatInteger(c.stats.upcomingCount)}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{lastPlayed(c)}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                {formatDate(c.createdAt)}
              </td>
              <td className="px-3 py-2">
                <StatusBadge active={c.isActive} />
              </td>
              <td className="px-3 py-2 text-right">
                <Button
                  type="button"
                  variant="outline"
                  data-customer-id={c.id}
                  className={TOUCH_TARGET}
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
    </div>
  );
}
