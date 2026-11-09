"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, Plus, Search, SearchX } from "lucide-react";
import { ErrorState } from "@/components/layout/error-state";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getErrorMessage } from "@/lib/error-messages";
import { formatOpeningHours } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import type { VenueStatusFilter } from "@/lib/validation/venues";
import { useVenueList } from "../api";
import { LOAD_ERROR, VENUE_ERROR_MESSAGES } from "../errors";
import { readVenueListState, venueListSearch, type VenueListState } from "../nav";
import { initialSearchText, requestSearch, syncSearchWithUrl, toSearchQ } from "../search-text";
import type { VenueListItem } from "../types";
import { EmptyState } from "@/components/feedback/empty-state";
import { StatusBadge, TOUCH_BUTTON } from "./shared";

const SEARCH_DEBOUNCE_MS = 300;

const STATUS_OPTIONS: SelectOption<VenueStatusFilter>[] = [
  { value: "all", label: "Tất cả" },
  { value: "active", label: "Đang hoạt động" },
  { value: "inactive", label: "Ngừng hoạt động" },
];

const courtSummary = (venue: VenueListItem) =>
  `${venue.activeCourtCount}/${venue.courtCount} sân đang hoạt động`;

/**
 * Tab "Cụm sân" của /admin/venues (US-02): tìm, lọc trạng thái, phân trang; bộ lọc nằm trên URL để
 * F5 / chia sẻ giữ nguyên (TC-208). Điện thoại hiện dạng thẻ, máy tính dạng bảng.
 */
