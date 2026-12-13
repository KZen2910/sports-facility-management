"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { accountLoginUrl } from "../../login-url";
import { useForm, type UseFormRegisterReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { isAuthError } from "@/features/my-bookings/errors";
import { isApiError } from "@/lib/api";
import { parseFieldErrors } from "@/lib/form-errors";
import type { Role } from "@/lib/roles";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import {
  CREATE_TOKEN_FIELDS,
  createTokenFormSchema,
  mcpErrorMessage,
  toCreateInput,
  useCreateMcpToken,
  type CreateTokenFormOutput,
  type CreateTokenFormValues,
  type McpTokenView,
} from "../../mcp-api";

// Form tạo token (design 6): tên (1–50), loại Chỉ đọc / Đọc và ghi, hạn 30 / 90 ngày. Khách không
// có tool ghi nên không thấy "Đọc và ghi" (API vẫn nhận nhưng vô hại; quyền thật do API kiểm tra).

const DEFAULTS: CreateTokenFormValues = { name: "", scope: "READ", expiresInDays: "30" };

function RadioOption({
  id,
  value,
  label,
  description,
  registration,
}: {
  id: string;
  value: string;
  label: string;
  description?: string;
  registration: UseFormRegisterReturn;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/5 ${TOUCH_MIN}`}
    >
      <input
        id={id}
        type="radio"
        value={value}
        className="mt-1 size-4 accent-primary"
        {...registration}
      />
      <span className="flex flex-col text-sm">
        <span className="font-medium">{label}</span>
        {description && <span className="text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}

export function CreateTokenDialog({
  role,
  onCreated,
  onClose,
}: {
  role: Role;
  /** Gọi khi tạo xong: `secret` chỉ có ở lần này. */
  onCreated: (secret: string, token: McpTokenView) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [error, setError] = useState<string | null>(null);
  // Chặn bấm đúp: isPending chỉ đổi sau lần render kế, còn handleSubmit chạy bất đồng bộ
  const sending = useRef(false);
  const create = useCreateMcpToken(onCreated);
  const form = useForm<CreateTokenFormValues, unknown, CreateTokenFormOutput>({
    resolver: zodResolver(createTokenFormSchema),
    defaultValues: DEFAULTS,
  });
  const { errors } = form.formState;
  const canWrite = role !== "CUSTOMER";
  const pending = create.isPending;

  const onSubmit = (values: CreateTokenFormOutput) => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    create.mutate(toCreateInput(values), {
      onError: (err) => {
        if (isAuthError(err)) {
          router.push(accountLoginUrl(pathname));
          return;
        }
        const fieldErrors =
          isApiError(err) && err.code === "BAD_REQUEST"
            ? parseFieldErrors(err.details, CREATE_TOKEN_FIELDS)
            : [];
        if (fieldErrors.length === 0) {
          setError(mcpErrorMessage(err));
          return;
        }
        for (const { field, message } of fieldErrors) form.setError(field, { message });
      },
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Tạo token MCP</DialogTitle>
          <DialogDescription>
            Token cho phép ứng dụng AI của bạn xem dữ liệu theo đúng quyền tài khoản này.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
          className="flex flex-col gap-5"
        >
          {error && <FormAlert message={error} />}
          <FieldGroup className="gap-5">
            <TextField
              id="mcp-token-name"
              label="Tên token"
              description="Để nhớ token dùng ở đâu, ví dụ: Laptop công ty"
              autoComplete="off"
              error={errors.name}
              registration={form.register("name")}
            />
            <FieldSet>
              <FieldLegend variant="label">Loại token</FieldLegend>
              <div className="flex flex-col gap-2">
                <RadioOption
                  id="mcp-scope-read"
                  value="READ"
                  label="Chỉ đọc"
                  description="Chỉ xem dữ liệu (mặc định, khuyên dùng)."
                  registration={form.register("scope")}
                />
                {canWrite && (
                  <RadioOption
                    id="mcp-scope-write"
                    value="READ_WRITE"
                    label="Đọc và ghi"
                    description="Đọc và ghi cho phép ứng dụng AI tạo / cập nhật công việc."
                    registration={form.register("scope")}
                  />
                )}
              </div>
            </FieldSet>
            <FieldSet>
              <FieldLegend variant="label">Thời hạn</FieldLegend>
              <div className="flex flex-col gap-2 sm:flex-row">
                <RadioOption
                  id="mcp-days-30"
                  value="30"
                  label="30 ngày"
                  registration={form.register("expiresInDays")}
                />
                <RadioOption
                  id="mcp-days-90"
                  value="90"
                  label="90 ngày"
                  registration={form.register("expiresInDays")}
                />
              </div>
            </FieldSet>
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              disabled={pending}
              onClick={onClose}
            >
              Huỷ
            </Button>
            <Button type="submit" className={TOUCH_TARGET} disabled={pending} aria-busy={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
              {pending ? "Đang tạo…" : "Tạo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
