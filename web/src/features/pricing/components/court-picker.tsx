"use client";

import { SelectField, type SelectOption } from "@/components/form/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { sortByName } from "../nav";
import { tourAttr } from "@/features/guided-tours/tour-attr";

type Item = { id: number; name: string; isActive: boolean };

type CourtPickerProps = {
  venues: readonly Item[];
  venueId: number | undefined;
  onVenueChange: (id: number) => void;
  /** undefined khi chi tiết cụm đang tải → ô sân con hiện skeleton. */
  courts: readonly Item[] | undefined;
  courtId: number | undefined;
  onCourtChange: (id: number) => void;
};

const toOptions = (items: readonly Item[]): SelectOption[] =>
  sortByName(items).map((i) => ({
    value: String(i.id),
    label: i.isActive ? i.name : `${i.name} · Ngừng hoạt động`,
  }));

/**
 * Chọn cụm sân + sân con (design 4, AC-01.4): mục đang ngừng vẫn chọn được, có nhãn
 * "Ngừng hoạt động". Giá trị nằm trên URL (trang cha ghi bằng router.replace).
 */
export function CourtPicker({
  venues,
  venueId,
  onVenueChange,
  courts,
  courtId,
  onCourtChange,
}: CourtPickerProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div {...tourAttr("pricing-venue-select")}>
        <SelectField
          id="pricing-venue"
          label="Cụm sân"
          value={venueId === undefined ? "" : String(venueId)}
          onChange={(v) => onVenueChange(Number(v))}
          options={toOptions(venues)}
          placeholder="Chọn cụm sân"
        />
      </div>
      {courts === undefined ? (
        <div className="flex flex-col gap-2" role="status">
          <span className="sr-only">Đang tải danh sách sân con</span>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-11 w-full lg:h-9" />
        </div>
      ) : (
        <div {...tourAttr("pricing-court-select")}>
          <SelectField
            id="pricing-court"
            label="Sân con"
            value={courtId === undefined ? "" : String(courtId)}
            onChange={(v) => onCourtChange(Number(v))}
            options={toOptions(courts)}
            placeholder="Chọn sân con"
            disabled={courts.length === 0}
          />
        </div>
      )}
    </div>
  );
}
