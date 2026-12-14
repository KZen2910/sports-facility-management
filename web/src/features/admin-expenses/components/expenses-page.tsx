"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { BlockEmpty, BlockError } from "@/components/charts/block-states";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { PAGE_SPACING } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { vnToday } from "@/features/browse/dates";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useVenueList } from "@/features/venues/api";
import { expenseCategoryLabel } from "@/lib/expense-category";
import { isApiError } from "@/lib/api";
import { formatDateTime, formatMonthKey, formatVnd } from "@/lib/format";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  MIN_EXPENSE_MONTH,
  addMonthKey,
  allowedMonths,
  maxExpenseMonth,
} from "@/lib/validation/expenses";
import { useDeleteExpense, useExpenses, useMarkNoExpense } from "../api";
import {
  EXPENSE_DELETE_ERROR,
  EXPENSE_LOAD_ERROR,
  expenseErrorMessage,
  isStaleExpenseError,
} from "../errors";
import { expensesHref, parseExpensesParams } from "../search-params";
import type { ExpenseItem, ExpenseVenue } from "../types";
import { ExpenseFormDialog, type ExpenseDialogTarget } from "./expense-form-dialog";

// /admin/analytics/expenses phía trình duyệt (design 4.4, FE-8, AC-05.1..AC-05.7). URL: ?month&venueId.
// Danh sách nhóm theo cụm; mỗi khoản một hàng bảng (từ md) / một thẻ (dưới md) – cùng một <table>, đổi
// kiểu hiển thị bằng class nên không nhân đôi DOM. 4 trạng thái: skeleton 3 cụm / lỗi + Thử lại /
// rỗng + "Thêm chi phí" / có dữ liệu. Quyền thật do API kiểm tra (403, 403 demo).

const SELECT_CLASS = cn(
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm lg:h-9",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
);
const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

const STATUS_LABEL = {
  ENTERED: "Đã nhập",
  NO_EXPENSE: "Không có chi phí",
  MISSING: "Chưa nhập chi phí",
} as const;

