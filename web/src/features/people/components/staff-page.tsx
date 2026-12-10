"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DensityToggle } from "@/components/data-table/density-toggle";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatInteger } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { useOpenFromParam } from "@/lib/use-open-from-param";
import { pushUrl } from "@/lib/url-history";
import { useCreateStaff, useResetStaffPassword, useStaffList } from "../api";
import { STAFF_LOAD_ERROR_TITLE, isForbidden } from "../errors";
import { hasStaffFilters, parseStaffParams, staffHref, withStaffFilters } from "../search-params";
import type { StaffItem } from "../types";
import { AssignVenuesDialog } from "./assign-venues-dialog";
import { CreateStaffDialog } from "./create-staff-dialog";
import { PeopleFilterForm } from "./people-filter-form";
import { PeopleListBody } from "./people-list-body";
import { ResetPasswordDialog, StaffStatusDialog } from "./staff-actions";
import { StaffList, staffTriggerSelector, type StaffAction } from "./staff-list";
import { TempPasswordDialog } from "./temp-password-dialog";
import { useVenueOptions } from "./venue-checkbox-list";

// /admin/staff phía trình duyệt (people design 4.1, US-01..US-04, US-07). URL là nguồn trạng thái
// (đọc mềm); đổi bộ lọc / trang ghi URL bằng history.pushState như admin-bookings. Quyền thật kiểm ở
// API mỗi request: 401 → /login?next=<URL hiện tại>, 403 → refresh để AreaGate hiện "Không có quyền".
// Mật khẩu tạm (tạo / đặt lại) chỉ nằm trong state của 2 mutation do trang giữ; đóng hộp "Mật khẩu
// tạm" → reset() cả hai (BR-15).

export const PAGE_TITLE = "Nhân viên";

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
  // "?create=1" (lối tắt "Thêm nhân viên" của khung Tìm nhanh) mở sẵn hộp tạo nhân viên
  const [createOpen, setCreateOpen] = useState(useOpenFromParam("create"));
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

  // Trả focus khi hộp đóng (Radix gọi onCloseAutoFocus)
  const focusRow = focusTrigger(focusId);
  /** Đóng hộp đặt lại: có mật khẩu tạm thì hộp mật khẩu mở ngay và giữ focus; không thì về dòng. */
  const focusAfterReset = (event: Event) => {
    if (reset.data) event.preventDefault();
    else focusRow(event);
  };
  /** Đóng hộp mật khẩu tạm: sau khi đặt lại → nút thao tác của dòng; sau khi tạo → "Thêm nhân viên". */
  const focusAfterTempPassword = (event: Event) => {
    const target =
      (focusId !== null && document.querySelector<HTMLElement>(staffTriggerSelector(focusId))) ||
      document.getElementById("add-staff");
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  const filterKey = staffHref({ ...params, page: 1 });
  const venueOptions = venues.data?.data ?? [];

  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader
        title={PAGE_TITLE}
        description={
          <span className="block min-h-5 text-foreground/75" aria-live="polite">
            {data && !isPlaceholderData && `${formatInteger(data.meta.total)} nhân viên`}
          </span>
        }
        actions={
          <Button type="button" className={TOUCH_TARGET} id="add-staff" onClick={openCreate}>
            <UserPlus aria-hidden="true" />
            Thêm nhân viên
          </Button>
        }
      />

      <PeopleFilterForm
        key={filterKey}
        value={params}
        label="Họ tên, email hoặc số điện thoại"
        venues={venueOptions}
        onApply={(filters) => pushUrl(staffHref(withStaffFilters(filters)))}
        onClear={() => pushUrl(staffHref({ page: 1 }))}
      />

      {wide && (
        <div className="flex items-center justify-end">
          <DensityToggle />
        </div>
      )}

      <PeopleListBody
        noun="nhân viên"
        errorTitle={STAFF_LOAD_ERROR_TITLE}
        emptyDescription="Thêm tài khoản nhân viên rồi gán cụm sân họ làm việc."
        emptyAction={
          <Button type="button" className={TOUCH_TARGET} onClick={openCreate}>
            <UserPlus aria-hidden="true" />
            Thêm nhân viên
          </Button>
        }
        wide={wide}
        loading={isPending || authRedirect || forbidden}
        data={data}
        error={error}
        isPlaceholderData={isPlaceholderData}
        onRetry={() => void refetch()}
        page={params.page}
        filtered={hasStaffFilters(params)}
        hrefFor={(page) => staffHref({ ...params, page })}
        clearHref={staffHref({ page: 1 })}
        renderList={(staff) => <StaffList staff={staff} wide={wide} onAction={openAction} />}
      />

      <CreateStaffDialog open={createOpen} onOpenChange={setCreateOpen} create={create} />
      <AssignVenuesDialog
        staff={staffFor("assign")}
        onClose={closeAction}
        onCloseAutoFocus={focusRow}
      />
      <ResetPasswordDialog
        staff={staffFor("reset")}
        reset={reset}
        onClose={closeAction}
        onCloseAutoFocus={focusAfterReset}
      />
      <StaffStatusDialog
        staff={staffFor("status")}
        onClose={closeAction}
        onCloseAutoFocus={focusRow}
      />
      <TempPasswordDialog
        password={tempPassword}
        staffName={tempName}
        onClose={closeTempPassword}
        onCloseAutoFocus={focusAfterTempPassword}
      />
    </div>
  );
}
