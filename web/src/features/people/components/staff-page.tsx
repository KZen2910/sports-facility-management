"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { UserPlus, UsersRound } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/features/my-bookings/components/pagination";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatInteger } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useCreateStaff, useResetStaffPassword, useStaffList } from "../api";
import { STAFF_LOAD_ERROR_TITLE, isForbidden, readErrorMessage } from "../errors";
import {
  hasStaffFilters,
  parseStaffParams,
  staffHref,
  withStaffFilters,
  type StaffParams,
} from "../search-params";
import type { StaffItem, StaffListResponse } from "../types";
import { AssignVenuesDialog } from "./assign-venues-dialog";
import { CreateStaffDialog } from "./create-staff-dialog";
import { PeopleFilterForm } from "./people-filter-form";
import { ResetPasswordDialog, StaffStatusDialog } from "./staff-actions";
import {
  PeopleListSkeleton,
  StaffList,
  staffTriggerSelector,
  type StaffAction,
} from "./staff-list";
import { TempPasswordDialog } from "./temp-password-dialog";
import { useVenueOptions } from "./venue-checkbox-list";

// /admin/staff phía trình duyệt (people design 4.1, US-01..US-04, US-07). URL là nguồn trạng thái
// (đọc mềm); đổi bộ lọc / trang ghi URL bằng history.pushState như admin-bookings. Quyền thật kiểm ở
// API mỗi request: 401 → /login?next=<URL hiện tại>, 403 → refresh để AreaGate hiện "Không có quyền".
// Mật khẩu tạm (tạo / đặt lại) chỉ nằm trong state của 2 mutation do trang giữ; đóng hộp "Mật khẩu
// tạm" → reset() cả hai (BR-15).

export const PAGE_TITLE = "Nhân viên";

const pushUrl = (href: string) => window.history.pushState(null, "", href);

type OpenAction = { kind: StaffAction; staff: StaffItem };

/** Trả focus về nút "Thao tác" của dòng đã mở hộp (nếu còn), không thì để Radix tự xử lý. */
const focusTrigger = (staffId: number | null) => (event: Event) => {
  if (staffId === null) return;
  const trigger = document.querySelector<HTMLElement>(staffTriggerSelector(staffId));
  if (trigger) {
    event.preventDefault();
    trigger.focus();
  }
};

export function StaffPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = parseStaffParams(searchParams);
  const wide = useMediaQuery("(min-width: 768px)");

  const query = useStaffList(params);
  const { data, error, isError, isPending, isPlaceholderData, refetch } = query;
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isForbidden(isError ? error : null);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const venues = useVenueOptions();
  const create = useCreateStaff();
  const reset = useResetStaffPassword();
  const [createOpen, setCreateOpen] = useState(false);
  const [action, setAction] = useState<OpenAction | null>(null);
  // Nhân viên của lần đặt lại gần nhất (tiêu đề hộp mật khẩu) và dòng cần trả focus
  const [resetFor, setResetFor] = useState<StaffItem | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);

  const tempPassword = create.data?.temporaryPassword ?? reset.data?.temporaryPassword ?? null;
  const tempName = create.data?.staff.name ?? resetFor?.name ?? null;
  const closeTempPassword = () => {
    create.reset();
    reset.reset();
    setResetFor(null);
  };

  const openAction = (kind: StaffAction, staff: StaffItem) => {
    setFocusId(staff.id);
    if (kind === "reset") setResetFor(staff);
    setAction({ kind, staff });
  };
  const closeAction = () => setAction(null);
  const openCreate = () => {
    setFocusId(null);
    setCreateOpen(true);
  };
  const staffFor = (kind: StaffAction) => (action?.kind === kind ? action.staff : null);

  const filterKey = staffHref({ ...params, page: 1 });
  const venueOptions = venues.data?.data ?? [];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{PAGE_TITLE}</h1>
          <p className="min-h-5 text-sm text-foreground/75" aria-live="polite">
            {data && !isPlaceholderData && `${formatInteger(data.meta.total)} nhân viên`}
          </p>
        </div>
        <Button type="button" className={TOUCH_TARGET} id="add-staff" onClick={openCreate}>
          <UserPlus aria-hidden="true" />
          Thêm nhân viên
        </Button>
      </div>

      <PeopleFilterForm
        key={filterKey}
        value={params}
        label="Họ tên, email hoặc số điện thoại"
        venues={venueOptions}
        onApply={(filters) => pushUrl(staffHref(withStaffFilters(filters)))}
        onClear={() => pushUrl(staffHref({ page: 1 }))}
      />

      <ListBody
        params={params}
        wide={wide}
        loading={isPending || authRedirect || forbidden}
        data={data}
        error={error}
        isPlaceholderData={isPlaceholderData}
        onRetry={() => void refetch()}
        onCreate={openCreate}
        onAction={openAction}
      />

      <CreateStaffDialog open={createOpen} onOpenChange={setCreateOpen} create={create} />
      <AssignVenuesDialog
        staff={staffFor("assign")}
        onClose={closeAction}
        onCloseAutoFocus={focusTrigger(focusId)}
      />
      <ResetPasswordDialog
        staff={staffFor("reset")}
        reset={reset}
        onClose={closeAction}
        onCloseAutoFocus={(event) => {
          // Có mật khẩu tạm: hộp mật khẩu sẽ mở ngay, focus do hộp đó giữ
          if (reset.data) event.preventDefault();
          else focusTrigger(focusId)(event);
        }}
      />
      <StaffStatusDialog
        staff={staffFor("status")}
        onClose={closeAction}
        onCloseAutoFocus={focusTrigger(focusId)}
      />
      <TempPasswordDialog
        password={tempPassword}
        staffName={tempName}
        onClose={closeTempPassword}
        onCloseAutoFocus={(event) => {
          // Sau khi tạo: về nút "Thêm nhân viên"; sau khi đặt lại: về nút thao tác của dòng
          const target =
            (focusId !== null &&
              document.querySelector<HTMLElement>(staffTriggerSelector(focusId))) ||
            document.getElementById("add-staff");
          if (target) {
            event.preventDefault();
            target.focus();
          }
        }}
      />
    </div>
  );
}