export function ExpensesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [today] = useState(() => vnToday());
  const { month, venueId, needsCleanup } = parseExpensesParams(searchParams, today);
  const monthId = useId();
  const venueSelectId = useId();

  const venues = useVenueList({ q: "", status: "all", page: 1, pageSize: 50 });
  const expenses = useExpenses(month, venueId);
  const mark = useMarkNoExpense();
  const del = useDeleteExpense();
  const [dialog, setDialog] = useState<ExpenseDialogTarget | null>(null);
  const [deleting, setDeleting] = useState<{ venue: ExpenseVenue; item: ExpenseItem } | null>(null);

  useEffect(() => {
    if (needsCleanup) replaceUrl(expensesHref({ month, venueId }));
  }, [needsCleanup, month, venueId]);

  const authRedirect = useAuthRedirect(expenses.error ?? venues.error);
  const forbidden = isApiError(expenses.error) && expenses.error.code === "FORBIDDEN";
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const venueList = venues.data?.data ?? [];
  const venueChoices = [...venueList].sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "vi"),
  );
  const data = expenses.data?.data;
  const hold = authRedirect || forbidden;
  const loading = hold || expenses.isPending;

  const go = (next: { month?: string; venueId?: number | null }) =>
    pushUrl(
      expensesHref({
        month: next.month ?? month,
        venueId: next.venueId === undefined ? venueId : next.venueId,
      }),
    );
  const maxMonth = maxExpenseMonth(today);
  const months = allowedMonths(today);

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await del.mutateAsync({ id: deleting.item.id, version: deleting.item.version });
      toast.success("Đã xoá chi phí");
      setDeleting(null);
    } catch (error) {
      toast.error(expenseErrorMessage(error, EXPENSE_DELETE_ERROR));
      if (isStaleExpenseError(error)) setDeleting(null);
    }
  };

  const toggleMark = async (venue: ExpenseVenue) => {
    try {
      await mark.mutateAsync({ month, venueId: venue.id, marked: venue.status === "MISSING" });
    } catch (error) {
      toast.error(expenseErrorMessage(error, EXPENSE_DELETE_ERROR));
    }
  };

  let body: ReactNode;
  if (loading) {
    body = (
      <div className="flex flex-col gap-4" data-testid="expenses-skeleton">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-32 w-full rounded-xl" />
        ))}
      </div>
    );
  } else if (expenses.isError || !data) {
    body = (
      <div className="rounded-xl border bg-background p-4">
        <BlockError title={EXPENSE_LOAD_ERROR} onRetry={() => void expenses.refetch()} />
      </div>
    );
  } else {
    const noItems = data.venues.every((v) => v.items.length === 0);
    body = (
      <div className="flex flex-col gap-4" aria-busy={expenses.isPlaceholderData || undefined}>
        {noItems && (
          <BlockEmpty
            message={`Tháng ${formatMonthKey(month)} chưa có khoản chi phí nào`}
            action={
              <Button
                type="button"
                className={TOUCH_TARGET}
                onClick={() => setDialog({ kind: "create", month, venueId })}
              >
                <Plus aria-hidden="true" />
                Thêm chi phí
              </Button>
            }
          />
        )}
        {data.venues.map((venue) => (
          <VenueSection
            key={venue.id}
            venue={venue}
            month={month}
            marking={mark.isPending}
            onEdit={(item) =>
              setDialog({ kind: "edit", month, venueId: venue.id, venueName: venue.name, item })
            }
            onDelete={(item) => setDeleting({ venue, item })}
            onToggleMark={() => void toggleMark(venue)}
          />
        ))}
      </div>
    );
  }

  const deleteText = deleting
    ? `Xoá khoản ${expenseCategoryLabel(deleting.item.category)} ${formatVnd(deleting.item.amount)} của ${deleting.venue.name} tháng ${formatMonthKey(month)}?`
    : "";

  return (
    <div className={`flex w-full min-w-0 flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <h1 className="type-h1">Chi phí</h1>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="flex flex-col gap-1.5 lg:w-60">
          <Label htmlFor={monthId}>Tháng</Label>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="size-11 shrink-0 lg:size-9"
              aria-label="Tháng trước"
              disabled={month <= MIN_EXPENSE_MONTH}
              onClick={() => go({ month: addMonthKey(month, -1) })}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <select
              id={monthId}
              className={SELECT_CLASS}
              value={month}
              onChange={(e) => go({ month: e.target.value })}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthKey(m)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              className="size-11 shrink-0 lg:size-9"
              aria-label="Tháng sau"
              disabled={month >= maxMonth}
              onClick={() => go({ month: addMonthKey(month, 1) })}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 lg:w-60">
          <Label htmlFor={venueSelectId}>Cụm sân</Label>
          <select
            id={venueSelectId}
            className={SELECT_CLASS}
            value={venueId === null ? "" : String(venueId)}
            onChange={(e) => go({ venueId: e.target.value === "" ? null : Number(e.target.value) })}
          >
            <option value="">Tất cả cụm sân</option>
            {venueChoices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.isActive ? v.name : `${v.name} (Ngừng hoạt động)`}
              </option>
            ))}
            {venueId !== null && !venueList.some((v) => v.id === venueId) && (
              <option value={venueId}>{`Cụm #${venueId}`}</option>
            )}
          </select>
        </div>
        <div className="flex flex-1 items-end justify-between gap-3 lg:justify-end">
          {data && (
            <p className="text-sm text-muted-foreground">
              Tổng tháng{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {formatVnd(data.total)}
              </span>
            </p>
          )}
          <Button
            type="button"
            className={TOUCH_TARGET}
            onClick={() => setDialog({ kind: "create", month, venueId })}
          >
            <Plus aria-hidden="true" />
            Thêm chi phí
          </Button>
        </div>
      </div>

      {body}

      <ExpenseFormDialog
        target={dialog}
        onClose={() => setDialog(null)}
        venues={venueList}
        todayVn={today}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xoá chi phí"
        description={deleteText}
        confirmLabel="Xoá"
        destructive
        pending={del.isPending}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function VenueSection({
  venue,
  month,
  marking,
  onEdit,
  onDelete,
  onToggleMark,
}: {
  venue: ExpenseVenue;
  month: string;
  marking: boolean;
  onEdit: (item: ExpenseItem) => void;
  onDelete: (item: ExpenseItem) => void;
  onToggleMark: () => void;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl border bg-background p-4 lg:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={titleId} className="text-base font-semibold">
            {venue.name}
          </h2>
          {!venue.isActive && <Badge variant="secondary">Ngừng hoạt động</Badge>}
          <Badge variant={venue.status === "MISSING" ? "destructive" : "outline"}>
            {STATUS_LABEL[venue.status]}
          </Badge>
        </div>
        <p className="text-sm font-semibold tabular-nums">{formatVnd(venue.total)}</p>
      </div>

      {venue.status === "ENTERED" && venue.items.length > 0 && (
        <ExpenseTable venue={venue} onEdit={onEdit} onDelete={onDelete} month={month} />
      )}
      {venue.status === "MISSING" && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">Chưa nhập chi phí</p>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            disabled={marking}
            onClick={onToggleMark}
          >
            Đánh dấu tháng này không có chi phí
          </Button>
        </div>
      )}
      {venue.status === "NO_EXPENSE" && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">Không có chi phí</p>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            disabled={marking}
            onClick={onToggleMark}
          >
            Bỏ đánh dấu
          </Button>
        </div>
      )}
    </section>
  );
}

