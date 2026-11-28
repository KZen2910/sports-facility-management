"use client";

import { useState } from "react";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import { TextField } from "@/components/form/text-field";
import { FieldError } from "@/components/ui/field";
import { useAdminBooking } from "@/features/admin-bookings/api";
import { useVenue } from "@/features/venues/api";
import { isApiError } from "@/lib/api";
import type { AttachKind, TaskContent, TaskFormValues } from "@/lib/validation/tasks";
import { readErrorMessage } from "../errors";
import type { TaskView } from "../types";
import type { VenueOption } from "./board-toolbar";
import { bookingSlotText } from "./task-bits";
import { formatBookingCode } from "@/lib/format";

// Ô "Gắn kèm" của sheet (design 4.1): Không / Sân (Cụm → Sân, chỉ cụm / sân đang hoạt động) / Đơn (mã
// đơn, rời ô → xem trước). `useAttachmentState` cũng cho biết cụm của gắn kèm để lọc người làm
// (AC-03.1).

type Form = UseFormReturn<TaskFormValues, unknown, TaskContent>;

const ATTACH_CHOICES: ReadonlyArray<[AttachKind, string]> = [
  ["none", "Không"],
  ["court", "Sân"],
  ["booking", "Đơn"],
];

export function useAttachmentState(form: Form, task: TaskView | null) {
  const [attach, venueId, bookingId] = useWatch({
    control: form.control,
    name: ["attach", "venueId", "bookingId"],
  });

  // Gắn đơn: xem trước khi rời ô mã đơn
  const [previewId, setPreviewId] = useState<number | null>(
    task?.attachment?.type === "BOOKING" ? task.attachment.booking.id : null,
  );
  const preview = useAdminBooking(attach === "booking" ? previewId : null);
  const previewBooking = preview.data?.data ?? null;

  // Gắn sân: cụm → sân
  const venueNum = /^\d+$/.test(venueId) ? Number(venueId) : null;
  const venueDetail = useVenue(venueNum ?? 0, attach === "court" && venueNum !== null);

  /** Cụm của gắn kèm đang chọn (null = không gắn / chưa biết → mọi nhân viên). */
  const assigneeVenue =
    attach === "court"
      ? venueNum
      : attach === "booking"
        ? (previewBooking?.venue.id ??
          (task?.attachment?.type === "BOOKING" && String(task.attachment.booking.id) === bookingId
            ? task.attachment.venue.id
            : null))
        : null;

  return { attach, venueNum, venueDetail, previewId, setPreviewId, preview, assigneeVenue };
}

type AttachmentState = ReturnType<typeof useAttachmentState>;

type Props = {
  form: Form;
  state: AttachmentState;
  venues: readonly VenueOption[];
  /** Giá trị lúc mở form: cụm / sân đang gắn vẫn hiện dù đã ngừng hoạt động. */
  initial: TaskFormValues;
};

export function AttachmentFields({ form, state, venues, initial }: Props) {
  const { attach, venueNum, venueDetail, previewId, setPreviewId, preview } = state;
  const { errors } = form.formState;

  const venueOptions: SelectOption[] = venues
    .filter((v) => v.isActive || String(v.id) === initial.venueId)
    .map((v) => ({
      value: String(v.id),
      label: v.isActive ? v.name : `${v.name} (ngừng hoạt động)`,
    }));
  const courtOptions: SelectOption[] = (venueDetail.data?.courts ?? [])
    .filter((c) => (c.isActive && c.venueActive) || String(c.id) === initial.courtId)
    .map((c) => ({
      value: String(c.id),
      label: c.isActive && c.venueActive ? c.name : `${c.name} (ngừng hoạt động)`,
    }));

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">Gắn kèm</legend>
      <Controller
        control={form.control}
        name="attach"
        render={({ field }) => (
          <div className="flex flex-wrap gap-x-5">
            {ATTACH_CHOICES.map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name={field.name}
                  value={value}
                  checked={field.value === value}
                  onChange={() => {
                    field.onChange(value);
                    form.clearErrors(["venueId", "courtId", "bookingId"]);
                  }}
                  className="size-4 accent-foreground"
                />
                {label}
              </label>
            ))}
          </div>
        )}
      />
      {attach === "court" && (
        <div className="grid grid-cols-2 gap-3">
          <Controller
            control={form.control}
            name="venueId"
            render={({ field }) => (
              <SelectField
                id="task-venue"
                label="Cụm sân"
                placeholder="Chọn cụm"
                value={field.value}
                options={venueOptions}
                error={errors.venueId}
                onChange={(v) => {
                  field.onChange(v);
                  form.setValue("courtId", "", { shouldDirty: true });
                }}
                onBlur={field.onBlur}
              />
            )}
          />
          <Controller
            control={form.control}
            name="courtId"
            render={({ field }) => (
              <SelectField
                id="task-court"
                label="Sân"
                placeholder={venueNum === null ? "Chọn cụm trước" : "Chọn sân"}
                value={field.value}
                options={courtOptions}
                disabled={venueNum === null || venueDetail.isPending}
                error={errors.courtId}
                onChange={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        </div>
      )}
      {attach === "booking" && (
        <div className="flex flex-col gap-2">
          <TextField
            id="task-booking"
            label="Mã đơn"
            inputMode="numeric"
            autoComplete="off"
            error={errors.bookingId}
            registration={form.register("bookingId", {
              onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
                const raw = event.target.value.trim().replace(/^#/, "");
                setPreviewId(/^\d{1,10}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null);
              },
            })}
          />
          <BookingPreview query={preview} id={previewId} />
        </div>
      )}
    </fieldset>
  );
}

function BookingPreview({
  query,
  id,
}: {
  query: ReturnType<typeof useAdminBooking>;
  id: number | null;
}) {
  if (id === null) return null;
  if (query.isPending) {
    return <p className="text-sm text-muted-foreground">Đang tìm đơn…</p>;
  }
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404;
    return (
      <FieldError>
        {notFound ? "Không tìm thấy đơn đặt sân" : readErrorMessage(query.error)}
      </FieldError>
    );
  }
  const b = query.data.data;
  return (
    <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
      Đơn {formatBookingCode(b.id)} · {b.court.name} – {b.venue.name} ·{" "}
      {bookingSlotText(b.startAt, b.endAt)}
      {b.status === "CANCELLED" && (
        <span className="mt-1 block font-medium text-red-800 dark:text-red-200">
          Đơn đã bị huỷ, không gắn được
        </span>
      )}
    </p>
  );
}
