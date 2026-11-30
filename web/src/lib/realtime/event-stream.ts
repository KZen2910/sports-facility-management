import { useSyncExternalStore } from "react";
import { apiFetch, isApiError } from "@/lib/api";
import type { CloseReason, ConversationStatus, StreamMessage } from "@/features/live-chat/types";

// Luồng SSE `GET /api/chat/stream` dùng chung trong một tab (design live-chat 2.3 / 4.3, ADR-0017):
// MỘT EventSource cho widget, watcher tin chưa đọc và Hộp thư, đếm số nơi đăng ký; hết nơi đăng ký thì
// đóng. Dùng EventSource gốc, đường dẫn tương đối cùng tên miền (cookie phiên đi kèm, qua rewrite).
//
// - Máy chủ xoay luồng sau ~90 giây (`rotate`): EventSource tự nối lại và gửi Last-Event-ID.
// - `onerror` khi readyState = CONNECTING là trình duyệt đang tự nối lại; = CLOSED là máy chủ trả không
//   phải 200: hỏi /unread để phân biệt hết phiên (401, không nối lại) với lỗi khác (nối lại, backoff).
// - Mất kết nối quá 3 giây thì `offline = true` ("Đang kết nối lại…"). Tab ẩn quá 60 giây thì đóng luồng;
//   hiện lại thì mở luồng MỚI. EventSource mới không gửi được Last-Event-ID (trình duyệt không cho đặt
//   header), nên lần mở mới báo `resync` để nơi nhận tải lại qua REST thay vì dựa vào bắt kịp của máy chủ.

export const CHAT_STREAM_URL = "/api/chat/stream";
export const OFFLINE_NOTICE_MS = 3000;
export const HIDDEN_CLOSE_MS = 60_000;
export const BACKOFF_MS = [2000, 4000, 8000, 16_000, 30_000] as const;

export type StreamKind = "customer" | "staff";
export type StreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "expired";
export type StreamSnapshot = { status: StreamStatus; offline: boolean };

export type StreamEvent =
  /** `reconnected`: không phải lần mở đầu. `resync`: có thể đã lỡ tin (luồng mới, hoặc máy chủ báo resync). */
  | { type: "ready"; reconnected: boolean; resync: boolean }
  | { type: "message"; message: StreamMessage }
  | { type: "read"; conversationId: number; side: "customer" | "staff"; upToId: number }
  | { type: "typing"; conversationId: number; side: "customer" | "staff"; name: string | null }
  | {
      type: "conversation";
      conversationId: number;
      action: "created" | "closed";
      status: ConversationStatus;
      closeReason: CloseReason | null;
    }
  | { type: "session-expired" };

export type StreamHandler = (event: StreamEvent) => void;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isSide = (v: unknown): v is "customer" | "staff" => v === "customer" || v === "staff";

function parse(type: string, raw: string): StreamEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  switch (type) {
    case "message":
      return typeof data.id === "number" &&
        typeof data.conversationId === "number" &&
        typeof data.text === "string" &&
        typeof data.kind === "string"
        ? { type: "message", message: data as unknown as StreamMessage }
        : null;
    case "read":
      return typeof data.conversationId === "number" &&
        isSide(data.side) &&
        typeof data.upToId === "number"
        ? {
            type: "read",
            conversationId: data.conversationId,
            side: data.side,
            upToId: data.upToId,
          }
        : null;
    case "typing":
      return typeof data.conversationId === "number" && isSide(data.side)
        ? {
            type: "typing",
            conversationId: data.conversationId,
            side: data.side,
            name: typeof data.name === "string" ? data.name : null,
          }
        : null;
    case "conversation":
      return typeof data.conversationId === "number" &&
        (data.action === "created" || data.action === "closed") &&
        (data.status === "OPEN" || data.status === "CLOSED")
        ? {
            type: "conversation",
            conversationId: data.conversationId,
            action: data.action,
            status: data.status,
            closeReason: (typeof data.closeReason === "string"
              ? data.closeReason
              : null) as CloseReason | null,
          }
        : null;
    default:
      return null;
  }
}

type Timer = ReturnType<typeof setTimeout> | null;
const clearTimer = (timer: Timer): null => {
  if (timer !== null) clearTimeout(timer);
  return null;
};

