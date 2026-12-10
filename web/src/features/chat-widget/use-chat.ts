"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { dismissCard } from "./answers/ai-client";
import type { CardView } from "./answers/ai-types";
import { isLivePending } from "./answers/card-state";
import { recentOf } from "./answers/recent";
import { scriptedSource, describeBot } from "./answers/scripted-source";
import type {
  AnswerContext,
  AnswerSource,
  Audience,
  BotReply,
  MenuEntry,
  Question,
} from "./answers/types";
import { MAX_INPUT_LENGTH, THINK_MAX_MS, THINK_MIN_MS } from "./config";
import {
  conversationReducer,
  initialConversation,
  unansweredQuestion,
  type ConversationState,
} from "./conversation";
import { clearChatHistory, loadHistory, saveHistory, type HistoryOwner } from "./history";
import type { MascotEvent, ReplyOutcome } from "./mascot/mascot-machine";

// Nối reducer hội thoại + nguồn trả lời + lịch sử + hẹn giờ. Mọi hẹn giờ và yêu cầu đang chờ bị huỷ khi
// gỡ component (đóng khung): bot dừng ngay, không chạy nền, không báo lỗi (AC-01.4). Lịch sử còn câu hỏi
// chưa trả lời thì mở lại sẽ trả lời bù (Q6).

type Options = {
  audience: Audience;
  userName: string | null;
  /** Chủ của lịch sử: đổi chủ thì phải remount (ChatPanel đặt key theo owner). */
  owner: HistoryOwner;
  reducedMotion: boolean;
  /** Gửi sự kiện cho máy trạng thái linh vật. */
  onMascot: (event: MascotEvent) => void;
  source?: AnswerSource;
  /** Tiêm để test: 0 → 400ms, 1 → 800ms. */
  random?: () => number;
};

const outcomeOf = (reply: BotReply): ReplyOutcome => {
  if (reply.kind === "fallback" || reply.kind === "soon" || reply.ai?.notice) return "sorry";
  return reply.links.length > 0 ? "link" : "normal";
};

/** Tin bot cuối đã hiện đủ và chưa từng được đọc lên: chữ cho vùng aria-live (AC-05.2). */
export function announcementOf(state: ConversationState): { key: string; id: number } | null {
  for (let i = state.messages.length - 1; i >= 0; i -= 1) {
    const message = state.messages[i];
    if (message.from !== "bot" || message.id === state.typingId) continue;
    if (message.id <= state.silentId) return null;
    return { key: `${state.epoch}-${message.id}`, id: message.id };
  }
  return null;
}

