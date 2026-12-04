// Lõi EventSource dùng chung cho luồng công khai (design realtime-slots 4.1): máy trạng thái tự đóng và
// tự mở lại (không để trình duyệt tự nối bằng URL cũ), backoff 2/4/8/16/30 giây, tab ẩn quá 60 giây thì
// đóng, `pagehide` đóng / `pageshow` (persisted) mở lại để không chặn bfcache, đếm nơi đăng ký.
//
// KHÔNG import gì của chat: `event-stream.ts` (chat) giữ nguyên cài đặt riêng vì có thêm Last-Event-ID,
// dò /unread, `expired`, resync (design FE-1: chênh hành vi khó giữ thì không động chat).

export const BACKOFF_MS = [2000, 4000, 8000, 16_000, 30_000] as const;
/** Khớp `retry: 2000` máy chủ gửi. */
export const RECONNECT_MS = 2000;
/** Máy chủ từ chối luồng (readyState CLOSED: 503 / 429 / 404 / 400): thử lại đều đặn, không dồn. */
export const REJECTED_RETRY_MS = 60_000;
export const HIDDEN_CLOSE_MS = 60_000;

/**
 * `connecting`: đang mở · `open`: đã nối · `retrying`: đứt hoặc xoay, đã hẹn mở lại · `rejected`: máy chủ
 * từ chối · `closed`: đóng chủ động (tab ẩn lâu, rời trang).
 */
export type SseStatus = "connecting" | "open" | "retrying" | "rejected" | "closed";

export type SseSink = {
  onEvent: (name: string, data: string) => void;
  onStatus?: (status: SseStatus) => void;
};

export type SseClientOptions = {
  getUrl: () => string;
  /** Tên các sự kiện cần nghe (ngoài `onopen` / `onerror`). */
  events: readonly string[];
  /** Sự kiện báo máy chủ sắp đóng luồng đã định: ta tự đóng và mở lại sau RECONNECT_MS + jitter. */
  rotateEvent?: string;
  /** Ngẫu nhiên thêm 0..jitterMs vào mọi lần chờ nối lại, để các tab không nối cùng lúc. */
  jitterMs?: number;
  rejectedRetryMs?: number;
  hiddenCloseMs?: number;
  random?: () => number;
};

type Timer = ReturnType<typeof setTimeout> | null;
const clear = (timer: Timer): null => {
  if (timer !== null) clearTimeout(timer);
  return null;
};

export function createSseClient(options: SseClientOptions) {
  const {
    getUrl,
    events,
    rotateEvent,
    jitterMs = 0,
    rejectedRetryMs = REJECTED_RETRY_MS,
    hiddenCloseMs = HIDDEN_CLOSE_MS,
    random = Math.random,
  } = options;

  const sinks = new Set<SseSink>();
  let source: EventSource | null = null;
  let retryTimer: Timer = null;
  let hiddenTimer: Timer = null;
  let backoffIndex = 0;
  // Đã đóng chủ động (tab ẩn lâu / pagehide): hiện lại / pageshow thì mở lại ngay
  let suspended = false;
  let listening = false;

  const status = (next: SseStatus) => sinks.forEach((sink) => sink.onStatus?.(next));
  const withJitter = (ms: number) => ms + random() * jitterMs;

  const closeSource = () => {
    if (!source) return;
    source.onopen = null;
    source.onerror = null;
    source.close();
    source = null;
  };

  const scheduleOpen = (delay: number) => {
    if (retryTimer !== null || sinks.size === 0) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      open();
    }, delay);
  };

  function open() {
    if (source || sinks.size === 0 || typeof EventSource === "undefined") return;
    suspended = false;
    status("connecting");
    const es = new EventSource(getUrl());
    source = es;
    es.onopen = () => {
      backoffIndex = 0;
      status("open");
    };
    es.onerror = () => {
      if (es !== source) return;
      // Đọc readyState TRƯỚC khi đóng (close() đặt CLOSED): CLOSED = máy chủ từ chối (không phải 200)
      const rejected = es.readyState === EventSource.CLOSED;
      closeSource();
      if (rejected) {
        status("rejected");
        scheduleOpen(withJitter(rejectedRetryMs));
        return;
      }
      status("retrying");
      const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)];
      backoffIndex += 1;
      scheduleOpen(withJitter(delay));
    };
    for (const name of events) {
      es.addEventListener(name, (event) => {
        if (es !== source) return;
        if (name === rotateEvent) {
          closeSource();
          status("retrying");
          scheduleOpen(withJitter(RECONNECT_MS));
          return;
        }
        const data = (event as MessageEvent<string>).data;
        sinks.forEach((sink) => sink.onEvent(name, data));
      });
    }
  }

  const suspend = () => {
    closeSource();
    retryTimer = clear(retryTimer);
    suspended = true;
    status("closed");
  };

  const resume = () => {
    if (sinks.size === 0 || (source && !suspended)) return;
    retryTimer = clear(retryTimer);
    backoffIndex = 0;
    open();
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenTimer = clear(hiddenTimer);
      hiddenTimer = setTimeout(() => {
        hiddenTimer = null;
        suspend();
      }, hiddenCloseMs);
      return;
    }
    hiddenTimer = clear(hiddenTimer);
    // Hiện lại sau khi đã đóng: nối ngay (máy chủ gửi `ready` nên có một lần làm mới). Chưa đóng thì thôi.
    if (suspended) resume();
  };
  const onPageHide = () => {
    hiddenTimer = clear(hiddenTimer);
    suspend();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted && suspended) resume();
  };

  const listen = () => {
    if (listening || typeof document === "undefined") return;
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    listening = true;
  };
  const unlisten = () => {
    if (!listening) return;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    listening = false;
  };

  return {
    /** Nơi đăng ký đầu tiên mở luồng, nơi cuối cùng gỡ thì đóng và dọn hết timer. */
    subscribe(sink: SseSink): () => void {
      sinks.add(sink);
      if (sinks.size === 1) {
        listen();
        backoffIndex = 0;
        open();
        if (typeof document !== "undefined" && document.visibilityState === "hidden")
          onVisibility();
      }
      return () => {
        if (!sinks.delete(sink) || sinks.size > 0) return;
        closeSource();
        retryTimer = clear(retryTimer);
        hiddenTimer = clear(hiddenTimer);
        suspended = false;
        unlisten();
      };
    },
    size: () => sinks.size,
  };
}

export type SseClient = ReturnType<typeof createSseClient>;
