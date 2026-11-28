"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { EyeOff, Loader2, Trash2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { TextareaField } from "@/components/form/textarea-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  DESCRIPTION_MAX,
  taskFormSchema,
  type TaskContent,
  type TaskFormValues,
} from "@/lib/validation/tasks";
import { EMPTY_FORM, formValuesOf } from "../form-values";
import type { TaskView } from "../types";
import { AssigneeField } from "./assignee-field";
import { AttachmentFields, useAttachmentState } from "./attachment-fields";
import type { VenueOption } from "./board-toolbar";
import { DeleteTaskDialog } from "./delete-task-dialog";
import { DueFields } from "./due-fields";
import { useTaskFormSubmit } from "./use-task-form-submit";

// Form tạo / sửa việc trong sheet (design 4.1, AC-02.*, TC-160). React Hook Form + Zod
// (lib/validation/tasks – cùng câu với API, TC-156). Lưu / xoá ở `useTaskFormSubmit`.

export const DESCRIPTION_HIDDEN_MESSAGE = "Mô tả bị ẩn trên bản demo";

export type TaskFormProps = {
  task: TaskView | null;
  /** Giờ máy chủ ước tính (ms); null = chưa có (dùng đồng hồ máy). */
  now: number | null;
  venues: readonly VenueOption[];
  /** Cờ "có thay đổi chưa lưu" của sheet (hỏi trước khi đóng). */
  dirtyRef: React.RefObject<boolean>;
  /** Đóng sheet sau khi lưu / xoá / lỗi buộc đóng (sheet xoá cờ dirty trước). */
  onFinish: () => void;
  /** Nút Huỷ: đóng, có thay đổi thì hỏi trước. */
  onCancel: () => void;
};

export function TaskForm({ task, now, venues, dirtyRef, onFinish, onCancel }: TaskFormProps) {
  const initial = useMemo(() => (task ? formValuesOf(task) : EMPTY_FORM), [task]);
  // Giờ "bây giờ" chốt lúc mở form (không đổi resolver mỗi lần đồng hồ nhích)
  const [openedAt] = useState(() => now ?? Date.now());
  const schema = useMemo(
    () => taskFormSchema({ now: openedAt, previousDue: task?.dueAt ?? null }),
    [openedAt, task],
  );
  const form = useForm<TaskFormValues, unknown, TaskContent>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });
  const { errors, isDirty } = form.formState;
  useUnsavedChangesGuard(isDirty);
  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty, dirtyRef]);
  useEffect(
    () => () => {
      dirtyRef.current = false;
    },
    [dirtyRef],
  );

  const description = useWatch({ control: form.control, name: "description" });
  const attachment = useAttachmentState(form, task);
  const { submit, pending, banner, openDelete, deleteDialog } = useTaskFormSubmit({
    task,
    form,
    onFinish,
  });
  const descriptionHidden = task?.descriptionHidden ?? false;

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex h-full min-h-0 flex-col"
    >
      <SheetHeader className="border-b px-4 py-3 pr-14">
        <SheetTitle className="text-lg font-semibold">
          {task ? "Sửa công việc" : "Thêm việc"}
        </SheetTitle>
        <SheetDescription className={cn(task === null && "sr-only")}>
          {task ? `Tạo bởi ${task.createdBy.name}` : "Nhập thông tin công việc mới"}
        </SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <FieldGroup className="gap-5">
          {banner && <FormAlert message={banner} />}
          <TextField
            id="task-title"
            label="Tiêu đề"
            autoComplete="off"
            error={errors.title}
            registration={form.register("title")}
          />
          {descriptionHidden ? (
            // M-3: không cho sửa mô tả bị ẩn (lưu sẽ không gửi `description`)
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Mô tả</span>
              <p className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                <EyeOff className="size-4 shrink-0" aria-hidden="true" />
                {DESCRIPTION_HIDDEN_MESSAGE}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <TextareaField
                id="task-description"
                label="Mô tả"
                rows={4}
                error={errors.description}
                registration={form.register("description")}
              />
              <p className="self-end text-xs text-muted-foreground" aria-live="polite">
                <span className="sr-only">Đã nhập </span>
                {`${description.length}/${DESCRIPTION_MAX}`}
              </p>
            </div>
          )}
          <AttachmentFields form={form} state={attachment} venues={venues} initial={initial} />
          <DueFields form={form} openedAt={openedAt} initialDueDate={initial.dueDate} />
          <AssigneeField
            form={form}
            task={task}
            venueId={attachment.assigneeVenue}
            venues={venues}
          />
        </FieldGroup>
      </div>

      <div className="flex flex-col gap-2 border-t px-4 py-3 md:flex-row-reverse md:items-center">
        <div className="grid grid-cols-2 gap-2 md:flex">
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            disabled={pending}
            onClick={onCancel}
          >
            Huỷ
          </Button>
          <Button type="submit" className={TOUCH_TARGET} disabled={pending} aria-busy={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {task ? "Lưu thay đổi" : "Thêm việc"}
          </Button>
        </div>
        {task && (
          <Button
            type="button"
            variant="ghost"
            className={cn(
              TOUCH_TARGET,
              "text-red-700 hover:text-red-800 md:mr-auto dark:text-red-300 dark:hover:text-red-200",
            )}
            disabled={pending}
            onClick={openDelete}
          >
            <Trash2 aria-hidden="true" />
            Xoá việc
          </Button>
        )}
      </div>

      <DeleteTaskDialog {...deleteDialog} />
    </form>
  );
}