export function useChat(options: Options) {
  const { audience, userName, owner } = options;
  const [history] = useState(() => loadHistory(owner));
  const [state, dispatch] = useReducer(conversationReducer, history, initialConversation);

  // Bản mới nhất của các tuỳ chọn cho hẹn giờ / lời gọi bất đồng bộ (gán trong effect, không trong render)
  const latest = useRef(options);
  const messagesRef = useRef(state.messages);
  useEffect(() => {
    latest.current = options;
    messagesRef.current = state.messages;
  });

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef(0);
  const outcomeRef = useRef<ReplyOutcome>("normal");

  const cancelPending = useCallback(() => {
    requestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const finishTyping = useCallback(() => {
    dispatch({ type: "REPLY_DONE" });
    // Máy trạng thái bỏ qua nếu linh vật không còn ở "talking" (gọi lại không gây hại)
    latest.current.onMascot({ type: "REPLY_DONE", outcome: outcomeRef.current });
  }, []);

  const startReply = useCallback(
    (reply: BotReply) => {
      const { onMascot, reducedMotion } = latest.current;
      outcomeRef.current = outcomeOf(reply);
      dispatch({ type: "REPLY_START", reply });
      onMascot({ type: "REPLY_START" });
      // Reduced-motion: chữ hiện ngay, không chạy dần
      if (reducedMotion) finishTyping();
    },
    [finishTyping],
  );

  const runQuestion = useCallback(
    (question: Question, recent: AnswerContext["recent"]) => {
      cancelPending();
      const request = requestRef.current;
      const controller = new AbortController();
      abortRef.current = controller;
      const {
        audience: who,
        userName: name,
        source = scriptedSource,
        reducedMotion,
        onMascot,
      } = latest.current;
      const random = latest.current.random ?? Math.random;
      const ctx: AnswerContext = { audience: who, userName: name, recent };
      onMascot({ type: "ASK" });

      const pending = source
        .reply(question, ctx, controller.signal)
        .catch((): BotReply => describeBot("fallback", null, ctx));
      const delay = reducedMotion ? 0 : THINK_MIN_MS + random() * (THINK_MAX_MS - THINK_MIN_MS);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void pending.then((reply) => {
          if (requestRef.current !== request || controller.signal.aborted) return;
          startReply(reply);
        });
      }, delay);
    },
    [cancelPending, startReply],
  );

  const ask = useCallback(
    (question: Question, label: string) => {
      const text = label.trim();
      if (!text) return;
      // Ngữ cảnh cho nguồn AI: 10 tin gần nhất tính cả câu vừa hỏi (state chưa kịp cập nhật)
      const { audience: who, userName: name } = latest.current;
      const recent = recentOf([...messagesRef.current, { id: -1, from: "user", text }], {
        audience: who,
        userName: name,
      });
      dispatch({
        type: "ASK",
        text,
        ...(question.type === "menu" ? { intentId: question.intentId } : {}),
      });
      runQuestion(question, recent);
    },
    [runQuestion],
  );

  const chooseIntent = useCallback(
    (entry: MenuEntry) => ask({ type: "menu", intentId: entry.intentId }, entry.label),
    [ask],
  );
  const sendText = useCallback(
    (raw: string) => {
      // Ô nhập đã có maxLength; cắt lại ở đây để mọi đường gọi đều giữ giới hạn 200 ký tự (BR-08)
      const text = raw.trim().slice(0, MAX_INPUT_LENGTH);
      ask({ type: "text", text }, text);
    },
    [ask],
  );

  const updateCard = useCallback((messageId: number, card: CardView) => {
    dispatch({ type: "CARD_UPDATE", messageId, card });
  }, []);

  const reset = useCallback(() => {
    // "Bắt đầu lại": khoá các đề xuất còn bấm được ở máy chủ (best effort), rồi xoá lịch sử như cũ
    const now = Date.now();
    for (const m of messagesRef.current) {
      if (m.from === "bot" && m.ai?.card && isLivePending(m.ai.card, now)) {
        dismissCard(m.ai.card.id).catch(() => undefined);
      }
    }
    cancelPending();
    clearChatHistory();
    dispatch({ type: "RESET" });
    latest.current.onMascot({ type: "OPEN", hasHistory: false });
  }, [cancelPending]);

  // Lúc mở: linh vật vẫy tay (lịch sử rỗng) hoặc vào rảnh; còn câu hỏi chưa trả lời thì trả lời bù
  useEffect(() => {
    latest.current.onMascot({ type: "OPEN", hasHistory: history.length > 0 });
    const pendingQuestion = unansweredQuestion(history);
    if (pendingQuestion) {
      dispatch({ type: "RESUME" });
      runQuestion(
        pendingQuestion.intentId
          ? { type: "menu", intentId: pendingQuestion.intentId }
          : { type: "text", text: pendingQuestion.text },
        recentOf(history, { audience: latest.current.audience, userName: latest.current.userName }),
      );
    }
    return cancelPending;
  }, [history, runQuestion, cancelPending]);

  // Ghi lịch sử mỗi khi hội thoại đổi; chỉ có lời chào thì coi như chưa có lịch sử
  useEffect(() => {
    const onlyGreeting = state.messages.every((m) => m.from === "bot" && m.kind === "greeting");
    if (onlyGreeting) clearChatHistory();
    else saveHistory(owner, state.messages);
  }, [owner, state.messages]);

  const ctx: AnswerContext = { audience, userName };
  const source = options.source ?? scriptedSource;
  return {
    state,
    ctx,
    menu: source.menu(ctx),
    chooseIntent,
    sendText,
    updateCard,
    reset,
    /** Tin đang chạy chữ hiện đủ (hết giờ hoặc người dùng bấm vào tin). */
    finishTyping,
  };
}
