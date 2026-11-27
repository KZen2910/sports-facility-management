"use client";

import { KeyRound, MapPin, MoreVertical, Power, PowerOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/features/venues/components/shared";
import { EMPTY_VALUE, displayPhone, formatDate } from "@/lib/format";
import { MASKED_CONTACT_NOTE } from "@/components/contact/customer-contact";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { DataTableFrame, CELL, STICKY_HEAD } from "@/components/data-table/data-table-frame";
import { PlainHeader } from "@/components/data-table/sort-header";
import type { StaffItem } from "../types";

// Danh sách nhân viên (people design 4.1, AC-01.1): < 768px thẻ, từ 768px bảng có <th scope>. Mỗi
// dòng một menu thao tác (nút icon có aria-label "Thao tác với <tên>"); nút mang data-staff-id để
// hộp thoại trả focus về đúng nút khi đóng.

export type StaffAction = "assign" | "reset" | "status";

type Props = {
  staff: readonly StaffItem[];
  wide: boolean;
  onAction: (action: StaffAction, staff: StaffItem) => void;
};

export const staffTriggerSelector = (id: number) => `[data-staff-id="${id}"]`;

function Contact({ item }: { item: StaffItem }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="break-all">{item.email}</span>
      <span className="tabular-nums">
        {item.phone ? displayPhone(item.phone, item.contactMasked) : EMPTY_VALUE}
      </span>
      {item.contactMasked && (
        <span className="text-xs text-muted-foreground">{MASKED_CONTACT_NOTE}</span>
      )}
    </span>
  );
}

export function VenueBadges({ venues }: { venues: StaffItem["venues"] }) {
  if (venues.length === 0) {
    return <span className="text-sm text-muted-foreground">Chưa gán cụm</span>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Cụm sân được gán">
      {venues.map((v) => (
        <li
          key={v.id}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
            v.isActive ? "bg-background" : "border-dashed bg-muted text-muted-foreground",
          )}
        >
          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
          {v.name}
          {!v.isActive && <span> · Ngừng hoạt động</span>}
        </li>
      ))}
    </ul>
  );
}

function ActionsMenu({ item, onAction }: { item: StaffItem; onAction: Props["onAction"] }) {
  const itemClass = cn(TOUCH_MIN, "px-2.5");
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          data-staff-id={item.id}
          className="size-11 shrink-0 lg:size-9 lg:group-data-[density=compact]/table:size-7"
          aria-label={`Thao tác với ${item.name}`}
        >
          <MoreVertical aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className={itemClass} onSelect={() => onAction("assign", item)}>
          <MapPin aria-hidden="true" />
          Gán cụm sân
        </DropdownMenuItem>
        <DropdownMenuItem className={itemClass} onSelect={() => onAction("reset", item)}>
          <KeyRound aria-hidden="true" />
          Đặt lại mật khẩu
        </DropdownMenuItem>
        <DropdownMenuItem
          className={itemClass}
          variant={item.isActive ? "destructive" : "default"}
          onSelect={() => onAction("status", item)}
        >
          {item.isActive ? <PowerOff aria-hidden="true" /> : <Power aria-hidden="true" />}
          {item.isActive ? "Ngừng hoạt động" : "Mở lại"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function StaffList({ staff, wide, onAction }: Props) {
  if (wide) return <StaffTable staff={staff} onAction={onAction} />;
  return (
    <ul className="flex flex-col gap-3" data-testid="staff-cards">
      {staff.map((s) => (
        <li key={s.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-base font-semibold break-words">{s.name}</h2>
              <StatusBadge active={s.isActive} className="w-fit" />
            </div>
            <ActionsMenu item={s} onAction={onAction} />
          </div>
          <div className="text-sm text-foreground/80">
            <Contact item={s} />
          </div>
          <VenueBadges venues={s.venues} />
          <p className="text-xs text-muted-foreground">Ngày tạo {formatDate(s.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}

// API danh sách nhân viên không có kiểu sắp xếp nên tiêu đề chỉ là chữ (wave5 2.2).
function StaffTable({ staff, onAction }: Omit<Props, "wide">) {
  return (
    <DataTableFrame>
      <table className="w-full text-sm">
        <caption className="sr-only">Danh sách nhân viên</caption>
        <thead className={STICKY_HEAD}>
          <tr>
            <PlainHeader>Họ tên</PlainHeader>
            <PlainHeader>Liên hệ</PlainHeader>
            <PlainHeader>Cụm sân</PlainHeader>
            <PlainHeader>Trạng thái</PlainHeader>
            <PlainHeader>Ngày tạo</PlainHeader>
            <th scope="col" className={CELL}>
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {staff.map((s) => (
            <tr key={s.id} className="border-t align-top hover:bg-muted/30">
              <th scope="row" className={cn(CELL, "text-left font-medium")}>
                {s.name}
              </th>
              <td className={CELL}>
                <Contact item={s} />
              </td>
              <td className={CELL}>
                <VenueBadges venues={s.venues} />
              </td>
              <td className={CELL}>
                <StatusBadge active={s.isActive} />
              </td>
              <td className={cn(CELL, "whitespace-nowrap tabular-nums")}>
                {formatDate(s.createdAt)}
              </td>
              <td className={cn(CELL, "text-right")}>
                <ActionsMenu item={s} onAction={onAction} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableFrame>
  );
}

/** Đang tải: 4 thẻ (điện thoại) / 6 dòng bảng (máy tính). Dùng cho cả trang khách. */
export function PeopleListSkeleton({ wide, label }: { wide: boolean; label: string }) {
  return (
    <div role="status" data-testid="people-list-skeleton" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {wide ? (
        <div className="overflow-hidden rounded-lg border">
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              data-testid="skeleton-row"
              className="flex gap-4 border-b px-3 py-3 last:border-b-0"
            >
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      ) : (
        Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            data-testid="skeleton-card"
            className="flex flex-col gap-2 rounded-xl border p-4"
          >
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))
      )}
    </div>
  );
}
