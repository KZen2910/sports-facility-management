"use client";

import { useId } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  isAccountStatus,
  normalizeSearch,
  peopleSearchFormSchema,
  type AccountStatusFilter,
} from "@/lib/validation/people";

// Bộ lọc chung của /admin/staff và /admin/customers (people design 4.1, AC-01.2, AC-01.3): ô tìm
// (≥ 2 ký tự mới gửi – lỗi dưới ô, URL không đổi), trạng thái, và cụm sân (chỉ trang nhân viên).
// Một cột trên điện thoại, một hàng từ md. Mọi ô có label, cao 44px trên điện thoại.

export type PeopleFilterValues = { q?: string; status?: AccountStatusFilter; venueId?: number };

export type VenueOption = { id: number; name: string; isActive: boolean };

type Props = {
  value: PeopleFilterValues;
  onApply: (filters: PeopleFilterValues) => void;
  onClear: () => void;
  /** Mô tả ô tìm, ví dụ "Họ tên, email hoặc số điện thoại". */
  label: string;
  /** Có → hiện ô chọn cụm sân (trang nhân viên). */
  venues?: readonly VenueOption[];
};

const filterFormSchema = z.object({
  q: peopleSearchFormSchema.shape.q,
  status: z.string(),
  venueId: z.string(),
});
type FormValues = z.infer<typeof filterFormSchema>;

export const SELECT_CLASS = cn(
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm lg:h-9",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
);

export function PeopleFilterForm({ value, onApply, onClear, label, venues }: Props) {
  const uid = useId();
  const form = useForm<FormValues>({
    resolver: zodResolver(filterFormSchema),
    defaultValues: {
      q: value.q ?? "",
      status: value.status ?? "",
      venueId: value.venueId !== undefined ? String(value.venueId) : "",
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { register, handleSubmit, formState } = form;
  const qError = formState.errors.q?.message;

  const submit = (values: FormValues) => {
    const filters: PeopleFilterValues = {};
    if (values.q.trim()) filters.q = normalizeSearch(values.q);
    if (isAccountStatus(values.status)) filters.status = values.status;
    if (venues && /^\d+$/.test(values.venueId)) filters.venueId = Number(values.venueId);
    onApply(filters);
  };

  const qId = `${uid}-q`;
  const describedBy = [`${qId}-desc`, qError && `${qId}-error`].filter(Boolean).join(" ");
  const selectedVenue = value.venueId;

  return (
    <form
      noValidate
      role="search"
      aria-label="Bộ lọc"
      onSubmit={handleSubmit(submit)}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 lg:p-6"
    >
      <div
        className={cn(
          "grid grid-cols-1 gap-4",
          venues ? "md:grid-cols-[2fr_1fr_1fr]" : "md:grid-cols-[2fr_1fr]",
        )}
      >
        <Field data-invalid={!!qError}>
          <FieldLabel htmlFor={qId}>Tìm kiếm</FieldLabel>
          <Input
            id={qId}
            type="search"
            autoComplete="off"
            className={TOUCH_TARGET}
            aria-invalid={!!qError}
            aria-describedby={describedBy}
            {...register("q")}
          />
          <FieldDescription id={`${qId}-desc`}>{label}</FieldDescription>
          {qError && <FieldError id={`${qId}-error`}>{qError}</FieldError>}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-status`}>Trạng thái</FieldLabel>
          <select id={`${uid}-status`} className={SELECT_CLASS} {...register("status")}>
            <option value="">Tất cả</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="INACTIVE">Ngừng hoạt động</option>
          </select>
        </Field>
        {venues && (
          <Field>
            <FieldLabel htmlFor={`${uid}-venue`}>Cụm sân</FieldLabel>
            <select id={`${uid}-venue`} className={SELECT_CLASS} {...register("venueId")}>
              <option value="">Tất cả cụm</option>
              {venues.map((v) => (
                <option key={v.id} value={String(v.id)}>
                  {v.isActive ? v.name : `${v.name} (Ngừng hoạt động)`}
                </option>
              ))}
              {/* Cụm trên URL chưa có trong danh sách (đang tải) vẫn giữ giá trị */}
              {selectedVenue !== undefined && !venues.some((v) => v.id === selectedVenue) && (
                <option value={String(selectedVenue)}>Cụm #{selectedVenue}</option>
              )}
            </select>
          </Field>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={cn(TOUCH_TARGET, "flex-1 md:flex-none")}>
          <Search aria-hidden="true" />
          Áp dụng
        </Button>
        <Button
          type="button"
          variant="outline"
          className={cn(TOUCH_TARGET, "flex-1 md:flex-none")}
          onClick={onClear}
        >
          <RotateCcw aria-hidden="true" />
          Xoá bộ lọc
        </Button>
      </div>
    </form>
  );
}
