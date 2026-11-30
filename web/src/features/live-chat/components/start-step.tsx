"use client";

import { useId, useState } from "react";
import { Check, MapPin } from "lucide-react";
import { isApiError } from "@/lib/api";
import { createConversation } from "../api";
import { newClientMsgId } from "../client-id";
import { chatErrorMessage } from "../errors";
import { DEMO_NOTICE_TEXT, SUMMARY_LABEL, dutyLine } from "../labels";
import type { ChatMessage, Conversation, StartData } from "../types";
import type { SendOutcome } from "../use-thread";
import { Composer } from "./composer";

// Bước bắt đầu (AC-02.1–02.6, BR-03, BR-04): cụm chọn sẵn theo gợi ý của máy chủ, đổi cụm được, xem
// trước và bỏ chọn phần "Đã hỏi Rái Cá", gửi tin đầu để tạo cuộc. Ngoài giờ trực vẫn gửi được ("Để lại
// lời nhắn"). Giờ trực do MÁY CHỦ tính (`onDuty`).

type Props = {
  data: StartData;
  /** Tối đa 5 câu người dùng đã hỏi Rái Cá, mới nhất cuối (có thể rỗng). */
  summary: readonly string[];
  onCreated: (conversation: Conversation, messages: ChatMessage[]) => void;
  /** 409 CHAT_ALREADY_OPEN: tab khác vừa tạo cuộc, mở cuộc đó (AC-02.4). */
  onOpenExisting: (conversationId: number) => void;
  /** Danh sách cụm đã cũ (cụm vừa ngừng hoạt động): tải lại. */
  onStale: () => void;
};

export function StartStep({ data, summary, onCreated, onOpenExisting, onStale }: Props) {
  const [venueId, setVenueId] = useState<number | null>(data.suggestedVenueId);
  const [choosing, setChoosing] = useState(data.suggestedVenueId === null);
  const [includeSummary, setIncludeSummary] = useState(true);
  const checkboxId = useId();
  const venue = data.venues.find((v) => v.id === venueId) ?? null;

  const send = async (text: string): Promise<SendOutcome> => {
    if (!venue) return { ok: false, kept: false, message: "Vui lòng chọn cụm sân", closed: false };
    try {
      const result = await createConversation({
        venueId: venue.id,
        text,
        clientMsgId: newClientMsgId(),
        ...(includeSummary && summary.length > 0 ? { summary: [...summary] } : {}),
      });
      onCreated(result.conversation, result.messages);
      return { ok: true };
    } catch (error) {
      if (isApiError(error) && error.code === "CHAT_ALREADY_OPEN") {
        const existing = (error.details as { conversationId?: unknown } | undefined)
          ?.conversationId;
        if (typeof existing === "number") {
          onOpenExisting(existing);
          return { ok: true };
        }
      }
      if (isApiError(error) && error.code === "CHAT_VENUE_UNAVAILABLE") {
        setVenueId(null);
        setChoosing(true);
        onStale();
      }
      return { ok: false, kept: false, message: chatErrorMessage(error), closed: false };
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3">
        {data.demoNotice ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            {DEMO_NOTICE_TEXT}
          </p>
        ) : null}
        <p className="text-sm">Chọn cụm sân bạn muốn hỏi, rồi gửi tin đầu tiên cho nhân viên.</p>

        <section aria-label="Cụm sân" className="rounded-xl border p-3">
          {venue && !choosing ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-medium">
                  <MapPin className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{venue.name}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {dutyLine(venue, venue.onDuty)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChoosing(true)}
                className="focus-ring min-h-9 shrink-0 rounded-md px-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                Đổi cụm
              </button>
            </div>
          ) : (
            <div role="radiogroup" aria-label="Chọn cụm sân" className="flex flex-col gap-1">
              {data.venues.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Hiện chưa có cụm sân nào nhận tin nhắn.
                </p>
              ) : null}
              {data.venues.map((item) => {
                const selected = item.id === venueId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setVenueId(item.id);
                      setChoosing(false);
                    }}
                    className="focus-ring flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted aria-checked:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{item.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {item.openTime}–{item.closeTime}
                        {item.onDuty ? " · đang trong giờ trực" : " · ngoài giờ trực"}
                      </span>
                    </span>
                    {selected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {summary.length > 0 ? (
          <section aria-label={SUMMARY_LABEL} className="rounded-xl border border-dashed p-3">
            <div className="flex items-center gap-2">
              <input
                id={checkboxId}
                type="checkbox"
                checked={includeSummary}
                onChange={(event) => setIncludeSummary(event.target.checked)}
                className="focus-ring size-4"
              />
              <label htmlFor={checkboxId} className="text-sm font-medium">
                Gửi kèm câu bạn đã hỏi Rái Cá
              </label>
            </div>
            {includeSummary ? (
              <ul className="mt-2 flex flex-col gap-0.5 text-sm text-muted-foreground">
                {summary.map((line, index) => (
                  <li key={index} className="break-words whitespace-pre-wrap">
                    {line}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
      </div>
      <Composer
        label={venue && !venue.onDuty ? "Để lại lời nhắn" : "Nhập tin nhắn"}
        onSend={send}
        disabled={!venue}
      />
    </div>
  );
}
