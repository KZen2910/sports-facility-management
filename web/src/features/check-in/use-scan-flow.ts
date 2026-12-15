"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useCheckIn } from "@/features/staff-schedule/api";
import { useCheckedInToast } from "@/features/staff-schedule/use-checked-in-toast";
import { checkInErrorOutcome } from "@/features/staff-schedule/errors";
import type { BookingStatus } from "@/features/my-bookings/types";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { formatBookingCode } from "@/lib/format";
import { verifyCheckInCode } from "./api";
import { verifyErrorMessage } from "./errors";
import { useScanFeedback } from "./feedback/use-scan-feedback";
import { scanOutcomeOfBooking, scanOutcomeOfError, type ScanOutcome } from "./scan-outcome";
import type { Announcement } from "./components/scan-announcer";
import { usedDetail } from "./components/scan-result-card";
import type { VerifiedBooking } from "./types";

// Luồng quét -> xác minh -> check-in của /staff/scan (ui-polish-2 4.4), tách khỏi giao diện: trang chỉ
// còn nối camera, thẻ kết quả và ô nhập tay vào các giá trị trả về.

export type ScanPhase =
  | { kind: "scan" }
  | { kind: "verifying" }
  | {
      kind: "result";
      booking: VerifiedBooking;
      serverTime: string;
      receivedAt: number;
      /** Trạng thái đơn LÚC XÁC MINH: quyết định valid / used / cancelled / pending (ui-polish-2 4.4). */
      verifiedStatus: BookingStatus;
      /** Số lần check-in thành công của phiên xem đơn này (null = chưa / đã hoàn tác). Chỉ tăng ở onSuccess. */
      celebration: number | null;
    }
  | { kind: "error"; outcome: ScanOutcome; message: string; code: string };

/** Câu announcer cho một kết quả xác minh 200 (mỗi lần chuyển trạng thái đúng một câu, AC-04.2). */
function announceResult(booking: VerifiedBooking, outcome: ScanOutcome): string {
  if (outcome.kind === "valid") {
    return `${outcome.title}. Đơn ${formatBookingCode(booking.id)}, ${booking.customer.name}, ${booking.court.name}, ${booking.startTime} – ${booking.endTime}`;
  }
  if (outcome.kind === "used") return `${outcome.title}. ${usedDetail(booking)}`;
  if (outcome.kind === "cancelled") return `${outcome.title}. Không check-in được`;
  return `${outcome.title}. Chưa check-in được`;
}

export function useScanFlow() {
  const router = useRouter();
  const [phase, setPhase] = useState<ScanPhase>({ kind: "scan" });
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // Bộ đếm tăng dần: mỗi câu announcer có nonce riêng, không lặp lại kể cả sau khi đặt lại về null
  const nonceRef = useRef(0);
  const { signal, unlock } = useScanFeedback();

  const verify = useMutation({ mutationFn: (code: string) => verifyCheckInCode(code) });
  // Check-in có lớp phủ lạc quan + toast "Hoàn tác" (ux-power): dùng chung với /staff
  const checkIn = useCheckIn();
  const showCheckedIn = useCheckedInToast();
  useAuthRedirect(verify.error ?? checkIn.error);

  const handleCode = (code: string) => {
    setPhase({ kind: "verifying" });
    setCheckInError(null);
    setAnnouncement(null);
    verify.mutate(code, {
      onSuccess: ({ data, meta }) => {
        const outcome = scanOutcomeOfBooking(data.status);
        setPhase({
          kind: "result",
          booking: data,
          serverTime: meta.serverTime,
          receivedAt: Date.now(),
          verifiedStatus: data.status,
          celebration: null,
        });
        nonceRef.current += 1;
        setAnnouncement({ text: announceResult(data, outcome), nonce: nonceRef.current });
        if (outcome.feedback) signal(outcome.feedback);
      },
      onError: (error) => {
        const outcome = scanOutcomeOfError(error);
        if (!outcome) return; // 401: useAuthRedirect chuyển /login
        if (outcome.kind === "forbidden") router.refresh();
        setPhase({ kind: "error", outcome, message: verifyErrorMessage(error), code });
        // Lỗi xác minh chỉ đọc qua role="alert" của thẻ lỗi
        if (outcome.feedback) signal(outcome.feedback);
      },
    });
  };

  /** Đặt lại luồng về bước quét. Bật lại camera là việc của trang (nó giữ scanner). */
  const scanAgain = () => {
    verify.reset();
    checkIn.reset();
    setCheckInError(null);
    setAnnouncement(null);
    setPhase({ kind: "scan" });
  };

  const submitCheckIn = (booking: VerifiedBooking) => {
    setCheckInError(null);
    unlock(); // bấm nút là cử chỉ người dùng: mở khoá AudioContext cho tiếng thành công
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
                  // Chỉ tăng ở đây (onSuccess của API), KHÔNG ở lớp phủ lạc quan (BR-08)
                  celebration: (current.celebration ?? 0) + 1,
                }
              : current,
          );
          signal("success");
          // Hoàn tác thành công: thẻ về "Đã xác nhận" (nếu vẫn đang xem đơn đó); không rung, không tiếng,
          // không hiệu ứng (AC-04.5)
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
                    celebration: null,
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
          signal("error");
          // Lỗi tạm thời hay đơn đã đổi (đã nhận sân, huỷ, chưa tới giờ): giữ câu trong thẻ; "Quét tiếp"
          // lấy lại trạng thái đúng.
          setCheckInError(outcome.message);
        },
      },
    );
  };

  return {
    phase,
    announcement,
    checkInError,
    /** Đang xác minh mã (khoá ô nhập tay). */
    verifying: verify.isPending,
    /** Đang gửi check-in (khoá nút Check-in). */
    checkInPending: checkIn.isPending,
    handleCode,
    scanAgain,
    submitCheckIn,
  };
}