export function createEventStream() {
  const handlers = new Map<StreamHandler, StreamKind>();
  const listeners = new Set<() => void>();
  let snapshot: StreamSnapshot = { status: "idle", offline: false };
  let source: EventSource | null = null;
  let backoffIndex = 0;
  let retryTimer: Timer = null;
  let offlineTimer: Timer = null;
  let hiddenTimer: Timer = null;
  let everReady = false;
  let freshOpen = false;
  // Luồng đã bị ngắt (lỗi / xoay) kể từ lần `ready` gần nhất, và id tin cuối nhận được: trình duyệt chỉ gửi
  // Last-Event-ID khi đã từng nhận một sự kiện có `id`. Nối lại mà chưa có id nào thì máy chủ KHÔNG gửi bù
  // tin, nên phải báo resync để nơi nhận tải lại qua REST (tin gửi trong khoảng ngắt sẽ không bị mất).
  let interrupted = false;
  let lastEventId = "";
  let watchingVisibility = false;

  const set = (patch: Partial<StreamSnapshot>) => {
    const next = { ...snapshot, ...patch };
    if (next.status === snapshot.status && next.offline === snapshot.offline) return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  const emit = (event: StreamEvent) => {
    for (const handler of [...handlers.keys()]) {
      try {
        handler(event);
      } catch {
        // Một nơi nhận lỗi không được làm hỏng nơi khác
      }
    }
  };

  const closeSource = () => {
    if (source) {
      source.onopen = null;
      source.onerror = null;
      source.close();
      source = null;
    }
  };

  const startOfflineTimer = () => {
    if (offlineTimer !== null) return;
    offlineTimer = setTimeout(() => {
      offlineTimer = null;
      set({ offline: true });
    }, OFFLINE_NOTICE_MS);
  };

  const expire = () => {
    closeSource();
    retryTimer = clearTimer(retryTimer);
    offlineTimer = clearTimer(offlineTimer);
    set({ status: "expired", offline: false });
    emit({ type: "session-expired" });
  };

  const firstKind = (): StreamKind => handlers.values().next().value ?? "customer";

  const scheduleRetry = () => {
    if (retryTimer !== null || handlers.size === 0) return;
    const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)];
    backoffIndex += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      freshOpen = true;
      open();
    }, delay);
  };

  // Máy chủ từ chối luồng (không phải 200): hỏi /unread xem là hết phiên hay chỉ lỗi tạm
  const probe = async () => {
    const url = firstKind() === "customer" ? "/api/chat/unread" : "/api/staff/inbox/unread";
    try {
      await apiFetch<unknown>(url, { cache: "no-store" });
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        if (handlers.size > 0) expire();
        return;
      }
    }
    scheduleRetry();
  };

  const onError = (from: EventSource) => {
    if (from !== source) return;
    interrupted = true;
    set({ status: "reconnecting" });
    startOfflineTimer();
    if (from.readyState === 2 /* CLOSED */) {
      closeSource();
      void probe();
    }
  };

  function open() {
    if (source || handlers.size === 0 || snapshot.status === "expired") return;
    if (typeof EventSource === "undefined") return;
    set({ status: everReady ? "reconnecting" : "connecting" });
    const fresh = freshOpen;
    freshOpen = false;
    // EventSource mới không gửi được header Last-Event-ID: nối id tin cuối vào query để máy chủ gửi bù
    const es = new EventSource(
      lastEventId
        ? `${CHAT_STREAM_URL}?lastEventId=${encodeURIComponent(lastEventId)}`
        : CHAT_STREAM_URL,
    );
    source = es;
    es.onopen = () => {
      backoffIndex = 0;
      offlineTimer = clearTimer(offlineTimer);
      set({ status: "open", offline: false });
    };
    es.onerror = () => onError(es);
    es.addEventListener("ready", (event) => {
      let resume = "ok";
      try {
        const data: unknown = JSON.parse((event as MessageEvent<string>).data);
        if (isObject(data) && data.resume === "resync") resume = "resync";
      } catch {
        // coi như ok
      }
      const lostGap = (interrupted || fresh) && lastEventId === "";
      emit({
        type: "ready",
        reconnected: everReady || interrupted || fresh,
        resync: resume === "resync" || lostGap,
      });
      interrupted = false;
      everReady = true;
    });
    for (const name of ["message", "read", "typing", "conversation"] as const) {
      es.addEventListener(name, (event) => {
        const { data, lastEventId: id } = event as MessageEvent<string>;
        if (id) lastEventId = id;
        const parsed = parse(name, data);
        if (parsed) emit(parsed);
      });
    }
    es.addEventListener("session-expired", () => expire());
    // `rotate`: máy chủ đóng luồng đã định, trình duyệt tự nối lại sau ~2 giây; không cần làm gì
  }

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenTimer = clearTimer(hiddenTimer);
      hiddenTimer = setTimeout(() => {
        hiddenTimer = null;
        closeSource();
        retryTimer = clearTimer(retryTimer);
        offlineTimer = clearTimer(offlineTimer);
        set({ status: "idle", offline: false });
      }, HIDDEN_CLOSE_MS);
      return;
    }
    hiddenTimer = clearTimer(hiddenTimer);
    if (!source && handlers.size > 0 && snapshot.status !== "expired") {
      freshOpen = true;
      backoffIndex = 0;
      open();
    }
  };

  const teardown = () => {
    closeSource();
    retryTimer = clearTimer(retryTimer);
    offlineTimer = clearTimer(offlineTimer);
    hiddenTimer = clearTimer(hiddenTimer);
    if (watchingVisibility) {
      document.removeEventListener("visibilitychange", onVisibility);
      watchingVisibility = false;
    }
    everReady = false;
    freshOpen = false;
    interrupted = false;
    lastEventId = "";
    backoffIndex = 0;
    snapshot = { status: "idle", offline: false };
    listeners.forEach((listener) => listener());
  };

  return {
    /** Đăng ký nhận sự kiện; nơi đăng ký đầu tiên mở luồng, nơi cuối cùng gỡ thì đóng. */
    subscribe(handler: StreamHandler, kind: StreamKind): () => void {
      handlers.set(handler, kind);
      if (handlers.size === 1) {
        snapshot = { status: "idle", offline: false };
        if (!watchingVisibility && typeof document !== "undefined") {
          document.addEventListener("visibilitychange", onVisibility);
          watchingVisibility = true;
        }
      }
      open();
      return () => {
        if (!handlers.delete(handler)) return;
        if (handlers.size === 0) teardown();
      };
    },
    getSnapshot: (): StreamSnapshot => snapshot,
    onChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Số nơi đang đăng ký (dùng trong test). */
    size: () => handlers.size,
  };
}

export type EventStream = ReturnType<typeof createEventStream>;

/** Một luồng cho cả tab. */
export const eventStream: EventStream = createEventStream();

const SERVER_SNAPSHOT: StreamSnapshot = { status: "idle", offline: false };

/** Trạng thái luồng cho giao diện ("Đang kết nối lại…" khi `offline`). */
export function useStreamStatus(): StreamSnapshot {
  return useSyncExternalStore(eventStream.onChange, eventStream.getSnapshot, () => SERVER_SNAPSHOT);
}
