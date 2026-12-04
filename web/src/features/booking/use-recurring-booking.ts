"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { isBrowseDate, vnToday } from "@/features/browse/dates";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { ApiError } from "@/lib/api";
import { RECURRING_PREVIEW_KEY, useCreateRecurring, useRecurringPreview } from "./api";
import type { ConfirmMode } from "./components/confirm-bar";
import { useSubmitGuard } from "./components/confirm-bar";
import {
  SERIES_LOCK_CODES,
  alreadyBookedRecurring,
  errorCode,
  isAmbiguousSubmitError,
  isAuthError,
} from "./errors";
import { toInstantRange } from "./options";
import { derivePriceState, type PriceState } from "./price-state";
import { recurringFormSchema } from "./schema";
import type {
  BookingSelection,
  CreateRecurringBody,
  RecurringPreview,
  RecurringPreviewParams,
  RecurringView,
} from "./types";
import { useSlotErrorEffects } from "./use-booking-quote";
import { SHARED_ERROR_ACTIONS, type FormActionContext } from "./use-booking-submit";

// Chế độ "Định kỳ hằng tuần" của trang đặt sân (design recurring-booking 4.2–4.4): xem trước chuỗi
// và gửi đặt chuỗi. Khách chỉ gửi được khi xem trước đã khớp đúng lựa chọn hiện tại, là dữ liệu mới
// (không đang tải lại) và không có buổi trùng; máy chủ vẫn kiểm lại mọi thứ dưới khoá.

const noop = () => undefined;

export type RecurringResult = { recurring: RecurringView; already: boolean };

const SERIES_ERROR_ACTIONS: Readonly<Record<string, (ctx: FormActionContext) => void>> = {
  ...SHARED_ERROR_ACTIONS,
  // Tải lại xem trước: thẻ Các buổi hiện câu NO_PRICE_RULE từ dữ liệu mới
  NO_PRICE_RULE: ({ queryClient }) =>
    void queryClient.invalidateQueries({ queryKey: RECURRING_PREVIEW_KEY }),
};

type Args = {
  /** false ở chế độ "Một lần": không gọi API xem trước. */
  active: boolean;
  courtId: number | null;
  date: string;
  start: string | null;
  duration: number;
  weeks: number;
  /** Đã có giờ trên URL / state nhưng lưới đang tải nên chưa kiểm được. */
  waitingForGrid: boolean;
  slug: string;
  contextCourtId: number;
  setSel: Dispatch<SetStateAction<BookingSelection>>;
  /** Giữ nguyên lựa chọn khi lưới đổi, như đặt một lần (realtime-slots 4.3). */
  setHold?: (hold: boolean) => void;
};

