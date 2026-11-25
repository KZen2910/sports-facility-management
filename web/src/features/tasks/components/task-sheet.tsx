"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { SectionError } from "@/components/feedback/section-error";
import { FormAlert } from "@/components/form/form-alert";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import { TextField } from "@/components/form/text-field";
import { TextareaField } from "@/components/form/textarea-field";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminBooking } from "@/features/admin-bookings/api";
import { useVenue } from "@/features/venues/api";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { isApiError } from "@/lib/api";
import { formatDate, formatTimeRange } from "@/lib/format";
import { parseFieldErrors } from "@/lib/form-errors";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  DESCRIPTION_MAX,
  taskFormSchema,
  toCreateBody,
  toUpdateBody,
  type AttachKind,
  type TaskContent,
  type TaskFormValues,
} from "@/lib/validation/tasks";
import {
  ADMIN_TASKS_KEY,
  useAssignees,
  useCreateTask,
  useDeleteTask,
  useTask,
  useUpdateTask,
} from "../api";
import {
  NOT_FOUND_MESSAGE,
  TASK_ERROR_MESSAGES,
  TASK_LOAD_ERROR_TITLE,
  adminWriteOutcome,
  isTaskNotFound,
  loginHref,
  readErrorMessage,
} from "../errors";
import { EMPTY_FORM, TIME_OPTIONS, contentOf, dueDateOptions, formValuesOf } from "../form-values";
import type { TaskView } from "../types";
import type { VenueOption } from "./board-toolbar";

// Sheet tạo / sửa / xoá việc (design 4.1, ui-design `sheet-sua`, AC-02.*, AC-03.1, TC-160).
// React Hook Form + Zod (lib/validation/tasks – cùng câu với API, TC-156). Điện thoại: từ đáy, toàn
// màn hình; từ 768px: bên phải rộng 480. Sửa → chỉ gửi `version` + trường đã đổi (Q-QA-03). Lỗi 400 /
// 422 theo trường gắn dưới ô; lỗi khác hiện trong sheet; 404 / 409 → đóng sheet, toast, tải lại bảng.
// Đóng khi còn thay đổi chưa lưu → hỏi xác nhận; tải lại / đóng tab → hộp thoại của trình duyệt.

export type SheetState = { mode: "create" } | { mode: "edit"; taskId: number } | null;

const NONE = "none";
const FIELDS = ["title", "description", "courtId", "bookingId", "dueAt", "assigneeId"] as const;
type ApiField = (typeof FIELDS)[number];
const FORM_FIELD: Record<ApiField, keyof TaskFormValues> = {
  title: "title",
  description: "description",
  courtId: "courtId",
  bookingId: "bookingId",
  dueAt: "dueDate",
  assigneeId: "assigneeId",
};
/** Mã 422 gắn vào một ô. */
const CODE_FIELD: Partial<Record<string, keyof TaskFormValues>> = {
  TASK_COURT_NOT_FOUND: "courtId",
  TASK_COURT_INACTIVE: "courtId",
  TASK_BOOKING_NOT_FOUND: "bookingId",
  TASK_BOOKING_CANCELLED: "bookingId",
  TASK_ASSIGNEE_INVALID: "assigneeId",
};

type Props = {
  state: SheetState;
  /** Thẻ trên bảng (hiện ngay trong lúc tải chi tiết). */
  boardTask?: TaskView;
  /** Giờ máy chủ ước tính (ms) để kiểm hạn; null = chưa có (dùng đồng hồ máy). */
  now: number | null;
  venues: readonly VenueOption[];
  onClose: () => void;
};

