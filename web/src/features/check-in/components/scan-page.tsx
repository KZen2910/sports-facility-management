"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { CameraOff, ChevronLeft, Loader2, RotateCcw, ScanLine } from "lucide-react";
import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { applyPendingToOne, type PendingStatusMap } from "@/features/booking-status/pending";
import { usePendingStatus } from "@/features/booking-status/use-pending-status";
import { tourAttr } from "@/features/guided-tours/tour-attr";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { TOUCH_TARGET } from "@/lib/touch";
import { SCAN_PAGE_TITLE } from "../constants";
import { SCAN_OUTCOME_VIEW, scanOutcomeOfBooking, type ScanOutcome } from "../scan-outcome";
import type { CameraStatus } from "../scanner";
import { useCodeScanner } from "../use-code-scanner";
import { useScanFlow, type ScanPhase } from "../use-scan-flow";
import "./scan-head-tet.css";
import { FeedbackSwitches } from "./feedback-switches";
import { ManualCodeForm } from "./manual-code-form";
import { ScanAnnouncer } from "./scan-announcer";
import { ScanErrorState } from "./scan-error-state";
import { ScanResultCard } from "./scan-result-card";

// /staff/scan (design wave6 1.4): quét QR bằng camera sau, hoặc nhập mã tay; xác minh qua API rồi hiện
// thẻ đơn + nút Check-in (quét không tự check-in). Quyền thật kiểm ở API (nhân viên chỉ thấy đơn của
// cụm được gán). Camera tắt khi rời trang / ẩn tab / đã đọc được mã (useCodeScanner). Luồng xác minh và
// check-in nằm trong useScanFlow.

/** Câu hướng dẫn theo trạng thái camera (chỉ các trạng thái không quét được). */
export const CAMERA_MESSAGES: Partial<Record<CameraStatus, { title: string; hint: string }>> = {
  denied: {
    title: "Chưa cho phép dùng camera",
    hint: "Bấm biểu tượng ổ khoá cạnh thanh địa chỉ, chọn Cho phép camera rồi bấm Thử lại. Hoặc nhập mã bên dưới.",
  },
  "no-camera": {
    title: "Không tìm thấy camera",
    hint: "Thiết bị này không có camera phù hợp. Hãy nhập mã khách đọc ở ô bên dưới.",
  },
  unsupported: {
    title: "Trình duyệt không mở được camera",
    hint: "Camera chỉ dùng được trên trang HTTPS và trình duyệt mới. Hãy nhập mã khách đọc ở ô bên dưới.",
  },
  error: {
    title: "Không bật được camera",
    hint: "Có thể ứng dụng khác đang dùng camera. Đóng ứng dụng đó rồi bấm Thử lại, hoặc nhập mã bên dưới.",
  },
};

/** Loại hiển thị của thẻ kết quả: thành công khi đã có celebration VÀ trạng thái thật là CHECKED_IN. */
export function resultOutcome(phase: Extract<ScanPhase, { kind: "result" }>): ScanOutcome {
  if (phase.celebration !== null && phase.booking.status === "CHECKED_IN") {
    return { ...SCAN_OUTCOME_VIEW.success, kind: "success" };
  }
  return scanOutcomeOfBooking(phase.verifiedStatus);
}

export function ScanPage() {
  const flow = useScanFlow();
  const { phase, announcement, checkInError } = flow;
  const pendingStatus = usePendingStatus();

  const scanner = useCodeScanner({ onCode: flow.handleCode });
  const { start } = scanner;

  // Mở trang là bật camera luôn (việc chính của trang này)
  useEffect(() => {
    void start();
  }, [start]);

  const scanAgain = () => {
    flow.scanAgain();
    void scanner.start();
  };

  const scanning = phase.kind === "scan";

  return (
    <div
      data-scan-phase={phase.kind}
      className={`relative mx-auto flex w-full max-w-xl flex-1 flex-col px-4 ${PAGE_SPACING}`}
    >
      <Link
        href="/staff"
        className="inline-flex min-h-11 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground lg:min-h-0"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        Lịch sân hôm nay
      </Link>
      {/* Móc trang trí chủ đề (tet-theme, trạng thái chờ): rỗng, ẩn ngoài mùa, không nhận chuột */}
      <span aria-hidden="true" data-season-frame="scan-idle" className="hidden" />
      <PageHeader
        season
        frame="scan-head"
        title={SCAN_PAGE_TITLE}
        description="Quét mã QR trên điện thoại của khách, kiểm tra đơn rồi bấm Check-in."
      />

      <FeedbackSwitches />

      {/* Không bọc aria-live quanh cả vùng kết quả: câu đọc đi qua ScanAnnouncer (một câu mỗi lần), lỗi
          xác minh qua role="alert", check-in thành công qua toast (AC-04.2) */}
      <ScanAnnouncer announcement={announcement} />
      <div className="flex flex-col gap-4">
        {phase.kind === "verifying" && <VerifyingState />}
        {phase.kind === "result" && (
          <ResultState
            phase={phase}
            pendingStatus={pendingStatus}
            pending={flow.checkInPending}
            error={checkInError}
            onCheckIn={() => flow.submitCheckIn(phase.booking)}
            onScanAgain={scanAgain}
          />
        )}
        {phase.kind === "error" && (
          <ScanErrorState
            outcome={phase.outcome}
            message={phase.message}
            onRetry={() => flow.handleCode(phase.code)}
            onScanAgain={scanAgain}
          />
        )}
      </div>

      {/* Camera luôn có trong DOM (videoRef phải sẵn khi bật); chỉ hiện khi đang ở bước quét */}
      <section
        aria-label="Camera quét mã"
        data-tour-avoid=""
        className={scanning ? "flex flex-col gap-3" : "hidden"}
      >
        <CameraPanel scanner={scanner} visible={scanning} />
      </section>

      {(scanning || phase.kind === "error") && (
        <section
          {...tourAttr("scan-manual-code")}
          aria-labelledby="manual-title"
          className="flex flex-col gap-3 border-t pt-4"
        >
          <h2 id="manual-title" className="type-h2">
            Nhập mã tay
          </h2>
          <ManualCodeForm disabled={flow.verifying} onSubmitCode={flow.handleCode} />
        </section>
      )}
    </div>
  );
}

