"use client";

import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { Search } from "lucide-react";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { addDays, dateOptionLabel, MAX_DAYS_AHEAD } from "../dates";
import {
  ANY,
  TIME_OPTIONS,
  fromFilterValues,
  venuesHref,
  type FilterValues,
} from "../search-params";
import type { PublicSport } from "../types";
import { useToday } from "../use-today";

// Ô tìm sân trang chủ (design venue-browse 4.2, Figma SearchForm): Môn, Ngày (14 mục, không dùng
// <input type="date"> vì trình duyệt tiếng Anh hiện MM/dd/yyyy), Giờ (05:00–23:00, TL-8).
// "Tìm sân" → /venues?… (AC-01.2). Ngày mặc định "Hôm nay" tính ở trình duyệt.
// Không dùng zodResolver: form chỉ có 3 ô chọn trong danh sách cố định (không có ô gõ chữ) nên không
// có gì để kiểm; bỏ Zod khỏi JS của trang chủ (~47 KB nén) giúp Lighthouse Mobile (BUG-03). Bộ lọc
// /venues có ô từ khoá nên vẫn dùng filterSchema.

export const sportOptions = (sports: readonly PublicSport[]): SelectOption[] => [
  { value: ANY, label: "Tất cả môn" },
  ...sports.map((sport) => ({ value: String(sport.id), label: sport.name })),
];

export const dateOptions = (today: string): SelectOption[] =>
  Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => {
    const date = addDays(today, i);
    return { value: date, label: dateOptionLabel(date, today) };
  });

export const timeOptions = (anyLabel: string): SelectOption[] => [
  { value: ANY, label: anyLabel },
  ...TIME_OPTIONS.map((time) => ({ value: time, label: time })),
];

export function SearchForm({ sports }: { sports: readonly PublicSport[] }) {
  const router = useRouter();
  const today = useToday();
  // date "" = hôm nay (tính lại theo trình duyệt mỗi lần hiển thị)
  const form = useForm<FilterValues>({
    defaultValues: { q: "", sport: ANY, maxPrice: ANY, date: "", time: ANY },
  });

  const onSubmit = (values: FilterValues) => {
    const search = fromFilterValues({ ...values, date: values.date || today });
    router.push(venuesHref(search));
  };

  return (
    <form
      method="get"
      action="/venues"
      role="search"
      aria-label="Tìm sân"
      onSubmit={form.handleSubmit(onSubmit)}
      className="grid gap-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5 lg:grid-cols-[1fr_1fr_1fr_160px] lg:items-end"
    >
      <Controller
        control={form.control}
        name="sport"
        render={({ field }) => (
          <SelectField
            id="search-sport"
            label="Môn"
            name="sport"
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            options={sportOptions(sports)}
          />
        )}
      />
      <Controller
        control={form.control}
        name="date"
        render={({ field }) => (
          <SelectField
            id="search-date"
            label="Ngày"
            name="date"
            value={field.value || today}
            onChange={field.onChange}
            onBlur={field.onBlur}
            options={dateOptions(today)}
          />
        )}
      />
      <Controller
        control={form.control}
        name="time"
        render={({ field }) => (
          <SelectField
            id="search-time"
            label="Giờ"
            name="time"
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            options={timeOptions("Giờ bất kỳ")}
          />
        )}
      />
      <Button type="submit" className={cn(TOUCH_TARGET, "w-full lg:h-9")}>
        <Search aria-hidden="true" />
        Tìm sân
      </Button>
    </form>
  );
}
