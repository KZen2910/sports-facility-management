import { cn } from "@/lib/utils";

// Thanh ngang kèm tiền và % (ADR-0033; doanh thu theo cụm / môn / sân, chi phí theo danh mục). Số và
// nhãn là CHỮ thật; thanh màu chỉ để nhìn nên aria-hidden. Thanh bắt đầu từ mép trái, đầu phải bo 4px,
// chiều dài theo `percent` (0..100 so với giá trị lớn nhất hoặc tổng, do nơi gọi chọn).

export type BarListItem = {
  key: string;
  label: string;
  /** Dòng nhỏ dưới nhãn (ví dụ tên cụm của sân con, "3 sân gộp"). */
  hint?: string;
  /** Chữ giá trị đã định dạng ("3.200.000 ₫"). */
  valueText: string;
  /** Chữ phần trăm ("42%"); bỏ trống thì không hiện. */
  percentText?: string;
  /** 0..100: chiều dài thanh. */
  percent: number;
  /** "other" = nhóm "Khác" (màu trung tính). */
  tone?: "default" | "other" | "cost";
};

const TONE_CLASS: Record<NonNullable<BarListItem["tone"]>, string> = {
  default: "bg-chart-1",
  other: "bg-chart-2",
  cost: "bg-chart-4",
};

const clamp = (value: number): number =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;

export function BarList({
  items,
  className,
}: {
  items: readonly BarListItem[];
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-col gap-3", className)}>
      {items.map((item) => (
        <li key={item.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <div className="min-w-0">
              <span className="font-medium break-words">{item.label}</span>
              {item.hint && (
                <span className="block text-xs text-muted-foreground">{item.hint}</span>
              )}
            </div>
            <div className="shrink-0 text-right tabular-nums">
              <span className="font-medium">{item.valueText}</span>
              {item.percentText && (
                <span className="ml-2 text-muted-foreground">{item.percentText}</span>
              )}
            </div>
          </div>
          <div aria-hidden="true" className="h-2 w-full rounded-r bg-muted">
            <div
              className={cn("h-full rounded-r-sm", TONE_CLASS[item.tone ?? "default"])}
              style={{ width: `${clamp(item.percent)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