export function TaskSheet({ state, boardTask, now, venues, onClose }: Props) {
  const wide = useMediaQuery("(min-width: 768px)");
  const [discardOpen, setDiscardOpen] = useState(false);
  const dirtyRef = useRef(false);
  // Giữ trạng thái cuối để nội dung không biến mất trong lúc sheet trượt ra
  const [shown, setShown] = useState(state);
  if (state !== null && state !== shown) setShown(state);

  const requestClose = () => {
    if (dirtyRef.current) setDiscardOpen(true);
    else onClose();
  };

  return (
    <>
      <Sheet open={state !== null} onOpenChange={(open) => !open && requestClose()}>
        <SheetContent
          side={wide ? "right" : "bottom"}
          className="h-[100dvh] gap-0 p-0 data-[side=bottom]:h-[100dvh] data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]"
          onInteractOutside={(event) => {
            // Bấm ra ngoài khi đang có thay đổi: hỏi, không đóng ngay
            if (dirtyRef.current) {
              event.preventDefault();
              setDiscardOpen(true);
            }
          }}
        >
          {shown?.mode === "edit" ? (
            <EditTask
              key={`edit-${shown.taskId}`}
              taskId={shown.taskId}
              boardTask={boardTask?.id === shown.taskId ? boardTask : undefined}
              now={now}
              venues={venues}
              dirtyRef={dirtyRef}
              onClose={onClose}
              onCancel={requestClose}
            />
          ) : shown?.mode === "create" ? (
            <TaskForm
              key="create"
              task={null}
              now={now}
              venues={venues}
              dirtyRef={dirtyRef}
              onClose={onClose}
              onCancel={requestClose}
            />
          ) : null}
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Bỏ thay đổi chưa lưu?"
        description="Những gì bạn vừa nhập sẽ mất."
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục sửa"
        destructive
        onConfirm={() => {
          setDiscardOpen(false);
          dirtyRef.current = false;
          onClose();
        }}
      />
    </>
  );
}

type FormHostProps = {
  now: number | null;
  venues: readonly VenueOption[];
  dirtyRef: React.RefObject<boolean>;
  onClose: () => void;
  onCancel: () => void;
};