function ExpenseTable({
  venue,
  month,
  onEdit,
  onDelete,
}: {
  venue: ExpenseVenue;
  month: string;
  onEdit: (item: ExpenseItem) => void;
  onDelete: (item: ExpenseItem) => void;
}) {
  const cell =
    "flex items-baseline justify-between gap-3 py-1 before:text-xs before:text-muted-foreground before:content-[attr(data-label)] md:table-cell md:px-3 md:py-2 md:before:content-none";
  return (
    <table className="w-full text-sm md:table-fixed">
      <caption className="sr-only">
        Khoản chi phí của {venue.name} tháng {formatMonthKey(month)}
      </caption>
      <thead className="hidden bg-muted/50 md:table-header-group">
        <tr>
          <th scope="col" className="w-40 px-3 py-2 text-left font-medium">
            Danh mục
          </th>
          <th scope="col" className="w-36 px-3 py-2 text-right font-medium">
            Số tiền
          </th>
          <th scope="col" className="px-3 py-2 text-left font-medium">
            Ghi chú
          </th>
          <th scope="col" className="w-60 px-3 py-2 text-left font-medium">
            Sửa lần cuối
          </th>
          <th scope="col" className="w-28 px-3 py-2 text-right font-medium">
            <span className="sr-only">Thao tác</span>
          </th>
        </tr>
      </thead>
      <tbody className="flex flex-col gap-3 md:table-row-group">
        {venue.items.map((item) => {
          const label = expenseCategoryLabel(item.category);
          const money = formatVnd(item.amount);
          return (
            <tr
              key={item.id}
              className="block rounded-lg border p-3 md:table-row md:rounded-none md:border-0 md:border-t md:p-0"
            >
              <th scope="row" data-label="Danh mục" className={cn(cell, "text-left font-medium")}>
                {label}
              </th>
              <td data-label="Số tiền" className={cn(cell, "tabular-nums md:text-right")}>
                {money}
              </td>
              <td data-label="Ghi chú" className={cn(cell, "break-words")}>
                {item.note ?? "—"}
              </td>
              <td data-label="Sửa lần cuối" className={cn(cell, "text-muted-foreground")}>
                {`${formatDateTime(item.updatedAt)} · ${item.updatedBy.name}`}
              </td>
              <td className="flex justify-end gap-2 pt-2 md:table-cell md:px-3 md:py-2 md:text-right md:whitespace-nowrap">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 lg:size-8"
                  aria-label={`Sửa khoản ${label} ${money}`}
                  onClick={() => onEdit(item)}
                >
                  <Pencil aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 lg:size-8"
                  aria-label={`Xoá khoản ${label} ${money}`}
                  onClick={() => onDelete(item)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
