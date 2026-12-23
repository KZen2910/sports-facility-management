"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useForm, useWatch, type UseFormRegisterReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, Loader2, RotateCcw } from "lucide-react";
import { applySavedConfig, readPreview, startPreview } from "@/components/theme/season-runtime";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { formatDateKey, isLunarConfig, themeStatus } from "@/lib/seasonal-theme";
import { currentOrNextTet, tetWindowOf } from "@/lib/tet-calendar";
import { TET_NAMES } from "@/lib/tet-names";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { CHIP_CLASS, accentGradient } from "../appearance";
import type { StatusChip } from "../calendar";
import { useSaveSeasonalTheme } from "../api";
import { saveOutcome } from "../errors";
import {
  FORM_FIELDS,
  MODE_OPTIONS,
  SCOPE_OPTIONS,
  configFromForm,
  formSchemaFor,
  scopeDescription,
  toFormValues,
  type AdminSeasonalTheme,
  type ThemeFormValues,
} from "../schema";

// Thẻ cấu hình một chủ đề (design 4.3, US-01, US-03). Form riêng cho từng chủ đề; radio là input native
// trong fieldset + legend. Lưu: 400 → lỗi dưới ô; 409 / 404 → thông báo + "Tải lại"; 403 demo → toast.
// "Xem trước" chỉ ghi sessionStorage của tab (không gọi API, dùng được cho Quản lý demo).

type Props = {
  theme: AdminSeasonalTheme;
  /** Trạng thái thật của chủ đề (đang hiện, bắt đầu dd/MM, đã tắt) tính từ cấu hình đã lưu. */
  chip: StatusChip;
  /** Tải lại danh sách từ máy chủ (sau 409 / 404). */
  onReload: () => void;
  /** Báo trang khi thẻ có / hết thay đổi chưa lưu (cho hộp xác nhận "Khôi phục mặc định tất cả"). */
  onDirtyChange?: (themeId: string, dirty: boolean) => void;
};

/** Dòng chỉ đọc của chủ đề âm lịch (AC-01.1): khoảng ngày lấy từ bảng ngày Tết trong code. */
function lunarLine(now: Date): string {
  const base = "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng";
  const entry = currentOrNextTet(now);
  if (!entry) return `${base} · Bảng ngày Tết đã hết năm`;
  const { start, end } = tetWindowOf(entry);
  return `${base} · Tết ${TET_NAMES[entry.year] ?? entry.year}: ${formatDateKey(start)} → ${formatDateKey(end)}`;
}

// Segmented control: radio native phủ kín ô (opacity 0) nên bàn phím, trình đọc màn hình và click đều là
// của radio thật; ô được chọn nổi lên bằng has-[:checked], vòng focus bằng has-[:focus-visible].
const segmentClass =
  "relative flex min-h-11 cursor-pointer items-center justify-center rounded-md px-2 whitespace-nowrap text-center text-sm leading-tight text-foreground/75 motion-safe:transition-colors has-[:checked]:bg-background has-[:checked]:font-semibold has-[:checked]:text-foreground has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

