"use client";

import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isAuthError } from "@/features/my-bookings/errors";
import type { VenueListItem } from "@/features/venues/types";
import { toast } from "@/lib/toast";
import { useOpenFromParam } from "@/lib/use-open-from-param";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { MAX_EXPORT_DAYS } from "./constants";
import type { ExportFilters } from "./download";
import { exportErrorMessage } from "./errors";
import {
  DEFAULT_PERIOD,
  EXPORT_PERIOD_KEYS,
  PERIOD_LABELS,
  exportPeriod,
  todayVnFrom,
} from "./periods";
import { useExcelExport } from "./use-excel-export";
import { exportFormSchema, type ExportFormValues } from "./validation";

// Hộp "Xuất báo cáo Excel" ở /admin (design excel-export 4.2, AC-02.x). Chọn kỳ (đổi ra from–to theo
// lịch VN) và cụm sân, rồi gọi cùng API với nút ở /admin/bookings. Đang tạo file: hộp GIỮ MỞ, nút
// "Đang tạo file…" (khoá, aria-busy), không đóng được bằng Esc / bấm ngoài. Xong: đóng, toast, Radix
// trả focus về nút "Xuất Excel". Lỗi: hộp vẫn mở, hiện câu lỗi và "Thử lại".

export const EXPORT_DIALOG_TITLE = "Xuất báo cáo Excel";
const ALL_VENUES = "";

const SELECT_CLASS = cn(
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm lg:h-9",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

type VenueChoice = { value: string; label: string };

/** "Tất cả cụm sân", cụm A→Z (cụm ngừng hoạt động ghi chú sau tên); cụm trên URL chưa có trong danh sách → "Cụm #id". */
export function venueChoices(
  venues: readonly Pick<VenueListItem, "id" | "name" | "isActive">[],
  venueId: number | null,
): VenueChoice[] {
  const sorted = [...venues].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const choices: VenueChoice[] = [
    { value: ALL_VENUES, label: "Tất cả cụm sân" },
    ...sorted.map((v) => ({
      value: String(v.id),
      label: v.isActive ? v.name : `${v.name} (Ngừng hoạt động)`,
    })),
  ];
  if (venueId !== null && !venues.some((v) => v.id === venueId)) {
    choices.push({ value: String(venueId), label: `Cụm #${venueId}` });
  }
  return choices;
}

type Props = {
  venues: readonly VenueListItem[] | undefined;
  /** Cụm đang chọn ở trang (URL): chọn sẵn trong hộp. */
  venueId: number | null;
  /** meta.serverTime của trang tổng quan để biết "hôm nay" theo giờ VN; không có thì dùng đồng hồ máy. */
  serverTime?: string;
};

export function ExportDialog({ venues, venueId, serverTime }: Props) {
  // "?export=1" (lối tắt "Xuất báo cáo Excel" của khung Tìm nhanh) mở sẵn hộp
  const [open, setOpen] = useState(useOpenFromParam("export"));
  const exporter = useExcelExport();
  const busy = exporter.running;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return; // đang tạo file: giữ hộp mở
        if (next) exporter.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className={TOUCH_TARGET} aria-haspopup="dialog">
          <FileSpreadsheet aria-hidden="true" />
          Xuất Excel
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
        showCloseButton={!busy}
        onEscapeKeyDown={(event) => busy && event.preventDefault()}
        onInteractOutside={(event) => busy && event.preventDefault()}
      >
        <ExportForm
          venues={venues}
          venueId={venueId}
          serverTime={serverTime}
          exporter={exporter}
          onDone={() => {
            toast.success("Đã tải file Excel");
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

type FormProps = Props & {
  exporter: ReturnType<typeof useExcelExport>;
  onDone: () => void;
};

function ExportForm({ venues, venueId, serverTime, exporter, onDone }: FormProps) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  // "Hôm nay" chốt một lần khi mở hộp: kỳ không đổi giữa chừng nếu qua nửa đêm
  const [today] = useState(() => todayVnFrom(serverTime));
  const { running, error, sessionIssue } = exporter;

  const form = useForm<ExportFormValues>({
    resolver: zodResolver(exportFormSchema),
    defaultValues: {
      period: DEFAULT_PERIOD,
      from: exportPeriod("last7", today).from,
      to: today,
      venueId: venueId === null ? ALL_VENUES : String(venueId),
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { register, handleSubmit, control, formState } = form;
  const period = useWatch({ control, name: "period" });
  const errors = formState.errors;
  const choices = venueChoices(venues ?? [], venueId);

  const submit = handleSubmit(async (values) => {
    const range =
      values.period === "custom"
        ? { from: values.from, to: values.to }
        : exportPeriod(values.period, today);
    const filters: ExportFilters = { ...range };
    if (values.venueId !== ALL_VENUES) filters.venueId = Number(values.venueId);
    const result = await exporter.start(filters);
    if (result.kind === "done") onDone();
  });

  const message = error && !isAuthError(error) && !sessionIssue ? exportErrorMessage(error) : null;
  const dateField = (name: "from" | "to", label: string) => {
    const fieldError = errors[name];
    return (
      <Field data-invalid={!!fieldError}>
        <FieldLabel htmlFor={id(name)}>{label}</FieldLabel>
        <Input
          id={id(name)}
          type="date"
          min="2000-01-01"
          max="2099-12-31"
          className={TOUCH_TARGET}
          disabled={running}
          aria-invalid={!!fieldError}
          aria-describedby={fieldError ? `${id(name)}-error` : undefined}
          {...register(name)}
        />
        {fieldError && <FieldError id={`${id(name)}-error`}>{fieldError.message}</FieldError>}
      </Field>
    );
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="text-lg font-semibold">{EXPORT_DIALOG_TITLE}</DialogTitle>
        <DialogDescription>
          File gồm doanh thu, lấp đầy và danh sách đơn của kỳ đã chọn, tối đa {MAX_EXPORT_DAYS}{" "}
          ngày.
        </DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel htmlFor={id("period")}>Kỳ</FieldLabel>
        <select
          id={id("period")}
          className={SELECT_CLASS}
          disabled={running}
          {...register("period")}
        >
          {EXPORT_PERIOD_KEYS.map((key) => (
            <option key={key} value={key}>
              {PERIOD_LABELS[key]}
            </option>
          ))}
        </select>
      </Field>

      {period === "custom" && (
        <div className="grid grid-cols-2 gap-3">
          {dateField("from", "Từ ngày")}
          {dateField("to", "Đến ngày")}
        </div>
      )}

      <Field>
        <FieldLabel htmlFor={id("venue")}>Cụm sân</FieldLabel>
        <select
          id={id("venue")}
          className={SELECT_CLASS}
          disabled={running}
          {...register("venueId")}
        >
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
        <FieldDescription>
          Bộ lọc trạng thái và tên khách chỉ có ở trang Đơn đặt sân.
        </FieldDescription>
      </Field>

      {message && <FormAlert message={message} />}
      <p className="sr-only" aria-live="polite">
        {running ? "Đang tạo file Excel" : ""}
      </p>

      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
        <DialogClose asChild>
          <Button type="button" variant="outline" className={TOUCH_TARGET} disabled={running}>
            Huỷ
          </Button>
        </DialogClose>
        <Button type="submit" className={TOUCH_TARGET} disabled={running} aria-busy={running}>
          {running && <Loader2 className="animate-spin" aria-hidden="true" />}
          {running ? "Đang tạo file…" : message ? "Thử lại" : "Xuất"}
        </Button>
      </DialogFooter>
    </form>
  );
}