type BodyProps = {
  params: StaffParams;
  wide: boolean;
  loading: boolean;
  data: StaffListResponse | undefined;
  error: unknown;
  isPlaceholderData: boolean;
  onRetry: () => void;
  onCreate: () => void;
  onAction: (kind: StaffAction, staff: StaffItem) => void;
};

/** 4 trạng thái: skeleton / lỗi + Thử lại / rỗng (chưa có, không khớp, trang vượt) / danh sách. */
function ListBody({
  params,
  wide,
  loading,
  data,
  error,
  isPlaceholderData,
  onRetry,
  onCreate,
  onAction,
}: BodyProps) {
  if (loading) return <PeopleListSkeleton wide={wide} label="Đang tải danh sách nhân viên" />;
  if (!data) {
    return (
      <SectionError
        title={STAFF_LOAD_ERROR_TITLE}
        message={readErrorMessage(error)}
        onRetry={onRetry}
      />
    );
  }
  if (data.data.length === 0) {
    const icon = <UsersRound aria-hidden="true" />;
    if (data.meta.total > 0 && params.page > 1) {
      return (
        <EmptyState
          icon={icon}
          title="Trang này không có nhân viên"
          action={
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pushUrl(staffHref({ ...params, page: 1 }))}
            >
              Về trang 1
            </Button>
          }
        />
      );
    }
    if (hasStaffFilters(params)) {
      return (
        <EmptyState
          icon={icon}
          title="Không có nhân viên nào phù hợp"
          description="Thử bỏ bớt điều kiện lọc."
          action={
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pushUrl(staffHref({ page: 1 }))}
            >
              Xoá bộ lọc
            </Button>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={icon}
        title="Chưa có nhân viên nào"
        description="Thêm tài khoản nhân viên rồi gán cụm sân họ làm việc."
        action={
          <Button type="button" className={TOUCH_TARGET} onClick={onCreate}>
            <UserPlus aria-hidden="true" />
            Thêm nhân viên
          </Button>
        }
      />
    );
  }
  return (
    <div
      aria-busy={isPlaceholderData}
      className={cn("flex flex-col gap-6 transition-opacity", isPlaceholderData && "opacity-60")}
    >
      <StaffList staff={data.data} wide={wide} onAction={onAction} />
      <Pagination
        page={params.page}
        totalPages={data.meta.totalPages}
        hrefFor={(page) => staffHref({ ...params, page })}
      />
    </div>
  );
}
