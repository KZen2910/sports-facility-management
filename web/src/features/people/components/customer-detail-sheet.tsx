"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIsMutating } from "@tanstack/react-query";
import { EmailContact, PhoneContact } from "@/components/contact/customer-contact";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { adminBookingsHref } from "@/features/admin-bookings/search-params";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { StatusBadge } from "@/features/venues/components/shared";
import { useMediaQuery } from "@/hooks/use-media-query";
import { EMPTY_VALUE, formatDate, formatInteger, formatVnd, formatWeekdayDate } from "@/lib/format";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { CUSTOMER_STATUS_MUTATION_KEY, useCustomer } from "../api";
import {
  CUSTOMER_LOAD_ERROR_TITLE,
  CUSTOMER_NOT_FOUND_MESSAGE,
  isCustomerNotFound,
  isForbidden,
  readErrorMessage,
} from "../errors";
import { customerIdOf } from "../search-params";
import type { CustomerDetail } from "../types";
import { CustomerStatusDialog } from "./customer-status-dialog";

// Bảng chi tiết khách (people design 4.2, US-06): mở theo `?customerId=` (trang tự đổi URL); id sai
// dạng → "Không tìm thấy khách hàng", không gọi API. Từ đáy trên điện thoại, từ phải từ 768px. Đóng
// → focus về phần tử đã mở (data-customer-id) nếu còn, không thì h1. Hộp "Ngừng hoạt động / Mở lại"
// mở TRONG bảng: Esc chỉ đóng hộp, không đóng bảng (cùng cách sửa admin-bookings BUG-01).

type Props = {
  /** Giá trị thô của `?customerId=`; null = đóng. */
  customerParam: string | null;
  onClose: () => void;
  headingRef: RefObject<HTMLElement | null>;
};

export const CUSTOMER_SHEET_ID = "admin-customer-sheet";

