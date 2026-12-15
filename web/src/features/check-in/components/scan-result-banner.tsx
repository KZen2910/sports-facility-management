import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SCAN_TONE_CLASS, type ScanOutcome } from "../scan-outcome";

// Dải đầu thẻ theo tông (ui-polish-2 4.4): viền trái 4px + nền nhạt + biểu tượng + tiêu đề. Có chữ và
// biểu tượng riêng cho từng loại nên không chỉ dựa vào màu (WCAG 1.4.1). Màu cố định, không theo mùa.

export function ScanResultBanner({
  outcome,
  detail,
}: {
  outcome: Pick<ScanOutcome, "title" | "tone" | "Icon" | "kind">;
  /** Dòng phụ dưới tiêu đề (vd "Đơn này đã check-in lúc 17:46"). */
  detail?: ReactNode;
}) {
  const tone = SCAN_TONE_CLASS[outcome.tone];
  const { Icon } = outcome;
  return (
    <div
      data-scan-kind={outcome.kind}
      data-scan-tone={outcome.tone}
      className={cn("flex items-center gap-3 border-l-4 px-4 py-3", tone.banner)}
    >
      <Icon className={cn("size-6 shrink-0", tone.icon)} aria-hidden="true" />
      <div className="min-w-0">
        <p className={cn("text-base leading-6 font-semibold", tone.title)}>{outcome.title}</p>
        {detail && <p className={cn("text-sm break-words", tone.title)}>{detail}</p>}
      </div>
    </div>
  );
}
