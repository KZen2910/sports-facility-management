"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { availabilityKey } from "@/features/browse/api";
import { isBrowseDate, vnToday } from "@/features/browse/dates";
import { ApiError } from "@/lib/api";
import { bookingContextKey, quoteKey, quotePrefixKey, useCreateBooking } from "./api";
import {
  alreadyBookedBooking,
  errorCode,
  isAmbiguousSubmitError,
  isAuthError,
  priceChangedDetails,
} from "./errors";
import { bookingFormSchema } from "./schema";
import type { Booking, BookingSelection, CreateBookingBody, Quote } from "./types";
import type { ConfirmMode } from "./components/confirm-bar";
import { useSubmitGuard } from "./components/confirm-bar";

// Gửi đơn đặt sân và phản ứng với từng mã lỗi (design booking 4.5, bảng mã lỗi 2.3). Tách khỏi
// BookingForm (review Nên sửa 4): mỗi mã lỗi một hành động trong bảng ERROR_ACTIONS.

const noop = () => undefined;

export type BookingResult = { booking: Booking; already: boolean };

/** Khoảng giờ vừa bị trùng (409 BOOKING_CONFLICT), giữ lại để gợi ý giờ gần nhất (đợt 3, mục 8). */
export type ConflictAttempt = { courtId: number; date: string; start: string; duration: number };

/** Phần dùng chung của đặt một lần và đặt chuỗi. */
export type FormActionContext = {
  setSel: Dispatch<SetStateAction<BookingSelection>>;
  queryClient: QueryClient;
  slug: string;
  date: string;
  contextCourtId: number;
};

/** Những gì một hành động theo mã lỗi được phép đụng tới. */
type ActionContext = FormActionContext & {
  error: unknown;
  body: CreateBookingBody;
  setOldTotal: (total: string) => void;
  setLimitReached: (value: boolean) => void;
};

type ErrorAction = (ctx: ActionContext) => void;

/** Lưới đã khác ảnh chụp trên trang: bỏ giờ đã chọn (lưới được tải lại trong mutation). */
const clearStart = ({ setSel }: FormActionContext) => setSel((s) => ({ ...s, start: null }));

/** Hành động giống nhau ở đặt một lần và đặt chuỗi. */
export const SHARED_ERROR_ACTIONS: Readonly<Record<string, (ctx: FormActionContext) => void>> = {
  PAST_TIME: clearStart,
  OUTSIDE_OPENING_HOURS: clearStart,
  // vnToday() tính lại lúc này: `today` của render trước có thể đã cũ (tab mở qua nửa đêm)
  OUT_OF_BOOKING_WINDOW: ({ setSel }) => setSel((s) => ({ ...s, date: vnToday(), start: null })),
  // Chỉ tải lại lưới: lưới mới không còn sân này → sân bị ẩn khỏi danh sách, bỏ chọn sân
  COURT_UNAVAILABLE: ({ queryClient, slug, date }) =>
    void queryClient.invalidateQueries({ queryKey: availabilityKey(slug, date) }),
  NOT_FOUND: ({ queryClient, contextCourtId }) =>
    void queryClient.invalidateQueries({ queryKey: bookingContextKey(contextCourtId) }),
};

/** Mã lỗi → hành động trên form, ngoài việc hiện câu thông báo (BookingAlert). */
export const ERROR_ACTIONS: Readonly<Record<string, ErrorAction>> = {
  ...SHARED_ERROR_ACTIONS,
  BOOKING_CONFLICT: clearStart,
  PRICE_CHANGED: ({ error, body, setOldTotal, queryClient }) => {
    const details = priceChangedDetails(error);
    const range = { courtId: body.courtId, startAt: body.startAt, endAt: body.endAt };
    setOldTotal(body.expectedPrice);
    if (details) {
      queryClient.setQueryData<Quote>(quoteKey(range), (old) =>
        old ? { ...old, totalPrice: details.totalPrice, breakdown: details.breakdown } : old,
      );
    }
    void queryClient.invalidateQueries({ queryKey: quoteKey(range) });
  },
  // Tải lại báo giá: thẻ Chi phí hiện câu NO_PRICE_RULE từ báo giá mới
  NO_PRICE_RULE: ({ queryClient }) =>
    void queryClient.invalidateQueries({ queryKey: quotePrefixKey }),
  BOOKING_LIMIT_REACHED: ({ setLimitReached }) => setLimitReached(true),
};