function EditTask({
  taskId,
  boardTask,
  ...rest
}: FormHostProps & { taskId: number; boardTask?: TaskView }) {
  const queryClient = useQueryClient();
  const query = useTask(taskId, boardTask);
  const notFound = query.isError && isTaskNotFound(query.error);
  const { onClose } = rest;

  // `?taskId=` của việc đã xoá (TC-178): báo, bỏ taskId, tải lại bảng
  useEffect(() => {
    if (!notFound) return;
    toast.error(NOT_FOUND_MESSAGE);
    void queryClient.invalidateQueries({ queryKey: ADMIN_TASKS_KEY });
    onClose();
  }, [notFound, onClose, queryClient]);

  // Chỉ dựng form khi có dữ liệu thật của máy chủ (không dùng bản tạm của bảng làm gốc so sánh)
  const task = query.data && !query.isPlaceholderData ? query.data : null;
  if (task) return <TaskForm key={`${task.id}`} task={task} {...rest} />;

  return (
    <div className="flex flex-col gap-4 p-4">
      <SheetHeader className="p-0 pr-12">
        <SheetTitle className="text-lg font-semibold">Sửa công việc</SheetTitle>
        <SheetDescription>{query.data?.title ?? "Đang tải công việc"}</SheetDescription>
      </SheetHeader>
      {query.isError && !notFound ? (
        <SectionError
          title={TASK_LOAD_ERROR_TITLE}
          message={readErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true" data-testid="task-sheet-skeleton">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TaskForm({
  task,
  now,
  venues,
  dirtyRef,
  onClose,
  onCancel,
}: FormHostProps & { task: TaskView | null }) {
  const router = useRouter();
  const create = useCreateTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const [banner, setBanner] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const lockRef = useRef(false);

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

  const [attach, venueId, bookingId, dueDate, description] = useWatch({
    control: form.control,
    name: ["attach", "venueId", "bookingId", "dueDate", "description"],
  });

  // ----- Gắn đơn: xem trước khi rời ô mã đơn -----
  const [previewId, setPreviewId] = useState<number | null>(
    task?.attachment?.type === "BOOKING" ? task.attachment.booking.id : null,
  );
  const preview = useAdminBooking(attach === "booking" ? previewId : null);
  const previewBooking = preview.data?.data ?? null;

  // ----- Gắn sân: cụm → sân -----
  const venueNum = /^\d+$/.test(venueId) ? Number(venueId) : null;
  const venueDetail = useVenue(venueNum ?? 0, attach === "court" && venueNum !== null);

  // ----- Người làm theo cụm của gắn kèm (AC-03.1) -----
  const assigneeVenue =
    attach === "court"
      ? venueNum
      : attach === "booking"
        ? (previewBooking?.venue.id ??
          (task?.attachment?.type === "BOOKING" && String(task.attachment.booking.id) === bookingId
            ? task.attachment.venue.id
            : null))
        : null;
  const assignees = useAssignees(assigneeVenue);
  const venueName =
    assigneeVenue === null ? null : (venues.find((v) => v.id === assigneeVenue)?.name ?? null);

  const pending = create.isPending || update.isPending;

  const handleWriteError = (error: unknown, inDialog = false) => {
    const outcome = adminWriteOutcome(error);
    switch (outcome.kind) {
      case "login":
        router.push(loginHref());
        return;
      case "forbidden":
        dirtyRef.current = false;
        onClose();
        router.refresh();
        return;
      case "stale":
        dirtyRef.current = false;
        setDeleteOpen(false);
        onClose();
        toast.error(outcome.message);
        return;
      case "inline":
        break;
    }
    if (inDialog) {
      setDeleteError(outcome.message);
      return;
    }
    // Lỗi theo trường: 400 details, 422 sân / đơn / người làm
    if (isApiError(error)) {
      const field = CODE_FIELD[error.code];
      const message = TASK_ERROR_MESSAGES[error.code];
      if (field && message) {
        form.setError(field, { message }, { shouldFocus: true });
        setBanner(null);
        return;
      }
      if (error.code === "BAD_REQUEST") {
        const fieldErrors = parseFieldErrors(error.details, FIELDS);
        if (fieldErrors.length > 0) {
          fieldErrors.forEach(({ field: f, message: m }, i) =>
            form.setError(FORM_FIELD[f], { message: m }, { shouldFocus: i === 0 }),
          );
          setBanner(null);
          return;
        }
      }
    }
    setBanner(outcome.message);
  };

  const onSubmit = (content: TaskContent) => {
    if (lockRef.current || pending) return;
    setBanner(null);
    const done = (message: string) => {
      lockRef.current = false;
      dirtyRef.current = false;
      toast.success(message);
      onClose();
    };
    const fail = (error: unknown) => {
      lockRef.current = false;
      handleWriteError(error);
    };
    if (!task) {
      lockRef.current = true;
      create.mutate(toCreateBody(content), {
        onSuccess: () => done("Đã thêm việc"),
        onError: fail,
      });
      return;
    }
    const body = toUpdateBody(contentOf(task), content, task.version);
    if (body === null) {
      dirtyRef.current = false;
      onClose();
      return;
    }
    lockRef.current = true;
    update.mutate(
      { id: task.id, body },
      { onSuccess: () => done("Đã lưu thay đổi"), onError: fail },
    );
  };

  const onDelete = () => {
    if (!task || remove.isPending) return;
    setDeleteError(null);
    remove.mutate(
      { id: task.id, version: task.version },
      {
        onSuccess: () => {
          dirtyRef.current = false;
          setDeleteOpen(false);
          toast.success("Đã xoá việc");
          onClose();
        },
        onError: (error) => handleWriteError(error, true),
      },
    );
  };

  // ----- Lựa chọn -----
  const venueOptions: SelectOption[] = venues
    .filter((v) => v.isActive || String(v.id) === initial.venueId)
    .map((v) => ({
      value: String(v.id),
      label: v.isActive ? v.name : `${v.name} (ngừng hoạt động)`,
    }));
  const courts = venueDetail.data?.courts ?? [];
  const courtOptions: SelectOption[] = courts
    .filter((c) => (c.isActive && c.venueActive) || String(c.id) === initial.courtId)
    .map((c) => ({
      value: String(c.id),
      label: c.isActive && c.venueActive ? c.name : `${c.name} (ngừng hoạt động)`,
    }));
  const dateOptions: SelectOption[] = [
    { value: NONE, label: "Không có hạn" },
    ...dueDateOptions(openedAt, initial.dueDate),
  ];
  const timeOptions: SelectOption[] = TIME_OPTIONS.map((t) => ({ value: t, label: t }));
  const assigneeList = assignees.data ?? [];
  const assigneeOptions: SelectOption[] = [
    { value: NONE, label: "Chưa giao" },
    ...assigneeList.map((a) => ({ value: String(a.id), label: a.name })),
  ];
  if (task?.assignee && !assigneeList.some((a) => a.id === task.assignee?.id)) {
    assigneeOptions.push({
      value: String(task.assignee.id),
      label: task.assignee.isActive
        ? task.assignee.name
        : `${task.assignee.name} (ngừng hoạt động)`,
    });
  }

  const titleText = task ? "Sửa công việc" : "Thêm việc";
  const counter = `${description.length}/${DESCRIPTION_MAX}`;

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
      className="flex h-full min-h-0 flex-col"
    >
      <SheetHeader className="border-b px-4 py-3 pr-14">
        <SheetTitle className="text-lg font-semibold">{titleText}</SheetTitle>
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
              {counter}
            </p>
          </div>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-medium">Gắn kèm</legend>
            <Controller
              control={form.control}
              name="attach"
              render={({ field }) => (
                <div className="flex flex-wrap gap-x-5">
                  {(
                    [
                      ["none", "Không"],
                      ["court", "Sân"],
                      ["booking", "Đơn"],
                    ] as Array<[AttachKind, string]>
                  ).map(([value, label]) => (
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

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium" id="task-due-label">
                Hạn
              </span>
              {dueDate !== "" && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 px-2 lg:h-9"
                  onClick={() => {
                    form.setValue("dueDate", "", { shouldDirty: true });
                    form.clearErrors(["dueDate", "dueTime"]);
                  }}
                >
                  Bỏ hạn
                </Button>
              )}
            </div>
            <div className="grid grid-cols-[1fr_7.5rem] items-start gap-3">
              <Controller
                control={form.control}
                name="dueDate"
                render={({ field }) => (
                  <SelectField
                    id="task-due-date"
                    label="Ngày"
                    value={field.value === "" ? NONE : field.value}
                    options={dateOptions}
                    error={errors.dueDate}
                    onChange={(v) => field.onChange(v === NONE ? "" : v)}
                    onBlur={field.onBlur}
                  />
                )}
              />
              <Controller
                control={form.control}
                name="dueTime"
                render={({ field }) => (
                  <SelectField
                    id="task-due-time"
                    label="Giờ"
                    value={field.value}
                    options={timeOptions}
                    disabled={dueDate === ""}
                    error={errors.dueTime}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Giờ chọn theo bước 15 phút, giờ Việt Nam.
            </p>
          </div>

          <Controller
            control={form.control}
            name="assigneeId"
            render={({ field }) => (
              <SelectField
                id="task-assignee"
                label="Người làm"
                value={field.value === "" ? NONE : field.value}
                options={assigneeOptions}
                error={errors.assigneeId}
                description={
                  assignees.isError
                    ? "Không tải được danh sách nhân viên"
                    : venueName
                      ? `Chỉ hiện nhân viên đang hoạt động thuộc cụm ${venueName}.`
                      : "Nhân viên đang hoạt động."
                }
                onChange={(v) => field.onChange(v === NONE ? "" : v)}
                onBlur={field.onBlur}
              />
            )}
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
            className={cn(TOUCH_TARGET, "text-red-700 hover:text-red-800 md:mr-auto")}
            disabled={pending}
            onClick={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 aria-hidden="true" />
            Xoá việc
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Xoá công việc này?"
        description="Không khôi phục được."
        confirmLabel="Xoá việc"
        destructive
        pending={remove.isPending}
        onConfirm={onDelete}
      >
        {deleteError && <FormAlert message={deleteError} />}
      </ConfirmDialog>
    </form>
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
      Đơn #{b.id} · {b.court.name} – {b.venue.name} ·{" "}
      {formatTimeRange(b.startAt, b.endAt).replace(" – ", "–")} {formatDate(b.startAt).slice(0, 5)}
      {b.status === "CANCELLED" && (
        <span className="mt-1 block font-medium text-red-800">Đơn đã bị huỷ, không gắn được</span>
      )}
    </p>
  );
}