export function VenueList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = readVenueListState(searchParams);
  const [search, setSearch] = useState(() => initialSearchText(state.q));
  // q trên URL đổi từ bên ngoài (menu "Cụm sân", nút Back) → ô tìm theo URL, không ghi lại q cũ.
  // Cập nhật ngay trong lúc render (không dùng effect) để không có lượt render nào lệch.
  if (search.seenQ !== state.q) setSearch(syncSearchWithUrl(search, state.q));
  const text = search.text;
  const setText = (value: string) => setSearch((current) => ({ ...current, text: value }));

  const replaceUrl = (next: VenueListState) =>
    router.replace(`${pathname}${venueListSearch(next)}`, { scroll: false });
  const navigate = (next: VenueListState) => {
    setSearch((current) => requestSearch(current, next.q));
    replaceUrl(next);
  };

  // Tìm có debounce: chỉ ghi URL (và gọi API) khi ngừng gõ 300ms
  useEffect(() => {
    const q = toSearchQ(text);
    if (q === state.q) return;
    const timer = setTimeout(() => navigate({ ...state, q, page: 1 }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy lại khi chữ gõ hoặc URL đổi
  }, [text, state.q, state.status, state.page]);

  const query = useVenueList(state);
  const meta = query.data?.meta;

  // Trang vượt quá số trang (vừa lọc, hoặc sửa tay URL) → về trang cuối (design 2.2)
  const outOfRange = !!meta && meta.totalPages > 0 && state.page > meta.totalPages;
  useEffect(() => {
    // Chỉ đổi trang, giữ nguyên q nên không cần báo ô tìm
    if (outOfRange && meta) replaceUrl({ ...state, page: meta.totalPages });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ phản ứng khi trang vượt quá
  }, [outOfRange, meta?.totalPages]);

  const filtered = state.q !== "" || state.status !== "all";
  const clearFilters = () => {
    setText("");
    navigate({ q: "", status: "all", page: 1 });
  };

  let content;
  if (query.isPending || outOfRange) {
    content = <VenueListSkeleton />;
  } else if (query.isError) {
    content = (
      <ErrorState
        headingLevel="h2"
        title={LOAD_ERROR.venues}
        message={getErrorMessage(query.error, VENUE_ERROR_MESSAGES)}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.data.data.length === 0) {
    content = filtered ? (
      <EmptyState
        icon={<SearchX aria-hidden="true" />}
        title="Không có cụm sân phù hợp"
        description="Thử từ khoá khác hoặc bỏ bộ lọc trạng thái."
        action={
          <Button variant="outline" className={TOUCH_BUTTON} onClick={clearFilters}>
            Xoá bộ lọc
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={<MapPin aria-hidden="true" />}
        title="Chưa có cụm sân nào"
        description="Thêm cụm sân đầu tiên để khách có thể tìm và đặt sân."
        action={
          <Button asChild className={TOUCH_BUTTON}>
            <Link href="/admin/venues/new">
              <Plus aria-hidden="true" />
              Thêm cụm sân
            </Link>
          </Button>
        }
      />
    );
  } else {
    content = (
      <>
        <VenueCards venues={query.data.data} />
        <VenueTable venues={query.data.data} />
        {query.data.meta.totalPages > 1 && (
          <Pagination
            page={query.data.meta.page}
            totalPages={query.data.meta.totalPages}
            total={query.data.meta.total}
            hrefFor={(page) => `${pathname}${venueListSearch({ ...state, page })}`}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <Field>
          <FieldLabel htmlFor="venue-search">Tìm cụm sân</FieldLabel>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="venue-search"
              type="search"
              value={text}
              maxLength={100}
              placeholder="Tên hoặc đường dẫn"
              className={`${TOUCH_TARGET} pl-8`}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
        </Field>
        <SelectField
          id="venue-status"
          label="Trạng thái"
          value={state.status}
          options={STATUS_OPTIONS}
          onChange={(status) => navigate({ ...state, status, q: toSearchQ(text), page: 1 })}
        />
      </div>
      <div aria-busy={query.isFetching}>{content}</div>
    </div>
  );
}

function VenueCards({ venues }: { venues: VenueListItem[] }) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {venues.map((venue) => (
        <li key={venue.id}>
          <Link
            href={`/admin/venues/${venue.id}`}
            className="flex flex-col gap-2 rounded-lg border p-4 transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="font-medium break-words">{venue.name}</span>
              <StatusBadge active={venue.isActive} className="mt-0.5" />
            </span>
            <span className="text-sm break-words text-muted-foreground">{venue.address}</span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span>Giờ mở cửa: {formatOpeningHours(venue.openTime, venue.closeTime)}</span>
              <span>{courtSummary(venue)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function VenueTable({ venues }: { venues: VenueListItem[] }) {
  return (
    <div className="hidden rounded-lg border md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tên cụm sân</TableHead>
            <TableHead>Địa chỉ</TableHead>
            <TableHead>Giờ mở cửa</TableHead>
            <TableHead>Sân con</TableHead>
            <TableHead>Trạng thái</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {venues.map((venue) => (
            <TableRow key={venue.id}>
              <TableCell className="max-w-56 font-medium whitespace-normal">
                <Link
                  href={`/admin/venues/${venue.id}`}
                  className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {venue.name}
                </Link>
                <span className="block text-xs font-normal text-muted-foreground">
                  /{venue.slug}
                </span>
              </TableCell>
              <TableCell className="max-w-64 whitespace-normal text-muted-foreground">
                {venue.address}
              </TableCell>
              <TableCell>{formatOpeningHours(venue.openTime, venue.closeTime)}</TableCell>
              <TableCell>{courtSummary(venue)}</TableCell>
              <TableCell>
                <StatusBadge active={venue.isActive} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  total,
  hrefFor,
}: {
  page: number;
  totalPages: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  const linkClass = `${TOUCH_BUTTON} min-w-11`;
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between gap-2 pt-2">
      <p className="text-sm text-muted-foreground">
        Trang {page}/{totalPages} · {total} cụm sân
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Button asChild variant="outline" className={linkClass}>
            <Link href={hrefFor(page - 1)} scroll={false}>
              <ChevronLeft aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Trang trước</span>
            </Link>
          </Button>
        ) : (
          <Button variant="outline" className={linkClass} disabled aria-label="Trang trước">
            <ChevronLeft aria-hidden="true" />
          </Button>
        )}
        {page < totalPages ? (
          <Button asChild variant="outline" className={linkClass}>
            <Link href={hrefFor(page + 1)} scroll={false}>
              <span className="sr-only sm:not-sr-only">Trang sau</span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" className={linkClass} disabled aria-label="Trang sau">
            <ChevronRight aria-hidden="true" />
          </Button>
        )}
      </div>
    </nav>
  );
}

function VenueListSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Đang tải danh sách cụm sân</span>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-lg border p-4">
          <div className="flex justify-between gap-2">
            <Skeleton className="h-5 w-48 max-w-[60%]" />
            <Skeleton className="h-5 w-24" />
          </div>
          <Skeleton className="h-4 w-72 max-w-full" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      ))}
    </div>
  );
}
