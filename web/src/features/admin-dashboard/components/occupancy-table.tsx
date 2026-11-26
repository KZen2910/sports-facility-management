import { formatHours, formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isLowRate, occupancyCaption } from "../format";
import type { DashboardOccupancy } from "../types";

// Bảng thay thế của biểu đồ lấp đầy (AC-03.4, ui-design "Ghi chú"): <caption>, <th scope>, số giờ
// 1 chữ số thập phân kiểu vi-VN, tỷ lệ < 30% thêm "(Vắng)". Bảng tự cuộn ngang trong khung của nó để
// trang 375px không cuộn ngang.

export function OccupancyTable({ id, occupancy }: { id: string; occupancy: DashboardOccupancy }) {
  return (
    <div id={id} className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">
          {occupancyCaption(occupancy.range, occupancy.from, occupancy.to)}
        </caption>
        <thead className="bg-muted text-neutral-600 dark:text-neutral-300">
          <tr>
            <th scope="col" className="h-10 px-3 text-left font-medium">
              Khung giờ
            </th>
            <th scope="col" className="h-10 px-3 text-right font-medium">
              Đã đặt (giờ)
            </th>
            <th scope="col" className="h-10 px-3 text-right font-medium">
              Sức chứa (giờ)
            </th>
            <th scope="col" className="h-10 px-3 text-right font-medium">
              Tỷ lệ
            </th>
          </tr>
        </thead>
        <tbody>
          {occupancy.hours.map((hour) => {
            const low = isLowRate(hour.rate);
            return (
              <tr key={hour.hour} className="border-t">
                <th scope="row" className="h-10 px-3 text-left font-medium tabular-nums">
                  {hour.label}
                </th>
                <td className="h-10 px-3 text-right tabular-nums">
                  {formatHours(hour.bookedMinutes)}
                </td>
                <td className="h-10 px-3 text-right tabular-nums">
                  {formatHours(hour.capacityMinutes)}
                </td>
                <td
                  className={cn(
                    "h-10 px-3 text-right whitespace-nowrap tabular-nums",
                    low && "text-chart-4-foreground",
                  )}
                >
                  {hour.rate === null
                    ? "Đóng cửa"
                    : `${formatInteger(hour.rate)}%${low ? " (Vắng)" : ""}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
