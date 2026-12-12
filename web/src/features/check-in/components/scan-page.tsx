"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { CameraOff, ChevronLeft, Loader2, RotateCcw, ScanLine, TriangleAlert } from "lucide-react";
import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { applyPendingToOne, type PendingStatusMap } from "@/features/booking-status/pending";
import { usePendingStatus } from "@/features/booking-status/use-pending-status";
import { useCheckIn } from "@/features/staff-schedule/api";
import { useCheckedInToast } from "@/features/staff-schedule/use-checked-in-toast";
import { checkInErrorOutcome, isForbidden } from "@/features/staff-schedule/errors";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { TOUCH_TARGET } from "@/lib/touch";
import { verifyCheckInCode } from "../api";
import { isFinalCodeError, verifyErrorMessage } from "../errors";
import type { CameraStatus } from "../scanner";
import type { VerifiedBooking } from "../types";
import { useCodeScanner } from "../use-code-scanner";
import { ManualCodeForm } from "./manual-code-form";
import { ScanResultCard } from "./scan-result-card";

// /staff/scan (design wave6 1.4): quét QR bằng camera sau, hoặc nhập mã tay; xác minh qua API rồi hiện
// thẻ đơn + nút Check-in (quét không tự check-in). Quyền thật kiểm ở API (nhân viên chỉ thấy đơn của
// cụm được gán). Camera tắt khi rời trang / ẩn tab / đã đọc được mã (useCodeScanner).

import { SCAN_PAGE_TITLE } from "../constants";
import { tourAttr } from "@/features/guided-tours/tour-attr";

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

type Phase =
  | { kind: "scan" }
  | { kind: "verifying" }
  | { kind: "result"; booking: VerifiedBooking; serverTime: string; receivedAt: number }
  | { kind: "error"; message: string; final: boolean; code: string };

export function ScanPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "scan" });
  const [checkInError, setCheckInError] = useState<string | null>(null);

  const verify = useMutation({ mutationFn: (code: string) => verifyCheckInCode(code) });
  // Check-in có lớp phủ lạc quan + toast "Hoàn tác" (ux-power): dùng chung với /staff
  const checkIn = useCheckIn();
  const showCheckedIn = useCheckedInToast();
  const pendingStatus = usePendingStatus();
  useAuthRedirect(verify.error ?? checkIn.error);

  const handleCode = (code: string) => {
    setPhase({ kind: "verifying" });
    setCheckInError(null);
    verify.mutate(code, {
      onSuccess: ({ data, meta }) =>
        setPhase({
          kind: "result",
          booking: data,
          serverTime: meta.serverTime,
          receivedAt: Date.now(),
        }),
      onError: (error) => {
        if (checkInErrorOutcome(error).kind === "login") return; // useAuthRedirect chuyển trang
        if (isForbidden(error)) router.refresh();
        setPhase({
          kind: "error",
          message: verifyErrorMessage(error),
          final: isFinalCodeError(error),
          code,
        });
      },
    });
  };

  const scanner = useCodeScanner({ onCode: handleCode });
  const { start } = scanner;

  // Mở trang là bật camera luôn (việc chính của trang này)
  useEffect(() => {
    void start();
  }, [start]);

  const scanAgain = () => {
    verify.reset();
    checkIn.reset();
    setCheckInError(null);
    setPhase({ kind: "scan" });
    void scanner.start();
  };

  const submitCheckIn = (booking: VerifiedBooking) => {
    setCheckInError(null);
    checkIn.mutate(
      { bookingId: booking.id },
      {
        onSuccess: (response) => {
          const { data } = response;
          // Giữ court / venue của kết quả xác minh, lấy trạng thái mới từ check-in
          setPhase((current) =>
            current.kind === "result"
              ? {
                  ...current,
                  booking: { ...booking, ...data, court: booking.court, venue: booking.venue },
                }
              : current,
          );
          // Hoàn tác thành công: thẻ về "Đã xác nhận" (nếu vẫn đang xem đơn đó)
          showCheckedIn(response, (undone) =>
            setPhase((current) =>
              current.kind === "result" && current.booking.id === undone.id
                ? {
                    ...current,
                    booking: {
                      ...current.booking,
                      ...undone,
                      court: current.booking.court,
                      venue: current.booking.venue,
                    },
                  }
                : current,
            ),
          );
        },
        onError: (error) => {
          const outcome = checkInErrorOutcome(error);
          if (outcome.kind === "login") return;
          if (outcome.kind === "forbidden") {
            router.refresh();
            return;
          }
          // Lỗi tạm thời hay đơn đã đổi (đã nhận sân, huỷ, chưa tới giờ): giữ câu trong thẻ; "Quét tiếp"
          // lấy lại trạng thái đúng.
          setCheckInError(outcome.message);
        },
      },
    );
  };

  const scanning = phase.kind === "scan";

  return (
    <div className={`mx-auto flex w-full max-w-xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <Link
        href="/staff"
        className="inline-flex min-h-11 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground lg:min-h-0"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        Lịch sân hôm nay
      </Link>
      <PageHeader
        season
        title={SCAN_PAGE_TITLE}
        description="Quét mã QR trên điện thoại của khách, kiểm tra đơn rồi bấm Check-in."
      />

      <div aria-live="polite" className="flex flex-col gap-4">
        {phase.kind === "verifying" && <VerifyingState />}
        {phase.kind === "result" && (
          <ResultState
            phase={phase}
            pendingStatus={pendingStatus}
            pending={checkIn.isPending}
            error={checkInError}
            onCheckIn={() => submitCheckIn(phase.booking)}
            onScanAgain={scanAgain}
          />
        )}
        {phase.kind === "error" && (
          <ErrorState
            message={phase.message}
            final={phase.final}
            onRetry={() => handleCode(phase.code)}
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
          <ManualCodeForm disabled={verify.isPending} onSubmitCode={handleCode} />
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
  return (
    <>
      <div
        className={
          status === "scanning" || status === "starting"
            ? "relative aspect-square w-full overflow-hidden rounded-xl bg-black"
            : "sr-only"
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
  phase: Extract<Phase, { kind: "result" }>;
  /** Đơn đang chờ đổi trạng thái: phủ lên thẻ ngay lúc bấm (lỗi thì tự về như cũ). */
  pendingStatus: PendingStatusMap;
  pending: boolean;
  error: string | null;
  onCheckIn: () => void;
  onScanAgain: () => void;
}) {
  const serverNow = useServerNow(phase.serverTime, phase.receivedAt);
  return (
    <>
      <ScanResultCard
        booking={applyPendingToOne(phase.booking, pendingStatus) ?? phase.booking}
        serverNow={serverNow}
        pending={pending}
        error={error}
        onCheckIn={onCheckIn}
      />
      <Button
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

function ErrorState({
  message,
  final,
  onRetry,
  onScanAgain,
}: {
  message: string;
  final: boolean;
  onRetry: () => void;
  onScanAgain: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center"
    >
      <TriangleAlert className="size-8 text-destructive" aria-hidden="true" />
      <p className="max-w-sm text-sm">{message}</p>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        {!final && (
          <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={onRetry}>
            <RotateCcw aria-hidden="true" />
            Thử lại
          </Button>
        )}
        <Button type="button" className={TOUCH_TARGET} onClick={onScanAgain}>
          <ScanLine aria-hidden="true" />
          Quét mã khác
        </Button>
      </div>
    </div>
  );
}
