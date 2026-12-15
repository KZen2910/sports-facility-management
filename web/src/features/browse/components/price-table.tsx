"use client";

import { useState } from "react";
import { formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  NO_PRICE_LABEL,
  PRICE_TIER_LABEL,
  priceGroupLabel,
  priceRowSpeech,
  priceTiers,
  type PriceTier,
} from "../price-groups";
import type { PublicCourt } from "../types";
import { CourtPicker } from "./court-grid";
import { useCourtSelection } from "./court-selection";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Bảng giá theo sân con đang chọn (ui-polish-2 4.1, AC-01.x): MỘT section, h2 động theo sân đang
// chọn, bộ chọn sân (khi ≥ 2 sân) nằm NGOÀI các khối bị ẩn để phím ← → không làm mất focus. Mọi sân
// đều có khối trong HTML (sân không chọn ẩn bằng `hidden`, venue-browse AC-05.1). Mỗi nhóm ngày là
// một thẻ, mỗi khung giờ là một hàng.

export const courtLabel = (court: Pick<PublicCourt, "name" | "sport">): string =>
  `${court.name} · ${court.sport.name}`;

const TIER_CLASS: Record<PriceTier, string> = {
  peak: "bg-[var(--tier-peak)] text-[var(--tier-peak-fg)]",
  value: "bg-[var(--tier-value)] text-[var(--tier-value-fg)]",
};

function CourtPrices({ court }: { court: PublicCourt }) {
  const hasAnyPrice = court.priceTable.some((group) => group.slots.length > 0);
  if (!hasAnyPrice) {
    return <p className="text-sm text-muted-foreground">Sân này chưa có bảng giá</p>;
  }
  return (
    <ul className="grid gap-3 @[34rem]:grid-cols-2 @[52rem]:grid-cols-3">
      {court.priceTable.map((group) => {
        const tiers = priceTiers(group.slots);
        return (
          <li key={group.days.join("-")} className="grid">
            <article className="flex flex-col gap-1 rounded-xl bg-muted/50 p-3">
              <h3 className="text-base font-semibold">{priceGroupLabel(group.days)}</h3>
              {group.slots.length === 0 ? (
                <p className="text-sm text-muted-foreground">{NO_PRICE_LABEL}</p>
              ) : (
                <ul>
                  {group.slots.map((slot) => {
                    const tier = tiers.get(slot.startTime);
                    return (
                      <li key={slot.startTime} className="border-b last:border-b-0">
                        <span className="sr-only">{priceRowSpeech(slot, tier)}</span>
                        <div
                          aria-hidden="true"
                          className="flex min-h-11 items-center justify-between gap-3 py-2"
                        >
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="text-sm text-foreground/80 tabular-nums sm:text-base">
                              {slot.startTime} – {slot.endTime}
                            </span>
                            {tier && (
                              <span
                                data-price-tier={tier}
                                className={cn(
                                  "rounded-sm px-1.5 text-xs font-semibold whitespace-nowrap",
                                  TIER_CLASS[tier],
                                )}
                              >
                                {PRICE_TIER_LABEL[tier]}
                              </span>
                            )}
                          </div>
                          <span className="flex items-baseline gap-1 whitespace-nowrap">
                            <span
                              data-price-amount=""
                              className="text-lg font-semibold tabular-nums"
                            >
                              {formatVnd(slot.pricePerHour)}
                            </span>
                            <span className="text-xs text-muted-foreground">/giờ</span>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}

export function PriceTable({ courts }: { courts: readonly PublicCourt[] }) {
  const { selectedId, select } = useCourtSelection();
  const shown = courts.find((c) => c.id === selectedId) ?? courts[0];
  const shownId = shown?.id;

  // Chỉ mờ dần khi ĐỔI sân (không phát khi vào trang, tránh chớp lúc tải).
  const [firstId] = useState(shownId);
  const [switched, setSwitched] = useState(false);
  if (!switched && shownId !== firstId) setSwitched(true);

  if (!shown) return null;

  return (
    <section
      id="bang-gia"
      {...tourAttr("venue-price-table")}
      data-reveal=""
      aria-labelledby="price-title"
      className="flex scroll-mt-4 flex-col gap-3"
    >
      <h2 id="price-title" className="type-h2">
        Bảng giá · {courtLabel(shown)}
      </h2>
      {courts.length >= 2 && (
        <CourtPicker
          items={courts.map((court) => ({ id: court.id, label: courtLabel(court) }))}
          selectedId={shown.id}
          onSelect={select}
          ariaLabel="Chọn sân xem bảng giá"
          size="lg"
        />
      )}
      {courts.map((court) => (
        <div
          key={court.id}
          role="group"
          aria-label={`Bảng giá ${courtLabel(court)}`}
          hidden={court.id !== shown.id}
        >
          <div
            data-season-slot="price-table"
            className={cn(
              "relative rounded-2xl border bg-card p-3 @container",
              switched && "motion-safe:animate-[page-in_200ms_ease-out]",
            )}
          >
            <CourtPrices court={court} />
          </div>
        </div>
      ))}
    </section>
  );
}
