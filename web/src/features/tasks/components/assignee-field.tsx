"use client";

import { Controller, type UseFormReturn } from "react-hook-form";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import type { TaskContent, TaskFormValues } from "@/lib/validation/tasks";
import { useAssignees } from "../api";
import type { TaskView } from "../types";
import type { VenueOption } from "./board-toolbar";

// Ô "Người làm" của sheet (design 4.1, AC-03.1): nhân viên đang hoạt động của cụm gắn kèm (không gắn →
// mọi nhân viên) + "Chưa giao"; người đang làm đã ngừng / khác cụm vẫn hiện để giữ giá trị.

const NONE = "none";

type Props = {
  form: UseFormReturn<TaskFormValues, unknown, TaskContent>;
  task: TaskView | null;
  /** Cụm của gắn kèm (null = mọi cụm). */
  venueId: number | null;
  venues: readonly VenueOption[];
};

export function AssigneeField({ form, task, venueId, venues }: Props) {
  const assignees = useAssignees(venueId);
  const venueName = venueId === null ? null : (venues.find((v) => v.id === venueId)?.name ?? null);
  const list = assignees.data ?? [];
  const options: SelectOption[] = [
    { value: NONE, label: "Chưa giao" },
    ...list.map((a) => ({ value: String(a.id), label: a.name })),
  ];
  const current = task?.assignee;
  if (current && !list.some((a) => a.id === current.id)) {
    options.push({
      value: String(current.id),
      label: current.isActive ? current.name : `${current.name} (ngừng hoạt động)`,
    });
  }

  return (
    <Controller
      control={form.control}
      name="assigneeId"
      render={({ field }) => (
        <SelectField
          id="task-assignee"
          label="Người làm"
          value={field.value === "" ? NONE : field.value}
          options={options}
          error={form.formState.errors.assigneeId}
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
  );
}
