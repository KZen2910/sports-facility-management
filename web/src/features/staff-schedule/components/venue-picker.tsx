"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import type { StaffVenue } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Chọn cụm (design 4.1, AC-02.1): ≥ 2 cụm → <select> gốc có label "Cụm sân" (cao 44px), cụm ngừng
// ghi "(Ngừng hoạt động)"; đúng 1 cụm → chỉ hiện tên.

export const venueOptionLabel = (venue: StaffVenue): string =>
  venue.isActive ? venue.name : `${venue.name} (Ngừng hoạt động)`;

type Props = {
  venues: readonly StaffVenue[];
  current: StaffVenue;
  onChange: (slug: string) => void;
};

export function VenuePicker({ venues, current, onChange }: Props) {
  const id = useId();
  if (venues.length <= 1) {
    return (
      <p {...tourAttr("staff-venue-picker")} className="text-sm">
        <span className="text-muted-foreground">Cụm sân: </span>
        <span className="font-medium">{venueOptionLabel(current)}</span>
      </p>
    );
  }
  return (
    <div {...tourAttr("staff-venue-picker")} className="flex w-full flex-col gap-1.5 sm:max-w-sm">
      <label htmlFor={id} className="text-sm font-medium">
        Cụm sân
      </label>
      <select
        id={id}
        value={current.slug}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm",
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        )}
      >
        {venues.map((venue) => (
          <option key={venue.slug} value={venue.slug}>
            {venueOptionLabel(venue)}
          </option>
        ))}
      </select>
    </div>
  );
}
