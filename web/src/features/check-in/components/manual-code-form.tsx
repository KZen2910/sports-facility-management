"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { isCheckInCode, normalizeCode } from "../code";

// Nhập mã tay (khách đọc mã chữ khi camera hỏng, hoặc nhân viên không cấp quyền camera). Kiểm dạng
// ở trình duyệt trước; chữ ký do máy chủ kiểm.

export const manualCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Nhập mã check-in")
    .refine(isCheckInCode, "Mã chưa đúng dạng (bắt đầu bằng SFC1.)"),
});
type ManualCodeValues = z.infer<typeof manualCodeSchema>;

type Props = {
  disabled?: boolean;
  onSubmitCode: (code: string) => void;
};

export function ManualCodeForm({ disabled = false, onSubmitCode }: Props) {
  const form = useForm<ManualCodeValues>({
    resolver: zodResolver(manualCodeSchema),
    defaultValues: { code: "" },
  });
  return (
    <form
      noValidate
      method="post"
      onSubmit={form.handleSubmit(({ code }) => onSubmitCode(normalizeCode(code)))}
      className="flex flex-col gap-3"
    >
      <TextField
        id="manual-code"
        label="Nhập mã check-in"
        description="Mã chữ khách đọc, dạng SFC1.…"
        error={form.formState.errors.code}
        registration={form.register("code")}
        autoComplete="off"
      />
      <Button type="submit" variant="outline" className={TOUCH_TARGET} disabled={disabled}>
        Xác minh mã
      </Button>
    </form>
  );
}
