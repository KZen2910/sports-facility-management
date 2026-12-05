"use client";

import { forwardRef, type CSSProperties } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";

// Bong bóng lời nói của bài (design 4.7): role="dialog" không modal, tên "Hướng dẫn: <bài>", mô tả
// "Bước k/n – <chữ>" (k/n có bản sr-only "Bước k trên n"). Không dùng aria-live (tránh đọc 2 lần).
// Nút ≥ 44px (min-h-11 min-w-11). Vị trí do tour-layer đặt (floating-ui).

export type BubbleResolution = "target" | "missing" | "center" | "thinking";

export type TourBubbleProps = {
  titleId: string;
  descId: string;
  tourTitle: string;
  stepId: string;
  k: number;
  n: number;
  text: string;
  resolution: BubbleResolution;
  canBack: boolean;
  canNext: boolean;
  isLast: boolean;
  /** Lời kết bài (Rái Cá vui): chỉ có nút Đóng, không đếm bước. */
  final?: boolean;
  /** Đang chờ phần tử, chưa đáng hiện (tránh nháy): ẩn hẳn khỏi màn hình và cây truy cập. */
  quiet?: boolean;
  /** Đích khuất khỏi màn hình: bong bóng neo mép, kèm mũi tên chỉ hướng. */
  edge: "above" | "below" | null;
  missingTourLabel?: string;
  onMissingTour?: () => void;
  onBack: () => void;
  onNext: () => void;
  onExit: () => void;
  style?: CSSProperties;
};

const BUTTON =
  "focus-ring inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm font-medium";

export const TourBubble = forwardRef<HTMLDivElement, TourBubbleProps>(function TourBubble(
  {
    titleId,
    descId,
    tourTitle,
    stepId,
    k,
    n,
    text,
    resolution,
    canBack,
    canNext,
    isLast,
    final = false,
    quiet = false,
    edge,
    missingTourLabel,
    onMissingTour,
    onBack,
    onNext,
    onExit,
    style,
  },
  ref,
) {
  const thinking = resolution === "thinking" || final;
  const blockedId = `${descId}-blocked`;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={descId}
      tabIndex={-1}
      data-tour-bubble=""
      data-step-id={stepId}
      data-resolution={resolution}
      style={style}
      className={cn(
        "pointer-events-auto fixed top-0 left-0 z-[60] flex w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border bg-popover p-3 text-popover-foreground shadow-xl outline-none",
        "max-sm:max-h-[40vh] max-sm:overflow-y-auto sm:w-80",
        quiet && "invisible",
      )}
    >
      <div
        data-arrow=""
        aria-hidden="true"
        className="absolute -z-10 hidden size-3 rotate-45 border-solid border-border bg-popover"
      />
      <h2 id={titleId} className="text-sm font-semibold">
        Hướng dẫn: {tourTitle}
      </h2>
      <p id={descId} className="text-sm leading-5">
        {thinking ? null : (
          <>
            <span aria-hidden="true" className="font-medium">
              Bước {k}/{n}
            </span>
            <span className="sr-only">
              Bước {k} trên {n}
            </span>
            {" – "}
          </>
        )}
        {text}
      </p>
      {edge && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          {edge === "above" ? (
            <ArrowUp className="size-4" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-4" aria-hidden="true" />
          )}
          Phần cần xem ở phía {edge === "above" ? "trên" : "dưới"}
        </p>
      )}
      {missingTourLabel && onMissingTour && (
        <button
          type="button"
          onClick={onMissingTour}
          className={cn(BUTTON, "self-start border text-primary")}
        >
          {missingTourLabel}
        </button>
      )}
      {/* Chỉ khi đang chỉ vào phần tử (không phải câu "không tìm thấy" sau href không an toàn) */}
      {!final && !thinking && !canNext && resolution === "target" && (
        <p id={blockedId} className="text-xs text-muted-foreground">
          Hãy tự bấm vào phần được chỉ để tiếp tục
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-1">
        {!thinking && canBack && (
          <button type="button" onClick={onBack} className={cn(BUTTON, "border")}>
            Quay lại
          </button>
        )}
        {!thinking && (
          <button
            type="button"
            // aria-disabled (không phải disabled) để nút vẫn nhận focus và lý do được đọc qua aria-describedby
            onClick={() => canNext && onNext()}
            aria-disabled={!canNext || undefined}
            aria-describedby={!canNext && resolution === "target" ? blockedId : undefined}
            className={cn(
              BUTTON,
              "bg-primary text-primary-foreground hover:bg-primary-hover aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
            )}
          >
            {isLast ? "Xong" : "Tiếp"}
          </button>
        )}
        <button type="button" onClick={onExit} className={cn(BUTTON, "text-muted-foreground")}>
          {final ? "Đóng" : "Thoát"}
        </button>
      </div>
    </div>
  );
});