export function CustomerDetailSheet({ customerParam, onClose, headingRef }: Props) {
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 768px)");
  // Giữ id cuối để nội dung không biến mất trong lúc bảng trượt ra
  const [shown, setShown] = useState(customerParam);
  if (customerParam !== null && customerParam !== shown) setShown(customerParam);
  const id = customerIdOf(shown);

  const query = useCustomer(customerParam === null ? null : id);
  const authRedirect = useAuthRedirect(query.isError ? query.error : null);
  const forbidden = isForbidden(query.error);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const [statusOpen, setStatusOpen] = useState(false);
  const statusButtonRef = useRef<HTMLButtonElement>(null);
  const sending = useIsMutating({ mutationKey: CUSTOMER_STATUS_MUTATION_KEY }) > 0;
  const customer = query.data?.data ?? null;
  const statusShown = statusOpen && customer !== null;

  // BUG-01 admin-bookings: cờ bật ĐỒNG BỘ khi bấm mở hộp, đồng bộ lại theo state sau mỗi commit.
  const dialogOpenRef = useRef(false);
  useEffect(() => {
    dialogOpenRef.current = statusShown;
  });
  const openStatus = () => {
    dialogOpenRef.current = true;
    setStatusOpen(true);
  };

  /** Đóng bảng: focus về phần tử đã mở (data-customer-id) nếu còn, không thì h1 của trang. */
  const focusOpenerOrHeading = (event: Event) => {
    const opener =
      id === null ? null : document.querySelector<HTMLElement>(`[data-customer-id="${id}"]`);
    const target = opener ?? headingRef.current;
    if (target) {
      event.preventDefault();
      target.focus({ preventScroll: opener === null });
    }
  };
  /** Đóng hộp trạng thái: về nút "Ngừng hoạt động / Mở lại" nếu còn, không thì về bảng. */
  const focusStatusButtonOrSheet = (event: Event) => {
    const target = statusButtonRef.current?.isConnected
      ? statusButtonRef.current
      : document.getElementById(CUSTOMER_SHEET_ID);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  const body = (() => {
    if (id === null || (query.isError && isCustomerNotFound(query.error))) {
      return (
        <EmptyState
          title={CUSTOMER_NOT_FOUND_MESSAGE}
          description="Khách có thể không còn tồn tại hoặc đường dẫn không đúng."
        />
      );
    }
    if (query.isPending || authRedirect || forbidden) return <DetailSkeleton />;
    if (!customer) {
      return (
        <SectionError
          title={CUSTOMER_LOAD_ERROR_TITLE}
          message={readErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      );
    }
    return <DetailBody customer={customer} />;
  })();

  return (
    <>
      <Sheet
        open={customerParam !== null}
        onOpenChange={(next) => !next && !dialogOpenRef.current && onClose()}
      >
        <SheetContent
          id={CUSTOMER_SHEET_ID}
          tabIndex={-1}
          side={wide ? "right" : "bottom"}
          className="max-h-[85dvh] overflow-y-auto focus-visible:outline-none data-[side=right]:max-h-none data-[side=right]:sm:max-w-md"
          onEscapeKeyDown={(event) => {
            if (!dialogOpenRef.current) return;
            event.preventDefault();
            if (sending) return;
            setStatusOpen(false);
          }}
          onCloseAutoFocus={focusOpenerOrHeading}
        >
          <SheetHeader className="pr-14">
            <SheetTitle className="text-lg font-semibold break-words">
              {customer ? customer.name : "Chi tiết khách hàng"}
            </SheetTitle>
            <SheetDescription>
              {id !== null ? `Khách hàng #${id}` : "Thông tin khách hàng"}
            </SheetDescription>
          </SheetHeader>
          <div className="px-4">{body}</div>
          {customer && (
            <SheetFooter className="sm:flex-row sm:flex-wrap">
              <Button
                ref={statusButtonRef}
                type="button"
                variant={customer.isActive ? "outline" : "default"}
                className={
                  customer.isActive
                    ? `${TOUCH_TARGET} border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive`
                    : TOUCH_TARGET
                }
                onClick={openStatus}
              >
                {customer.isActive ? "Ngừng hoạt động" : "Mở lại"}
              </Button>
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
      <CustomerStatusDialog
        open={statusShown}
        onOpenChange={setStatusOpen}
        customer={customer}
        onCloseAutoFocus={focusStatusButtonOrSheet}
      />
    </>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3" data-testid="customer-detail-skeleton">
      <span className="sr-only">Đang tải thông tin khách hàng</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="grid grid-cols-[6rem_1fr] gap-4">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

const LINK_CLASS = `inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-4 ${TOUCH_MIN}`;

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col rounded-lg border px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{formatInteger(value)}</dd>
    </div>
  );
}

function DetailBody({ customer }: { customer: CustomerDetail }) {
  const { stats } = customer;
  return (
    <div className="flex flex-col gap-5 pb-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
        <Row label="Trạng thái">
          <StatusBadge active={customer.isActive} />
        </Row>
        <Row label="Email">
          <EmailContact
            value={customer.email}
            masked={customer.contactMasked}
            linkClassName={LINK_CLASS}
          />
        </Row>
        <Row label="Số điện thoại">
          {customer.phone ? (
            <PhoneContact
              value={customer.phone}
              masked={customer.contactMasked}
              linkClassName={LINK_CLASS}
            />
          ) : (
            <span className="text-muted-foreground">Chưa có số điện thoại</span>
          )}
        </Row>
        <Row label="Ngày đăng ký">{formatDate(customer.createdAt)}</Row>
        <Row label="Ngày chơi gần nhất">
          {stats.lastPlayedAt ? formatDate(stats.lastPlayedAt) : EMPTY_VALUE}
        </Row>
      </dl>
      <StatsSection stats={stats} />
      <RecentBookingsSection customerId={customer.id} bookings={customer.recentBookings} />
    </div>
  );
}

function StatsSection({ stats }: { stats: CustomerDetail["stats"] }) {
  return (
    <section aria-labelledby="customer-stats-title" className="flex flex-col gap-2">
      <h3 id="customer-stats-title" className="text-sm font-semibold">
        Số liệu đặt sân
      </h3>
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Sắp tới" value={stats.upcomingCount} />
        <Stat label="Đã qua" value={stats.pastCount} />
        <Stat label="Đã huỷ" value={stats.cancelledCount} />
        <Stat label="Chuỗi định kỳ đang hoạt động" value={stats.activeSeriesCount} />
      </dl>
    </section>
  );
}

function RecentBookingsSection({
  customerId,
  bookings,
}: {
  customerId: number;
  bookings: CustomerDetail["recentBookings"];
}) {
  return (
    <section aria-labelledby="customer-recent-title" className="flex flex-col gap-2">
      <h3 id="customer-recent-title" className="text-sm font-semibold">
        5 đơn gần nhất
      </h3>
      {bookings.length === 0 ? (
        <EmptyState
          illustration="calendar"
          title="Khách này chưa đặt sân"
          description="Lịch sử đặt sân của khách sẽ hiện ở đây."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border text-sm">
          {bookings.map((b) => (
            <li key={b.id} className="flex flex-col gap-1 px-3 py-2">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{formatWeekdayDate(b.date, ", ")}</span>
                <BookingStatusBadge status={b.status} />
              </span>
              <span className="tabular-nums">
                {b.startTime} – {b.endTime}
              </span>
              <span className="text-foreground/80">
                {b.venue.name} – {b.court.name}
              </span>
              <span className="font-medium">{formatVnd(b.totalPrice)}</span>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={adminBookingsHref({ customerId, sort: "start_desc", page: 1 })}
        className={`${LINK_CLASS} w-fit`}
      >
        Xem tất cả đơn
      </Link>
    </section>
  );
}
