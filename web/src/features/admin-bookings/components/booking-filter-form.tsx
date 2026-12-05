"use client";

import { useId, type ComponentProps } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tourAttr } from "@/features/guided-tours/tour-attr";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { BOOKING_STATUS } from "@/features/my-bookings/status";
import { useVenue, useVenueList } from "@/features/venues/api";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  bookingFilterFormSchema,
  normalizeSearch,
  type BookingFilterFormValues,
} from "@/lib/validation/admin-bookings";
import type { AdminBookingsParams } from "../search-params";
import { BOOKING_STATUSES } from "../types";

// Form bộ lọc của /admin/bookings (design 4.1, AC-01.2, AC-01.4): React Hook Form + Zod (cùng câu
// lỗi với API, test parity TC-106). Lỗi dưới từng ô, không gửi. Ô "Sân" khoá khi chưa chọn cụm, đổi
// cụm xoá sân. "Mã đơn" có giá trị → các ô khác mờ + chú thích (API bỏ qua bộ lọc khác, Q8).
// Mọi input có label, cao 44px trên điện thoại.

export type BookingFilters = Omit<AdminBookingsParams, "sort" | "page">;

type Props = {
  params: AdminBookingsParams;
  onApply: (filters: BookingFilters) => void;
  onClear: () => void;
  /** Bố cục: "sheet" (điện thoại, một cột) / "inline" (máy tính, nhiều cột). */
  layout: "sheet" | "inline";
};

const toFormValues = (p: AdminBookingsParams): BookingFilterFormValues => ({
  from: p.from ?? "",
  to: p.to ?? "",
  venueId: p.venueId !== undefined ? String(p.venueId) : "",
  courtId: p.courtId !== undefined ? String(p.courtId) : "",
  status: p.status ?? "",
  q: p.q ?? "",
  id: p.id !== undefined ? String(p.id) : "",
});

/** Giá trị form đã kiểm → bộ lọc trên URL (giữ lọc chuỗi / khách đang xem – không có ô trên form). */
export function toFilters(
  values: BookingFilterFormValues,
  keep: Pick<AdminBookingsParams, "recurringId" | "customerId"> = {},
): BookingFilters {
  const { recurringId, customerId } = keep;
  const filters: BookingFilters = {};
  if (values.from) filters.from = values.from;
  if (values.to) filters.to = values.to;
  if (values.venueId) {
    filters.venueId = Number(values.venueId);
    if (values.courtId) filters.courtId = Number(values.courtId);
  }
  if (values.status) filters.status = values.status;
  if (values.q) filters.q = normalizeSearch(values.q);
  if (values.id.trim()) filters.id = Number(values.id.trim());
  if (recurringId !== undefined) filters.recurringId = recurringId;
  if (customerId !== undefined) {
    // Lọc theo khách bỏ khoảng ngày (ô ngày đang ẩn)
    filters.customerId = customerId;
    delete filters.from;
    delete filters.to;
  }
  return filters;
}

const SELECT_CLASS = cn(
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm lg:h-9",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
  "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
);

