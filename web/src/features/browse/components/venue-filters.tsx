"use client";

import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { SlidersHorizontal } from "lucide-react";
import { SelectField } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { filterSchema } from "../filter-schema";
import {
  ANY,
  PRICE_OPTIONS,
  activeFilterCount,
  fromFilterValues,
  priceOptionLabel,
  toFilterValues,
  venuesHref,
  type FilterValues,
  type VenueSearch,
} from "../search-params";
import type { PublicSport } from "../types";
import { useToday } from "../use-today";
import { dateOptions, sportOptions, timeOptions } from "./search-form";
import { SearchLink, useSearchTransition } from "./search-transition";

// Bộ lọc /venues (design venue-browse 4.3). Mobile: nút "Bộ lọc (n)" mở Sheet từ dưới; ≥ 1024px: cột
// trái. Vẫn là <form method="get" action="/venues"> để chạy khi chưa có JS (ô chọn gửi "all" thì
// parseVenueSearch tự bỏ). Có JS: "Lọc" → điều hướng trong transition (skeleton kết quả), về trang 1.

type Props = { search: VenueSearch; sports: readonly PublicSport[] };

const priceOptions = [
  { value: ANY, label: "Tất cả" },
  ...PRICE_OPTIONS.map((price) => ({ value: String(price), label: priceOptionLabel(price) })),
];

function FilterForm({
  search,
  sports,
  idPrefix,
  onApplied,
}: Props & { idPrefix: string; onApplied?: () => void }) {
  const { navigate } = useSearchTransition();
  const today = useToday();
  const form = useForm<FilterValues>({
    resolver: zodResolver(filterSchema),
    defaultValues: toFilterValues(search),
  });
  const { errors } = form.formState;
  const noDate = useWatch({ control: form.control, name: "date" }) === ANY;
  const id = (name: string) => `${idPrefix}-${name}`;

  const onSubmit = (values: FilterValues) => {
    navigate(venuesHref(fromFilterValues(values)));
    onApplied?.();
  };

  return (
    <form
      method="get"
      action="/venues"
      role="search"
      aria-label="Lọc cụm sân"
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-4"
    >
      <Field data-invalid={!!errors.q}>
        <FieldLabel htmlFor={id("q")}>Tên hoặc địa chỉ</FieldLabel>
        <Input
          id={id("q")}
          type="search"
          placeholder="Ví dụ: Sao Mai, Quận 1"
          className={TOUCH_TARGET}
          aria-invalid={!!errors.q}
          aria-describedby={errors.q ? `${id("q")}-error` : undefined}
          {...form.register("q")}
        />
        <FieldError id={`${id("q")}-error`} errors={[errors.q]} />
      </Field>
      <Controller
        control={form.control}
        name="sport"
        render={({ field }) => (
          <SelectField
            id={id("sport")}
            label="Môn"
            name="sport"
            value={field.value}
            onChange={field.onChange}
            options={sportOptions(sports)}
          />
        )}
      />
      <Controller
        control={form.control}
        name="maxPrice"
        render={({ field }) => (
          <SelectField
            id={id("price")}
            label="Giá"
            name="maxPrice"
            value={field.value}
            onChange={field.onChange}
            options={priceOptions}
          />
        )}
      />
      <Controller
        control={form.control}
        name="date"
        render={({ field }) => (
          <SelectField
            id={id("date")}
            label="Ngày"
            name="date"
            value={field.value}
            onChange={(value) => {
              field.onChange(value);
              if (value === ANY) form.setValue("time", ANY);
            }}
            options={[{ value: ANY, label: "Ngày bất kỳ" }, ...dateOptions(today)]}
          />
        )}
      />
      <Controller
        control={form.control}
        name="time"
        render={({ field }) => (
          <SelectField
            id={id("time")}
            label="Giờ"
            name="time"
            value={field.value}
            onChange={field.onChange}
            options={timeOptions("Giờ bất kỳ")}
            disabled={noDate}
            description={noDate ? "Chọn ngày để lọc theo giờ" : undefined}
          />
        )}
      />
      <div className="flex flex-col gap-2 pt-1">
        <Button type="submit" className={cn(TOUCH_TARGET, "w-full")}>
          Lọc
        </Button>
        <Button asChild variant="ghost" className={cn(TOUCH_TARGET, "w-full")}>
          <SearchLink href="/venues" onClick={onApplied}>
            Xoá bộ lọc
          </SearchLink>
        </Button>
      </div>
    </form>
  );
}

export function VenueFilters({ search, sports }: Props) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(search);
  return (
    <>
      {/* Tắt JavaScript (BUG-02): Sheet không mở được → ẩn nút, hiện form cột trái ở mọi cỡ màn hình */}
      <noscript>
        <style>
          {
            "[data-filter-sheet]{display:none!important}[data-filter-aside]{display:block!important}"
          }
        </style>
      </noscript>
      <div className="lg:hidden" data-filter-sheet>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" className={cn(TOUCH_TARGET, "w-full")}>
              <SlidersHorizontal aria-hidden="true" />
              {count > 0 ? `Bộ lọc (${count})` : "Bộ lọc"}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-xl">
            <SheetHeader>
              <SheetTitle>Bộ lọc</SheetTitle>
              <SheetDescription>Lọc cụm sân theo tên, môn, giá và giờ còn trống.</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">
              <FilterForm
                search={search}
                sports={sports}
                idPrefix="sheet-filter"
                onApplied={() => setOpen(false)}
              />
            </div>
          </SheetContent>
        </Sheet>
      </div>
      <aside aria-label="Bộ lọc" className="hidden lg:block" data-filter-aside>
        <div data-season-slot="filters" className="sticky top-4 rounded-xl border p-4">
          <FilterForm search={search} sports={sports} idPrefix="filter" />
        </div>
      </aside>
    </>
  );
}
