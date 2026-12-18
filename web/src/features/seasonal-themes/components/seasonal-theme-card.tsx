"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, Loader2, RotateCcw } from "lucide-react";
import { applySavedConfig, readPreview, startPreview } from "@/components/theme/season-runtime";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { formatDateTime } from "@/lib/format";
import { formatDateKey, isLunarConfig, themeStatus } from "@/lib/seasonal-theme";
import { currentOrNextTet, tetWindowOf } from "@/lib/tet-calendar";
import { TET_NAMES } from "@/lib/tet-names";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { useSaveSeasonalTheme } from "../api";
import { saveOutcome } from "../errors";
import {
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
  /** Tải lại danh sách từ máy chủ (sau 409 / 404). */
  onReload: () => void;
};

/** Dòng chỉ đọc của chủ đề âm lịch (AC-01.1): khoảng ngày lấy từ bảng ngày Tết trong code. */
function lunarLine(now: Date): string {
  const base = "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng";
  const entry = currentOrNextTet(now);
  if (!entry) return `${base} · Bảng ngày Tết đã hết năm`;
  const { start, end } = tetWindowOf(entry);
  return `${base} · Tết ${TET_NAMES[entry.year] ?? entry.year}: ${formatDateKey(start)} → ${formatDateKey(end)}`;
}

const radioClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

export function SeasonalThemeCard({ theme, onReload }: Props) {
  const router = useRouter();
  const uid = useId();
  const save = useSaveSeasonalTheme();
  const [banner, setBanner] = useState<string | null>(null);
  const [reloadable, setReloadable] = useState(false);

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

  const restoreDefaults = () => {
    form.reset(toFormValues(theme.defaults), { keepDefaultValues: true });
    form.clearErrors();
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
      className="flex max-w-2xl flex-col gap-5 rounded-xl border p-4 lg:p-6"
    >
      <div className="flex flex-col gap-1">
        <h3 id={`${uid}-title`} className="text-lg font-semibold">
          {theme.name}
        </h3>
        <p className="text-sm text-foreground/75">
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
        <div className="grid gap-2 sm:grid-cols-3">
          {MODE_OPTIONS.map((option) => (
            <label key={option.value} className={radioClass}>
              <input type="radio" value={option.value} {...form.register("mode")} />
              {option.label}
            </label>
          ))}
        </div>
        <FieldError errors={[errors.mode]} />
      </FieldSet>

      <FieldSet aria-describedby={description ? scopeDescriptionId : undefined}>
        <FieldLegend variant="label">Mức độ</FieldLegend>
        <div className="grid gap-2 sm:grid-cols-3">
          {SCOPE_OPTIONS.map((option) => (
            <label key={option.value} className={radioClass}>
              <input type="radio" value={option.value} {...form.register("scope")} />
              {option.label}
            </label>
          ))}
        </div>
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

      <Field orientation="vertical" className="gap-2 sm:flex-row sm:flex-wrap">
        <Button type="submit" disabled={pending} aria-busy={pending} className={TOUCH_TARGET}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Lưu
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
        <Button type="button" variant="ghost" className={TOUCH_TARGET} onClick={restoreDefaults}>
          Khôi phục mặc định
        </Button>
      </Field>
    </form>
  );
}