function CameraPanel({
  scanner,
  visible,
}: {
  scanner: ReturnType<typeof useCodeScanner>;
  /** false: chỉ giữ thẻ video (đang xem kết quả), không hiện hướng dẫn camera. */
  visible: boolean;
}) {
  const { status, videoRef, start, stop } = scanner;
  const problem = visible ? CAMERA_MESSAGES[status] : undefined;
  const live = status === "scanning" || status === "starting";
  return (
    <>
      {/* Khung ngoài của camera (video + nút "Tắt camera"): chủ đề vẽ góc hoa văn ở phía NGOÀI video (video
          có overflow-hidden). Không bật camera thì `contents`, bố cục y như trước. */}
      <div
        data-season-frame="scan-camera"
        data-live={live ? "" : undefined}
        className={live ? "relative flex flex-col gap-3" : "contents"}
      >
        <div
          className={
            live ? "relative aspect-square w-full overflow-hidden rounded-xl bg-black" : "sr-only"
          }
        >
          {/* muted + playsInline: bắt buộc để iOS Safari phát video camera không toàn màn hình */}
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Hình từ camera"
            className="size-full object-cover"
          />
          {status === "scanning" && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/80"
              />
              <p className="absolute inset-x-0 bottom-3 text-center text-sm font-medium text-white drop-shadow">
                Đưa mã QR vào khung
              </p>
            </>
          )}
          {status === "starting" && (
            <div
              role="status"
              className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Đang bật camera…
            </div>
          )}
        </div>
        {status === "scanning" && (
          <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={stop}>
            <CameraOff aria-hidden="true" />
            Tắt camera
          </Button>
        )}
      </div>

      {problem && (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center"
        >
          <CameraOff className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="font-medium">{problem.title}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{problem.hint}</p>
          {status !== "no-camera" && status !== "unsupported" && (
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => void start()}
            >
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          )}
        </div>
      )}

      {visible && status === "idle" && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center">
          <ScanLine className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="font-medium">Camera đang tắt</p>
          <Button
            type="button"
            {...tourAttr("scan-camera-start")}
            className={TOUCH_TARGET}
            onClick={() => void start()}
          >
            Bật camera
          </Button>
        </div>
      )}
    </>
  );
}

function VerifyingState() {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border p-4">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
      <span className="sr-only">Đang xác minh mã</span>
    </div>
  );
}

function ResultState({
  phase,
  pendingStatus,
  pending,
  error,
  onCheckIn,
  onScanAgain,
}: {
  phase: Extract<ScanPhase, { kind: "result" }>;
  /** Đơn đang chờ đổi trạng thái: phủ lên thẻ ngay lúc bấm (lỗi thì tự về như cũ). */
  pendingStatus: PendingStatusMap;
  pending: boolean;
  error: string | null;
  onCheckIn: () => void;
  onScanAgain: () => void;
}) {
  const serverNow = useServerNow(phase.serverTime, phase.receivedAt);
  const outcome = resultOutcome(phase);
  const scanAgainRef = useRef<HTMLButtonElement>(null);
  const checkInRef = useRef<HTMLButtonElement>(null);
  const celebrated = outcome.kind === "success" ? phase.celebration : null;

  // Có kết quả xác minh: focus vào nút hành động chính (Check-in nếu bấm được, không thì "Quét tiếp").
  // Thẻ "đang xác minh" (không có nút) vừa biến mất nên focus sẽ rơi về body. Không focus tiêu đề thẻ:
  // trình đọc sẽ đọc "Đơn #…" rồi announcer đọc lại lần nữa.
  useEffect(() => {
    const checkIn = checkInRef.current;
    (checkIn && !checkIn.disabled ? checkIn : scanAgainRef.current)?.focus();
  }, []);

  // Nút "Check-in" biến mất sau khi thành công: chuyển focus sang "Quét tiếp" (không tới tiêu đề, để
  // trình đọc không đọc "Đã check-in" ngay trước câu toast gần giống hệt; TQ-3)
  useEffect(() => {
    if (celebrated !== null) scanAgainRef.current?.focus();
  }, [celebrated]);

  return (
    <>
      <ScanResultCard
        booking={applyPendingToOne(phase.booking, pendingStatus) ?? phase.booking}
        serverNow={serverNow}
        pending={pending}
        error={error}
        onCheckIn={onCheckIn}
        outcome={outcome}
        celebration={celebrated}
        checkInRef={checkInRef}
      />
      <Button
        ref={scanAgainRef}
        type="button"
        variant="outline"
        className={`${TOUCH_TARGET} w-full`}
        onClick={onScanAgain}
      >
        <ScanLine aria-hidden="true" />
        Quét tiếp
      </Button>
    </>
  );
}