export function BookingFilterForm({ params, onApply, onClear, layout }: Props) {
  const uid = useId();
  const fid = (name: string) => `${uid}-${name}`;
  const form = useForm<BookingFilterFormValues>({
    resolver: zodResolver(bookingFilterFormSchema),
    defaultValues: toFormValues(params),
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { register, handleSubmit, control, setValue, formState } = form;
  const errors = formState.errors;
  const venueId = useWatch({ control, name: "venueId" });
  const courtId = useWatch({ control, name: "courtId" });
  const byId = useWatch({ control, name: "id" }).trim() !== "";
  // Lọc theo khách (people Q8): API bỏ khoảng ngày → ẩn hai ô ngày
  const byCustomer = params.customerId !== undefined;

  const venues = useVenueList({ q: "", status: "all", page: 1, pageSize: 50 });
  const venueNumber = venueId ? Number(venueId) : 0;
  const venue = useVenue(venueNumber, venueNumber > 0);
  const courts = venueNumber > 0 ? (venue.data?.courts ?? []) : [];

  // "Mờ" mà vẫn đạt tương phản AA (không dùng opacity: chữ nhạt dưới 4.5:1): nền ô xám, chữ nhãn
  // màu phụ. Ô vẫn sửa được; API bỏ qua khi có mã đơn.
  const dimmed = byId
    ? "[&_input]:bg-muted [&_select]:bg-muted [&_[data-slot=field-label]]:text-muted-foreground"
    : undefined;

  return (
    <form
      noValidate
      aria-label="Bộ lọc đơn"
      onSubmit={handleSubmit((values) => onApply(toFilters(values, params)))}
      className={cn(
        "flex flex-col gap-4",
        layout === "inline" && "rounded-xl border bg-card p-4 lg:p-6",
      )}
    >
      <div
        className={cn(
          "grid gap-4",
          layout === "inline" ? "grid-cols-4 xl:grid-cols-7" : "grid-cols-2",
        )}
      >
        {!byCustomer && (
          <div className="col-span-2 grid grid-cols-2 gap-4" {...tourAttr("bookings-date-range")}>
            <DateField
              id={fid("from")}
              label="Từ ngày"
              error={errors.from?.message}
              className={dimmed}
              {...register("from")}
            />
            <DateField
              id={fid("to")}
              label="Đến ngày"
              error={errors.to?.message}
              className={dimmed}
              {...register("to")}
            />
          </div>
        )}
        {/* Khối cụm / trạng thái / khách: đích của bước "Lọc thêm" trong bài hướng dẫn xuất Excel */}
        <div
          className={cn(
            "grid gap-4",
            layout === "inline" ? "col-span-4 grid-cols-4" : "col-span-2 grid-cols-2",
          )}
          {...tourAttr("bookings-filters")}
        >
          <Field className={cn(layout === "sheet" && "col-span-2", dimmed)}>
            <FieldLabel htmlFor={fid("venue")}>Cụm sân</FieldLabel>
            <Controller
              control={control}
              name="venueId"
              render={({ field }) => (
                <select
                  id={fid("venue")}
                  className={SELECT_CLASS}
                  value={field.value}
                  onBlur={field.onBlur}
                  onChange={(event) => {
                    field.onChange(event.target.value);
                    // Đổi cụm → xoá sân (sân con thuộc cụm cũ)
                    setValue("courtId", "");
                  }}
                >
                  <option value="">Tất cả cụm</option>
                  {venues.data?.data.map((v) => (
                    <option key={v.id} value={String(v.id)}>
                      {v.isActive ? v.name : `${v.name} (Ngừng hoạt động)`}
                    </option>
                  ))}
                  {/* Cụm trên URL chưa có trong danh sách (đang tải) vẫn giữ giá trị */}
                  {field.value && !venues.data?.data.some((v) => String(v.id) === field.value) && (
                    <option value={field.value}>Cụm #{field.value}</option>
                  )}
                </select>
              )}
            />
          </Field>
          <Field
            data-invalid={!!errors.courtId}
            className={cn(layout === "sheet" && "col-span-2", dimmed)}
          >
            <FieldLabel htmlFor={fid("court")}>Sân</FieldLabel>
            <select
              id={fid("court")}
              className={SELECT_CLASS}
              disabled={!venueId}
              aria-describedby={!venueId ? `${fid("court")}-desc` : undefined}
              {...register("courtId")}
            >
              <option value="">Tất cả sân</option>
              {courts.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.isActive ? `${c.name} – ${c.sport.name}` : `${c.name} (Ngừng hoạt động)`}
                </option>
              ))}
              {courtId && !courts.some((c) => String(c.id) === courtId) && (
                <option value={courtId}>Sân #{courtId}</option>
              )}
            </select>
            {!venueId && (
              <FieldDescription id={`${fid("court")}-desc`}>Chọn cụm sân trước</FieldDescription>
            )}
            <FieldError errors={[errors.courtId]} />
          </Field>
          <Field className={cn(layout === "sheet" && "col-span-2", dimmed)}>
            <FieldLabel htmlFor={fid("status")}>Trạng thái</FieldLabel>
            <select id={fid("status")} className={SELECT_CLASS} {...register("status")}>
              <option value="">Tất cả trạng thái</option>
              {BOOKING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BOOKING_STATUS[s].label}
                </option>
              ))}
            </select>
          </Field>
          <TextInput
            id={fid("q")}
            label="Khách"
            description="Họ tên, email hoặc số điện thoại"
            error={errors.q?.message}
            className={cn(layout === "sheet" && "col-span-2", dimmed)}
            type="search"
            autoComplete="off"
            {...register("q")}
          />
        </div>
        <TextInput
          id={fid("id")}
          label="Mã đơn"
          description={byId ? "Tìm theo mã đơn bỏ qua các bộ lọc khác" : undefined}
          error={errors.id?.message}
          className={cn(layout === "sheet" && "col-span-2")}
          inputMode="numeric"
          autoComplete="off"
          {...register("id")}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={cn(TOUCH_TARGET, layout === "sheet" && "flex-1")}>
          <Search aria-hidden="true" />
          Áp dụng
        </Button>
        {/* Khung lọc trên trang: bỏ nút xoá vì hàng chip có "Xoá tất cả bộ lọc"; ngăn kéo lọc
            trên điện thoại vẫn giữ nút */}
        {layout === "sheet" && (
          <Button
            type="button"
            variant="outline"
            className={cn(TOUCH_TARGET, "flex-1")}
            onClick={onClear}
          >
            <RotateCcw aria-hidden="true" />
            Xoá bộ lọc
          </Button>
        )}
      </div>
    </form>
  );
}

type InputProps = ComponentProps<"input"> & {
  id: string;
  label: string;
  description?: string;
  error?: string;
};

function TextInput({ id, label, description, error, className, ...input }: InputProps) {
  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <Field data-invalid={!!error} className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        className={TOUCH_TARGET}
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
        {...input}
      />
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}

function DateField(props: Omit<InputProps, "type">) {
  return <TextInput type="date" min="2000-01-01" max="2099-12-31" {...props} />;
}
