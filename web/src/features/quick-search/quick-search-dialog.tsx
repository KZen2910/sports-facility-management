"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { RotateCw, X } from "lucide-react";
import { DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { PRIMARY_TOUR } from "@/features/guided-tours/primary-tours";
import { startTour } from "@/features/guided-tours/tour-store";
import { getErrorMessage } from "@/lib/error-messages";
import { QUICK_SEARCH_ERRORS, MAX_QUERY_LENGTH, useQuickSearch } from "./api";
import { catalogFor, filterCatalog } from "./catalog";
import { useModifierLabel } from "./platform";
import { pushRecent, readRecent } from "./recent";
import {
  BookingRowContent,
  LabelRowContent,
  PersonRowContent,
  RowIcon,
  VenueRowContent,
} from "./result-rows";
import { useSelectFirstOnResults } from "./use-select-first-on-results";
import {
  buildGroups,
  countResults,
  type GroupModel,
  type Row,
  type SearchRole,
} from "./view-model";

// Khung "Tìm nhanh" (Ctrl+K), chunk TẢI LƯỜI (design ux-power 4.2, FE-10). Quản lý: đơn theo mã, khách,
// nhân viên, cụm sân. Nhân viên: đơn hôm nay + cụm được gán. Cả hai: trang và hành động điều hướng.
// ≥ 640px: hộp giữa màn hình; < 640px: toàn màn hình (có nút Đóng cho cảm ứng).

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: SearchRole;
  userId: number;
  /** Radix không có trigger để trả focus: nơi mở khung tự trả focus về chỗ cũ ở đây. */
  onCloseAutoFocus?: (event: Event) => void;
  /** Chữ gõ sẵn (chỉ Storybook / test dùng để dựng sẵn một trạng thái). */
  initialQuery?: string;
};

const DIALOG_CLASS = [
  // Điện thoại: toàn màn hình
  "flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 rounded-none ring-0",
  "top-0 left-0 translate-x-0 translate-y-0",
  // ≥ 640px: hộp giữa, cách mép trên
  "sm:top-[10vh] sm:left-1/2 sm:h-auto sm:max-h-[80vh] sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:rounded-xl sm:ring-1",
].join(" ");

export default function QuickSearchDialog({
  open,
  onOpenChange,
  role,
  userId,
  onCloseAutoFocus,
  initialQuery = "",
}: Props) {
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      className={DIALOG_CLASS}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {/* Radix chỉ dựng nội dung khi mở: mỗi lần mở là một Body mới (ô tìm trống, "Gần đây" đọc lại) */}
      <Body onOpenChange={onOpenChange} role={role} userId={userId} initialQuery={initialQuery} />
    </CommandDialog>
  );
}

/** Lỗi gọi lại cũng không khác (đúng tốc độ, sai quyền, hết phiên): hiện câu riêng, không có nút "Thử lại". */
const NO_RETRY_ERRORS = new Set([
  TOO_MANY_REQUESTS,
  "BAD_REQUEST",
  "FORBIDDEN",
  "UNAUTHORIZED",
  "SESSION_EXPIRED",
]);

const GENERIC_ERROR = "Không tải được kết quả";

function describeError(error: unknown): { text: string; canRetry: boolean } {
  const code = isApiError(error) ? error.code : null;
  if (code !== null && NO_RETRY_ERRORS.has(code)) {
    return { text: getErrorMessage(error, QUICK_SEARCH_ERRORS), canRetry: false };
  }
  return { text: GENERIC_ERROR, canRetry: true };
}

