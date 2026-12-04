"use client";

import { formatPricePerHour } from "@/lib/format";
import { NO_PRICE_LABEL, priceGroupLabel } from "../price-groups";
import type { PublicCourt } from "../types";
import { useCourtSelection } from "./court-selection";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Bảng giá theo sân con đang chọn (design venue-browse 4.4, AC-03.2, Q9). Render bảng của MỌI sân
// (sân không chọn ẩn bằng thuộc tính hidden) để nội dung có sẵn trong HTML (AC-05.1).

export const courtLabel = (court: Pick<PublicCourt, "name" | "sport">): string =>
  `${court.name} · ${court.sport.name}`;

export function PriceTable({ courts }: { courts: readonly PublicCourt[] }) {
  const { selectedId } = useCourtSelection();
  const shownId = courts.some((c) => c.id === selectedId) ? selectedId : courts[0]?.id;

  return (
    <>
      {courts.map((court) => (
        <section
          key={court.id}
          {...tourAttr("venue-price-table")}
          aria-labelledby={`price-title-${court.id}`}
          hidden={court.id !== shownId}
          className="flex flex-col gap-3"
        >
          <h2 id={`price-title-${court.id}`} className="type-h2">
            Bảng giá · {courtLabel(court)}
          </h2>
          <div className="grid divide-y rounded-xl border sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-y-0">
            {court.priceTable.map((group) => (
              <div key={group.days.join("-")} className="flex flex-col gap-2 p-4">
                <h3 className="text-base font-semibold">{priceGroupLabel(group.days)}</h3>
                {group.slots.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{NO_PRICE_LABEL}</p>
                ) : (
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {group.slots.map((slot) => (
                      <li
                        key={slot.startTime}
                        className="flex items-baseline justify-between gap-3"
                      >
                        <span className="text-muted-foreground tabular-nums">
                          {slot.startTime} – {slot.endTime}
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatPricePerHour(slot.pricePerHour)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