type Args = {
  slug: string;
  date: string;
  start: string | null;
  duration: number;
  contextCourtId: number;
  setSel: Dispatch<SetStateAction<BookingSelection>>;
  /** Dữ liệu gửi đi khi báo giá đã khớp lựa chọn; null → chưa gửi được. */
  quotedRequest: CreateBookingBody | null;
  /**
   * Giữ nguyên lựa chọn khi lưới đổi (realtime-slots 4.3): true từ lúc gửi; còn true khi thành công,
   * ALREADY_BOOKED và lỗi mơ hồ (chờ "Thử lại"); false với mọi lỗi khác.
   */
  setHold?: (hold: boolean) => void;
};

export function useBookingSubmit({
  slug,
  date,
  start,
  duration,
  contextCourtId,
  setSel,
  quotedRequest,
  setHold = noop,
}: Args) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutation = useCreateBooking(slug, date);

  const [submitError, setSubmitError] = useState<unknown>(null);
  const [lastBody, setLastBody] = useState<CreateBookingBody | null>(null);
  const [oldTotal, setOldTotal] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [result, setResult] = useState<BookingResult | null>(null);
  const [conflict, setConflict] = useState<ConflictAttempt | null>(null);

  const mode: ConfirmMode = isAmbiguousSubmitError(submitError)
    ? "retry"
    : oldTotal !== null
      ? "price-changed"
      : "default";
  // Lỗi mơ hồ (máy chủ bận, mạng, phản hồi hỏng): gửi lại đúng dữ liệu cũ
  const request = mode === "retry" && lastBody ? lastBody : quotedRequest;

  const handleError = (error: unknown, body: CreateBookingBody) => {
    // Chỉ lỗi mơ hồ giữ lựa chọn (chờ "Thử lại"); ALREADY_BOOKED sang màn kết quả nên cũng giữ
    if (!isAmbiguousSubmitError(error) && alreadyBookedBooking(error) === null) setHold(false);
    if (isAuthError(error)) {
      const { pathname, search } = window.location;
      router.push(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`);
      return;
    }
    const booking = alreadyBookedBooking(error);
    if (booking) {
      setResult({ booking, already: true });
      return;
    }
    setSubmitError(error);
    // BOOKING_CONFLICT xoá giờ đã chọn khỏi form; nhớ lại khoảng giờ vừa thử để gợi ý giờ gần nhất
    if (errorCode(error) === "BOOKING_CONFLICT" && start !== null) {
      setConflict({ courtId: body.courtId, date, start, duration });
    }
    const action = ERROR_ACTIONS[errorCode(error) ?? ""];
    action?.({
      error,
      body,
      setSel,
      setOldTotal,
      setLimitReached,
      queryClient,
      slug,
      date,
      contextCourtId,
    });
  };

  const submit = useSubmitGuard<CreateBookingBody>(mutation.isPending, (body) => {
    // Lớp kiểm tra cuối ở trình duyệt (cùng quy tắc với API); máy chủ vẫn kiểm lại mọi thứ
    if (mode !== "retry") {
      const check = bookingFormSchema().safeParse({ courtId: body.courtId, date, start, duration });
      if (!check.success) {
        // Thường gặp nhất: tab mở qua nửa đêm, ngày đã chọn ra ngoài cửa sổ 14 ngày. Xử lý như khi
        // máy chủ trả OUT_OF_BOOKING_WINDOW (về hôm nay + thông báo). Không gửi request → trả
        // false để cổng mở lại.
        const fallback = isBrowseDate(date) ? "BAD_REQUEST" : "OUT_OF_BOOKING_WINDOW";
        handleError(new ApiError(422, fallback, ""), body);
        return false;
      }
    }
    setSubmitError(null);
    setConflict(null);
    setLastBody(body);
    // Cùng hàm xử lý gửi, TRƯỚC mutate: cập nhật lưới tới ngay sau đó không đổi lựa chọn (AC-02.4)
    setHold(true);
    mutation.mutate(body, {
      onSuccess: (booking) => {
        setOldTotal(null);
        setResult({ booking, already: false });
      },
      onError: (error) => handleError(error, body),
    });
    return true;
  });

  return {
    mode,
    request,
    submit,
    pending: mutation.isPending,
    submitError,
    oldTotal,
    limitReached,
    result,
    conflict,
    /** Thao tác của khách: bỏ khối báo lỗi cũ (giới hạn 10 đơn vẫn khoá nút). */
    clearFeedback: () => {
      setSubmitError(null);
      setOldTotal(null);
      setConflict(null);
    },
    /** "Đặt thêm sân" từ khối thành công. */
    reset: () => {
      mutation.reset();
      setResult(null);
      setLastBody(null);
      setConflict(null);
      setHold(false);
    },
  };
}