function Body({
  onOpenChange,
  role,
  userId,
  initialQuery = "",
}: Omit<Props, "open" | "onCloseAutoFocus">) {
  const router = useRouter();
  const modifier = useModifierLabel();
  const [input, setInput] = useState(initialQuery);
  // Đọc localStorage một lần khi mở; chọn mục nào thì ghi lại và đóng khung
  const [recent] = useState(() => readRecent(userId));
  const { dataQ, resultsFor, typed, data, searching, error, refetch } = useQuickSearch(input);

  const groups = useMemo(
    () =>
      buildGroups({
        role,
        // Chuỗi mà dữ liệu đang hiện THUỘC VỀ (không phải chuỗi debounce mới nhất khi còn kết quả cũ)
        q: dataQ,
        data,
        pages: filterCatalog(catalogFor(role, "page"), typed),
        actions: filterCatalog(catalogFor(role, "action"), typed),
        recent: typed === "" ? recent : [],
      }),
    [role, dataQ, data, typed, recent],
  );
  const total = countResults(groups);

  const rootRef = useRef<HTMLDivElement>(null);
  useSelectFirstOnResults(rootRef, typed, resultsFor);

  const typing = typed !== "";
  const showError = error !== null && !searching;
  const { text: errorText, canRetry } = describeError(error);
  const showSkeleton = searching && data === undefined;
  const showEmpty = typing && !searching && !showError && total === 0;

  let announcement = "";
  if (searching) announcement = "Đang tìm…";
  else if (showError) announcement = errorText;
  else if (typing) announcement = total > 0 ? `${total} kết quả` : "Không tìm thấy kết quả";

  const select = (row: Row) => {
    if (row.recent) pushRecent(userId, row.recent);
    onOpenChange(false);
    if ("effect" in row && row.effect === "tour") {
      // Đợi Radix trả focus về nút gọi khung rồi mới bắt đầu bài hướng dẫn (để nó trả focus đúng chỗ)
      setTimeout(() => startTour(PRIMARY_TOUR[role]), 0);
      return;
    }
    router.push(row.href);
  };

  // Ctrl+Enter / Cmd+Enter: mở dòng đang chọn ở tab mới. Chặn ở pha capture để cmdk không xử lý Enter.
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== "Enter" ||
      !(event.ctrlKey || event.metaKey) ||
      event.nativeEvent.isComposing
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const href = event.currentTarget
      .querySelector<HTMLElement>('[cmdk-item][data-selected="true"]')
      ?.getAttribute("data-href");
    if (href) window.open(href, "_blank", "noopener");
  };

  return (
    <Command
      ref={rootRef}
      label="Tìm nhanh"
      shouldFilter={false}
      loop
      vimBindings={false}
      onKeyDownCapture={onKeyDownCapture}
      className="min-h-0 flex-1 rounded-none sm:rounded-xl"
    >
      <CommandInput
        value={input}
        onValueChange={setInput}
        maxLength={MAX_QUERY_LENGTH}
        placeholder="Tìm đơn, khách, cụm sân, trang…"
        autoComplete="off"
        endAdornment={
          <DialogClose asChild>
            <Button variant="ghost" size="icon" className="size-11 lg:size-9" aria-label="Đóng">
              <X aria-hidden="true" />
            </Button>
          </DialogClose>
        }
      />

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {showSkeleton ? <ResultSkeleton /> : null}
      {showError ? (
        <ErrorNotice text={errorText} onRetry={canRetry ? () => void refetch() : null} />
      ) : null}
      {showEmpty ? <EmptyNotice typed={typed} role={role} /> : null}

      {groups.length > 0 ? (
        <ResultList
          groups={groups}
          busy={searching}
          dim={searching && !showSkeleton}
          onSelect={select}
        />
      ) : null}

      <p className="hidden items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground sm:flex">
        <span>↑ ↓ chọn</span>
        <span>Enter mở</span>
        <span>{modifier} Enter mở tab mới</span>
        <span>Esc đóng</span>
      </p>
    </Command>
  );
}

function ResultSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2 p-3">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

function ErrorNotice({ text, onRetry }: { text: string; onRetry: (() => void) | null }) {
  return (
    <div className="flex flex-col items-start gap-2 border-b p-3 text-sm">
      <p>{text}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="h-11 lg:h-8" onClick={onRetry}>
          <RotateCw aria-hidden="true" />
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}

function EmptyNotice({ typed, role }: { typed: string; role: SearchRole }) {
  return (
    <div className="flex flex-col gap-1 p-6 text-center text-sm">
      <p>Không tìm thấy kết quả cho “{typed}”</p>
      <p className="text-muted-foreground">
        {role === "ADMIN"
          ? "Thử gõ mã đơn (ví dụ #000123), tên hoặc số điện thoại khách, hoặc tên cụm sân."
          : "Nhân viên tìm được đơn hôm nay và cụm sân được phân công. Thử gõ tên hoặc số điện thoại khách."}
      </p>
    </div>
  );
}

type ResultListProps = {
  groups: readonly GroupModel[];
  busy: boolean;
  dim: boolean;
  onSelect: (row: Row) => void;
};

function ResultList({ groups, busy, dim, onSelect }: ResultListProps) {
  return (
    <CommandList aria-busy={busy} className={dim ? "opacity-70" : undefined}>
      {groups.map((group) => (
        <CommandGroup key={group.id} heading={group.heading}>
          {group.rows.map((row) => (
            <CommandItem
              key={row.value}
              value={row.value}
              data-href={row.href || undefined}
              onSelect={() => onSelect(row)}
            >
              {row.kind === "seeAll" ? null : <RowIcon kind={row.kind} />}
              {rowContent(row)}
            </CommandItem>
          ))}
          {group.moreHint ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              Còn kết quả khác, hãy gõ cụ thể hơn để thu hẹp.
            </p>
          ) : null}
        </CommandGroup>
      ))}
    </CommandList>
  );
}

function rowContent(row: Row) {
  switch (row.kind) {
    case "booking":
      return <BookingRowContent hit={row.hit} />;
    case "customer":
    case "staff":
      return <PersonRowContent hit={row.hit} />;
    case "venue":
      return <VenueRowContent hit={row.hit} />;
    default:
      return <LabelRowContent label={row.label} />;
  }
}