function Segmented({
  options,
  registration,
}: {
  /** `short`: nhãn rút gọn dưới sm (mỗi ô một dòng); tên truy cập của radio vẫn là `label`. */
  options: readonly { value: string; label: string; short?: string }[];
  registration: UseFormRegisterReturn;
}) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
      {options.map((option) => (
        <label key={option.value} className={`${segmentClass} min-w-0`}>
          <input
            type="radio"
            value={option.value}
            aria-label={option.label}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            {...registration}
          />
          <span className="truncate sm:hidden" aria-hidden="true">
            {option.short ?? option.label}
          </span>
          <span className="hidden truncate sm:inline" aria-hidden="true">
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function SeasonalThemeCard({ theme, chip, onReload, onDirtyChange }: Props) {
  const router = useRouter();
  const uid = useId();
  const save = useSaveSeasonalTheme();
  const [banner, setBanner] = useState<string | null>(null);
  const [reloadable, setReloadable] = useState(false);
  const [filledDefaults, setFilledDefaults] = useState(false);

  const form = useForm<ThemeFormValues>({
    resolver: zodResolver(formSchemaFor(theme)),
    defaultValues: toFormValues(theme),
  });
  const { errors } = form.formState;
  const watched = useWatch({ control: form.control });
  const values: ThemeFormValues = { ...toFormValues(theme), ...watched };
  const scope = values.scope;

  // Đổi mức khi đang xem trước chủ đề này thì cập nhật xem trước ngay (AC-03.5)
  useEffect(() => {
    if (readPreview()?.id === theme.id) startPreview(theme.id, scope);
  }, [scope, theme.id]);

  const initial = toFormValues(theme);
  const dirty = FORM_FIELDS.some((field) => values[field] !== initial[field]);

  const status = (() => {
    const config = configFromForm(theme, values);
    return config ? themeStatus(config) : null;
  })();

  const onSubmit = (submitted: ThemeFormValues) => {
    if (save.isPending) return;
    setBanner(null);
    setReloadable(false);
    save.mutate(
      {
        themeId: theme.id,
        values: submitted,
        version: theme.version,
        calendar: isLunarConfig(theme) ? "LUNAR" : undefined,
      },
      {
        onSuccess: (saved) => {
          toast.success("Đã lưu cấu hình chủ đề. Người xem khác thấy thay đổi trong khoảng 5 phút");
          applySavedConfig(saved);
        },
        onError: (error) => {
          const outcome = saveOutcome(error);
          if (outcome.kind === "login") {
            router.push(`/login?next=${encodeURIComponent("/admin/settings")}`);
          } else if (outcome.kind === "reload") {
            setBanner(outcome.message);
            setReloadable(true);
          } else if (outcome.kind === "toast") {
            toast.error(outcome.message);
          } else {
            outcome.fieldErrors.forEach(({ field, message }) => form.setError(field, { message }));
            setBanner(outcome.banner);
          }
        },
      },
    );
  };

  const defaultValues = toFormValues(theme.defaults);
  const atDefaults = FORM_FIELDS.every((field) => values[field] === defaultValues[field]);

  useEffect(() => {
    onDirtyChange?.(theme.id, dirty);
    return () => onDirtyChange?.(theme.id, false);
  }, [dirty, theme.id, onDirtyChange]);

  const restoreDefaults = () => {
    form.reset(defaultValues, { keepDefaultValues: true });
    form.clearErrors();
    setFilledDefaults(true);
  };
  const discardChanges = () => {
    form.reset(toFormValues(theme), { keepDefaultValues: true });
    form.clearErrors();
    setBanner(null);
    setFilledDefaults(false);
  };

  const scopeDescriptionId = `${uid}-fx-desc`;
  const lunar = isLunarConfig(theme);
  const description = scopeDescription(theme.id, scope);
  const pending = save.isPending;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      aria-labelledby={`${uid}-title`}
      className="flex flex-col overflow-hidden rounded-xl border bg-card"
    >
      <div
        aria-hidden="true"
        className="h-1.5 w-full"
        style={{ backgroundImage: accentGradient(theme.id) }}
      />
      <div className="flex flex-col gap-5 p-4 lg:p-6">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`${uid}-title`} className="font-heading text-2xl leading-tight">
              {theme.name}
            </h3>
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                CHIP_CLASS[chip.tone],
              )}
            >
              {chip.label}
            </span>
          </div>
          <p className="text-sm text-foreground/75">
            {dirty && status && <span className="font-medium">Sau khi lưu: </span>}
            {status ?? "Nhập ngày hợp lệ để xem trạng thái"}
          </p>
          <p className="text-sm text-foreground/75">
            {theme.version === 0 || !theme.updatedAt
              ? "Đang dùng mặc định"
              : `Sửa gần nhất${theme.updatedBy ? ` bởi ${theme.updatedBy.name}` : ""} lúc ${formatDateTime(theme.updatedAt)}`}
          </p>
        </div>

        {banner && <FormAlert message={banner} />}
        {reloadable && (
          <Button
            type="button"
            variant="outline"
            className={`${TOUCH_TARGET} self-start`}
            onClick={onReload}
          >
            <RotateCcw aria-hidden="true" />
            Tải lại
          </Button>
        )}

        <FieldSet>
          <FieldLegend variant="label">Chế độ</FieldLegend>
          <Segmented options={MODE_OPTIONS} registration={form.register("mode")} />
          <FieldError errors={[errors.mode]} />
        </FieldSet>

        <FieldSet aria-describedby={description ? scopeDescriptionId : undefined}>
          <FieldLegend variant="label">Mức độ</FieldLegend>
          <Segmented options={SCOPE_OPTIONS} registration={form.register("scope")} />
          {description && (
            <FieldDescription id={scopeDescriptionId} className="text-sm">
              {description}
            </FieldDescription>
          )}
          <FieldError errors={[errors.scope]} />
        </FieldSet>

        {lunar ? (
          <p className="text-sm text-foreground/75">{lunarLine(new Date())}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id={`${uid}-start`}
              label="Ngày bắt đầu"
              inputMode="numeric"
              autoComplete="off"
              description="Định dạng dd/MM, ví dụ 01/12"
              error={errors.start}
              registration={form.register("start")}
            />
            <TextField
              id={`${uid}-end`}
              label="Ngày kết thúc"
              inputMode="numeric"
              autoComplete="off"
              description="Có thể trước ngày bắt đầu: khi đó vắt qua năm mới"
              error={errors.end}
              registration={form.register("end")}
            />
          </div>
        )}

        <p role="status" className="text-sm text-foreground/75 empty:hidden">
          {dirty
            ? filledDefaults && atDefaults
              ? "Đã điền giá trị mặc định, bấm Lưu thay đổi để áp dụng"
              : "Có thay đổi chưa lưu"
            : ""}
        </p>
        {!dirty && (
          <p id={`${uid}-save-hint`} className="text-sm text-foreground/75">
            Chưa có thay đổi
          </p>
        )}

        <Field orientation="vertical" className="gap-2 sm:flex-row sm:flex-wrap">
          <Button
            type="submit"
            disabled={pending || !dirty}
            aria-busy={pending}
            aria-describedby={dirty ? undefined : `${uid}-save-hint`}
            className={TOUCH_TARGET}
          >
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
            Lưu thay đổi
          </Button>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            onClick={() => startPreview(theme.id, form.getValues("scope"))}
          >
            <Eye aria-hidden="true" />
            Xem trước
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" className={TOUCH_TARGET} onClick={discardChanges}>
              Bỏ thay đổi
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            className={TOUCH_TARGET}
            disabled={atDefaults}
            onClick={restoreDefaults}
          >
            Khôi phục mặc định
          </Button>
        </Field>
      </div>
    </form>
  );
}
