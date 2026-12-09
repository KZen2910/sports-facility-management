import { TriangleAlert } from "lucide-react";
import { formatInteger } from "@/lib/format";
import { summarySentence, warningLine } from "../copy";
import type { PreviewSummary as Summary } from "../types";

/** Tóm tắt kết quả xem trước (AC-02.1): một câu ghép theo phần có thật và 3 ô số. */
export function PreviewSummary({ summary }: { summary: Summary }) {
  const warning = warningLine(summary.warningCount);
  const cells = [
    { label: "Sân con thêm mới", value: summary.courtsCreated },
    { label: "Sân bị thay bảng giá", value: summary.courtsReplaced },
    { label: "Khung giá sẽ ghi", value: summary.rulesWritten },
  ];
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-muted p-4">
      <p className="text-sm font-medium">{summarySentence(summary)}</p>
      <dl className="grid grid-cols-3 gap-2">
        {cells.map((cell) => (
          <div key={cell.label} className="rounded-lg bg-background p-3">
            <dt className="text-xs text-muted-foreground">{cell.label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{formatInteger(cell.value)}</dd>
          </div>
        ))}
      </dl>
      {warning && (
        <p className="flex items-center gap-1.5 text-sm text-amber-800 dark:text-amber-200">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          {warning}
        </p>
      )}
    </div>
  );
}
