"use client";

import { CalendarPlus, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildIcs, downloadTextFile, mapsSearchUrl, type IcsEvent } from "../ics";

// Hai nút phụ của trang đặt thành công (ui-polish đợt 3, mục 7): "Thêm vào lịch" tải file .ics tạo
// ngay trong trình duyệt (Blob, không gọi máy chủ) và "Chỉ đường" mở Google Maps theo địa chỉ cụm.

type Props = {
  events: readonly IcsEvent[];
  /** Tên file không đuôi, ví dụ "dat-san-000123". */
  filename: string;
  address: string;
};

export function SuccessActions({ events, filename, address }: Props) {
  return (
    <div data-tet-narrow="" className="grid w-full grid-cols-2 gap-3">
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={events.length === 0}
        onClick={() =>
          downloadTextFile(
            `${filename}.ics`,
            buildIcs(events, new Date()),
            "text/calendar;charset=utf-8",
          )
        }
      >
        <CalendarPlus aria-hidden="true" />
        Thêm vào lịch
      </Button>
      <Button asChild variant="outline" className="h-11">
        <a href={mapsSearchUrl(address)} target="_blank" rel="noopener noreferrer">
          <Navigation aria-hidden="true" />
          Chỉ đường
          <span className="sr-only"> (mở trong tab mới)</span>
        </a>
      </Button>
    </div>
  );
}
