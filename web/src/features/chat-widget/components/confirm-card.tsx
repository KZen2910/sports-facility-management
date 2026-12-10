"use client";

import { useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { QueryClientContext } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { formatBookingCode, formatDate, formatTimeRange, formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { confirmCard, dismissCard } from "../answers/ai-client";
import type { CardView } from "../answers/ai-types";
import { CARD_EXPIRED_MESSAGE, cardOutcome, closedMessage } from "../answers/card-errors";
import { isExpiredAt, toCardView } from "../answers/card-state";

// Thẻ xác nhận đặt / huỷ do trợ lý đề xuất (ai-assistant design 5, AC-04, AC-05). Đây là chỗ DUY NHẤT
// trong widget ghi dữ liệu, và chỉ khi khách bấm nút: gọi /api/ai/proposals/:id/confirm (máy chủ gọi lại
// đúng service đặt / huỷ có sẵn). Không có nút "Hoàn tác" ở đây (TQ-3).

/** Khoá query "Đơn của tôi" (features/my-bookings/api.ts MY_BOOKINGS_KEY; test tĩnh canh hai nơi giống nhau). */
export const MY_BOOKINGS_QUERY_KEY = ["my-bookings"] as const;

const MAX_TIMER_MS = 2_147_483_647;

const BUTTON =
  "focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium aria-disabled:opacity-60";
const PRIMARY = `${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`;
const SECONDARY = `${BUTTON} border border-input bg-background text-foreground hover:bg-muted`;

type Props = {
  card: CardView;
  onChange: (card: CardView) => void;
  /** Điện thoại: đóng khung khi bấm "Xem đơn" để thấy trang. */
  onNavigate?: () => void;
};

export function ConfirmCard({ card, onChange, onNavigate }: Props) {
  // Có QueryClientProvider thì làm mới "Đơn của tôi" sau khi xác nhận (không bắt buộc, widget vẫn chạy)
  const queryClient = useContext(QueryClientContext);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const busyRef = useRef(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const focusAfter = useRef(false);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });

  const isBook = card.kind === "BOOK";
  const pending = card.status === "PENDING";

  // Hết hạn khi now >= expiresAt: khoá nút đúng mốc, kể cả khi thẻ đang mở sẵn
  useEffect(() => {
    if (card.status !== "PENDING") return;
    const expire = () => {
      if (!busyRef.current) change.current({ ...card, status: "EXPIRED" });
    };
    const left = Date.parse(card.expiresAt) - Date.now();
    if (left <= 0) {
      expire();
      return;
    }
    const timer = setTimeout(expire, Math.min(left, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [card]);

  // Nút vừa biến mất (xong / hết hạn / đóng): đưa focus về dòng trạng thái để người dùng bàn phím không mất chỗ
  useEffect(() => {
    if (focusAfter.current && !pending) {
      statusRef.current?.focus();
      focusAfter.current = false;
    }
  }, [pending]);

  const confirm = async () => {
    if (busyRef.current || card.status !== "PENDING") return;
    if (isExpiredAt(card, Date.now())) {
      change.current({ ...card, status: "EXPIRED" });
      focusAfter.current = true;
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setNote(null);
    try {
      const result = await confirmCard(card.id);
      change.current(toCardView(result.card));
      focusAfter.current = true;
      void queryClient?.invalidateQueries({ queryKey: MY_BOOKINGS_QUERY_KEY });
    } catch (error) {
      const outcome = cardOutcome(error);
      if (outcome.kind === "expired") {
        change.current({ ...card, status: "EXPIRED" });
        focusAfter.current = true;
      } else if (outcome.kind === "closed") {
        change.current({ ...card, status: "CLOSED", closedCode: outcome.code });
        focusAfter.current = true;
      } else if (outcome.kind === "repriced") {
        change.current(toCardView(outcome.card));
        setNote(outcome.message);
      } else if (outcome.kind === "retry") {
        setNote(outcome.message);
      }
      // busy: một cú bấm khác đang xử lý, không hiện gì
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const dismiss = () => {
    if (busyRef.current || card.status !== "PENDING") return;
    change.current({ ...card, status: "DISMISSED" });
    focusAfter.current = true;
    // Best effort: lỗi mạng cũng không sao, đề xuất tự hết hạn sau 10 phút
    dismissCard(card.id).catch(() => undefined);
  };

  const title = isBook ? "Đề xuất đặt sân" : "Đề xuất huỷ đơn";
  let status: string | null = null;
  if (busy) status = "Đang xử lý…";
  else if (card.status === "DONE") {
    status = isBook ? "Đã đặt" : "Đã huỷ";
  } else if (card.status === "EXPIRED") status = CARD_EXPIRED_MESSAGE;
  else if (card.status === "DISMISSED") {
    status = isBook ? "Đã bỏ qua đề xuất này" : "Đơn được giữ nguyên";
  } else if (card.status === "CLOSED") status = closedMessage(card.closedCode);
  else if (note) status = note;

  const failed = card.status === "CLOSED";
  const showOrders =
    (card.status === "DONE" && isBook) || (failed && card.closedCode === "ALREADY_BOOKED");

  return (
    <div
      role="group"
      aria-label={title}
      aria-busy={busy || undefined}
      className="mt-2 w-full max-w-sm rounded-2xl border bg-card p-3 text-sm text-card-foreground"
    >
      <p className="font-semibold">{title}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Cụm sân</dt>
        <dd className="min-w-0 break-words">{card.venue.name}</dd>
        <dt className="text-muted-foreground">Sân</dt>
        <dd className="min-w-0 break-words">
          {card.court.name} · {card.court.sport}
        </dd>
        <dt className="text-muted-foreground">Ngày</dt>
        <dd>{formatDate(card.startAt)}</dd>
        <dt className="text-muted-foreground">Giờ</dt>
        <dd>{formatTimeRange(card.startAt, card.endAt)}</dd>
        <dt className="text-muted-foreground">Giá</dt>
        <dd className="font-medium">{formatVnd(card.totalPrice)}</dd>
      </dl>

      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={cn(
          "mt-2 min-h-5 text-sm outline-none",
          failed || card.status === "EXPIRED" || (pending && note)
            ? "text-destructive"
            : "text-foreground",
        )}
      >
        {card.status === "DONE" ? (
          <CheckCircle2 className="mr-1 inline size-4 align-text-bottom" aria-hidden="true" />
        ) : null}
        {status}
        {card.status === "DONE" && card.bookingId !== null && !busy ? (
          <span className="ml-1 text-muted-foreground">{formatBookingCode(card.bookingId)}</span>
        ) : null}
      </p>

      {pending ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void confirm()}
            aria-disabled={busy || undefined}
            className={PRIMARY}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {isBook ? "Xác nhận đặt" : "Xác nhận huỷ"}
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-disabled={busy || undefined}
            className={SECONDARY}
          >
            {isBook ? "Bỏ qua" : "Giữ đơn"}
          </button>
        </div>
      ) : null}
      {showOrders ? (
        <Link
          href="/account/bookings"
          prefetch={false}
          onClick={onNavigate}
          className={cn(PRIMARY, "mt-2")}
        >
          Xem đơn
        </Link>
      ) : null}
    </div>
  );
}