export function useRecurringBooking({
  active,
  courtId,
  date,
  start,
  duration,
  weeks,
  waitingForGrid,
  slug,
  contextCourtId,
  setSel,
  setHold = noop,
}: Args) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const params: RecurringPreviewParams | null =
    active && courtId !== null && start !== null
      ? { courtId, ...toInstantRange(date, start, duration), weeks }
      : null;
  const preview = useRecurringPreview(params);
  useAuthRedirect(preview.isError ? preview.error : null);
  useSlotErrorEffects(preview, {
    slug,
    date,
    contextCourtId,
    onOutOfWindow: () => setSel((s) => ({ ...s, date: vnToday(), start: null })),
  });

  // Xem trước của sân khác (vừa đổi sân) không dùng làm dữ liệu tạm
  const data: RecurringPreview | undefined =
    params && preview.data?.courtId === params.courtId ? preview.data : undefined;
  const first = data?.sessions[0];
  const matches =
    params !== null &&
    data?.weeks === params.weeks &&
    first?.startAt === params.startAt &&
    first?.endAt === params.endAt;
  const fresh = matches && !preview.isPlaceholderData && !preview.isFetching && !preview.isError;

  const derived = derivePriceState<RecurringPreview>({
    hasCourt: courtId !== null,
    start,
    waitingForGrid,
    quote: preview,
    quoteData: data,
    onRetry: () => void preview.refetch(),
  });
  let state: PriceState<RecurringPreview> = derived;
  // 401: giữ skeleton trong lúc chuyển sang /login
  if (preview.isError && isAuthError(preview.error)) state = { kind: "loading" };
  else if (derived.kind === "ready" && !matches) state = { ...derived, stale: true };

  const mutation = useCreateRecurring(slug);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [oldTotal, setOldTotal] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [result, setResult] = useState<RecurringResult | null>(null);
  const [lastBody, setLastBody] = useState<CreateRecurringBody | null>(null);

  const freshRequest: CreateRecurringBody | null =
    params && fresh && data && data.conflictCount === 0
      ? { ...params, expectedTotal: data.totalPrice }
      : null;
  // Lỗi mơ hồ: "Thử lại" gửi đúng yêu cầu cũ, kể cả khi xem trước giờ báo trùng (buổi của chính khách
  // vừa được tạo) và bỏ qua conflictCount (AC-02.5)
  const mode: ConfirmMode = isAmbiguousSubmitError(submitError)
    ? "retry"
    : oldTotal !== null
      ? "price-changed"
      : "default";
  const request = mode === "retry" && lastBody ? lastBody : freshRequest;

  const handleError = (error: unknown, body: CreateRecurringBody) => {
    if (!isAmbiguousSubmitError(error) && alreadyBookedRecurring(error) === null) setHold(false);
    if (isAuthError(error)) {
      const { pathname, search } = window.location;
      router.push(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`);
      return;
    }
    const recurring = alreadyBookedRecurring(error);
    if (recurring) {
      setResult({ recurring, already: true });
      return;
    }
    setSubmitError(error);
    const code = errorCode(error);
    // Xem trước đã được tải lại trong useCreateRecurring; nút mở lại khi có giá mới
    if (code === "PRICE_CHANGED") setOldTotal(body.expectedTotal);
    if (SERIES_LOCK_CODES.has(code ?? "")) setLimitReached(true);
    SERIES_ERROR_ACTIONS[code ?? ""]?.({ setSel, queryClient, slug, date, contextCourtId });
  };

  const submit = useSubmitGuard<CreateRecurringBody>(mutation.isPending, (body) => {
    // Lớp kiểm tra cuối ở trình duyệt (cùng quy tắc với API), như đặt một lần; "Thử lại" gửi lại đúng
    // yêu cầu cũ nên bỏ qua
    const check = recurringFormSchema().safeParse({
      courtId: body.courtId,
      date,
      start,
      duration,
      weeks: body.weeks,
    });
    if (mode !== "retry" && !check.success) {
      const fallback = isBrowseDate(date) ? "BAD_REQUEST" : "OUT_OF_BOOKING_WINDOW";
      handleError(new ApiError(422, fallback, ""), body);
      return false;
    }
    setSubmitError(null);
    setLastBody(body);
    setHold(true);
    mutation.mutate(body, {
      onSuccess: (recurring) => {
        setOldTotal(null);
        setResult({ recurring, already: false });
      },
      onError: (error) => handleError(error, body),
    });
    return true;
  });

  return {
    state,
    request,
    mode,
    submit,
    pending: mutation.isPending,
    submitError,
    oldTotal,
    limitReached,
    result,
    /** Thao tác của khách: bỏ khối báo lỗi cũ (lỗi giới hạn chuỗi thì câu và link vẫn giữ). */
    clearFeedback: () => {
      if (!limitReached) setSubmitError(null);
      setOldTotal(null);
    },
    /** "Đặt thêm sân" từ khối thành công. */
    reset: () => {
      mutation.reset();
      setResult(null);
      setSubmitError(null);
      setLastBody(null);
      setHold(false);
    },
  };
}
