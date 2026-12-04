// Bộ gộp làm mới đi cùng chunk này (nạp lười) thay vì nằm trong JS ban đầu của trang công khai:
// use-slots-realtime.ts chỉ tạo nó sau khi nạp mã luồng (ngân sách chunk, design 4.5).
export { createRefetchGate, RATE_LIMIT_BLOCK_MS } from "@/lib/realtime/refetch-gate";
import { newUuid } from "@/lib/uuid";
import { createSseClient, type SseClient, type SseStatus } from "@/lib/realtime/sse-client";

// Kho luồng SSE công khai của lưới giờ, theo slug trong một tab (design realtime-slots 4.1). Nhiều nơi
// đăng ký cùng slug (khối lưới + trang đặt sân) dùng chung MỘT EventSource; đổi ngày / sân con không mở
// luồng mới. Chỉ được nạp bằng `import()` sau khi trang rảnh (use-slots-realtime.ts), không vào JS ban
// đầu. Máy chủ chỉ báo "cụm / ngày đã đổi" (BR-04); dữ liệu lạ coi như cấu hình cụm đổi, không hiển thị.

export type RealtimeMode = "pending" | "live" | "poll";

/** Khung `slots`: cấu hình cụm đổi, hoặc các ngày (trong 14 ngày) có đơn đổi. */
export type SlotsChange =
  { type: "slots"; scope: "venue" } | { type: "slots"; scope: "dates"; dates: string[] };

export type SlotsMessage = { type: "ready" } | SlotsChange;

export type SlotsStreamEvent = SlotsMessage | { type: "mode"; mode: RealtimeMode };
export type SlotsHandler = (event: SlotsStreamEvent) => void;

/** Không có `ready` trong từng đó thì quay về làm mới mỗi 60 giây. */
export const READY_TIMEOUT_MS = 10_000;
/** Nối lại sau xoay / lỗi: 2 giây (RECONNECT_MS) + ngẫu nhiên 0..3 giây, để các tab không nối cùng lúc. */
export const RECONNECT_JITTER_MS = 3000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Mã tab: một giá trị cho cả trang, giữ trong bộ nhớ module. Máy chủ dedupe luồng theo (IP, tab) vì Vercel
// không báo khi trình duyệt đóng luồng: cùng (IP, tab) mở lại thì luồng cũ bị đóng, không tính thêm chỗ.
// - Tải lại trang giữ mã: `pagehide` ghi vào sessionStorage, lần nạp sau đọc rồi XOÁ ngay. Nhân đôi tab
//   chép storage khi trang gốc đang sống (không có khoá) nên ra mã khác, hai tab không đá nhau.
// - bfcache: `pageshow` (persisted) xoá khoá, vì trang còn sống và giữ mã trong bộ nhớ.
// - Storage bị chặn (ném lỗi): chỉ dùng bộ nhớ.
// BẤT BIẾN: mỗi trang chỉ nghe MỘT slug tại một thời điểm. Server dedupe theo (IP, tab), không theo cụm,
// nên khi chuyển trang SPA A -> B luồng của A (kể cả luồng ma) bị dọn. Nghe hai cụm cùng lúc sẽ đá nhau.
const TAB_KEY = "slots-stream-tab";

function readStoredTab(): string | null {
  try {
    const stored = sessionStorage.getItem(TAB_KEY);
    sessionStorage.removeItem(TAB_KEY);
    return stored && UUID_RE.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

const tabId: string = readStoredTab() ?? newUuid();

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    try {
      sessionStorage.setItem(TAB_KEY, tabId);
    } catch {
      // storage bị chặn: bỏ qua
    }
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    try {
      sessionStorage.removeItem(TAB_KEY);
    } catch {
      // storage bị chặn: bỏ qua
    }
  });
}

export const slotsStreamUrl = (slug: string) =>
  `/api/venues/${encodeURIComponent(slug)}/availability/stream?tab=${tabId}`;

/** Dữ liệu của một khung `slots`. Sai dạng → `venue` (tải lại, vẫn qua bộ gộp), không tin dữ liệu ngoài. */
export function parseSlotsData(raw: string): SlotsChange {
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data === "object" && data !== null && "scope" in data) {
      if (data.scope === "venue") return { type: "slots", scope: "venue" };
      if (
        data.scope === "dates" &&
        "dates" in data &&
        Array.isArray(data.dates) &&
        data.dates.every((d): d is string => typeof d === "string" && DATE_RE.test(d))
      ) {
        return { type: "slots", scope: "dates", dates: data.dates };
      }
    }
  } catch {
    // JSON hỏng: coi như cụm đổi
  }
  return { type: "slots", scope: "venue" };
}

type Entry = {
  client: SseClient | null;
  handlers: Set<SlotsHandler>;
  mode: RealtimeMode;
  off: () => void;
};

const entries = new Map<string, Entry>();

function createEntry(slug: string): Entry {
  const handlers = new Set<SlotsHandler>();
  const entry: Entry = { client: null, handlers, mode: "pending", off: () => undefined };
  let timer: ReturnType<typeof setTimeout> | null = null;

  const emit = (event: SlotsStreamEvent) => {
    for (const handler of [...handlers]) handler(event);
  };
  const setMode = (mode: RealtimeMode) => {
    if (entry.mode === mode) return;
    entry.mode = mode;
    emit({ type: "mode", mode });
  };
  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  // Chưa `ready` (mở lần đầu hoặc sau khi đứt) quá 10 giây: coi như không có real-time
  const startTimer = () => {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      setMode("poll");
    }, READY_TIMEOUT_MS);
  };

  if (typeof EventSource === "undefined") {
    entry.mode = "poll";
    return entry;
  }

  startTimer();
  const client = createSseClient({
    getUrl: () => slotsStreamUrl(slug),
    events: ["ready", "slots", "rotate"],
    rotateEvent: "rotate",
    jitterMs: RECONNECT_JITTER_MS,
  });
  entry.client = client;
  const unsubscribe = client.subscribe({
    onEvent: (name, data) => {
      if (name === "ready") {
        stopTimer();
        setMode("live");
        emit({ type: "ready" });
      } else if (name === "slots") {
        emit(parseSlotsData(data));
      }
    },
    onStatus: (status: SseStatus) => {
      if (status === "rejected") {
        stopTimer();
        setMode("poll");
      } else if (status === "retrying") {
        startTimer();
      }
    },
  });
  entry.off = () => {
    unsubscribe();
    stopTimer();
  };
  return entry;
}

/**
 * Đăng ký nghe một cụm. Nơi đăng ký đầu tiên mở luồng, nơi cuối cùng gỡ thì đóng. Gọi `handler` ngay
 * một lần với chế độ hiện tại. Trả hàm huỷ đăng ký.
 */
export function subscribeSlots(slug: string, handler: SlotsHandler): () => void {
  let entry = entries.get(slug);
  if (!entry) {
    entry = createEntry(slug);
    entries.set(slug, entry);
  }
  const current = entry;
  if (process.env.NODE_ENV !== "production" && entries.size > 1) {
    console.warn(
      "slots-stream: đang nghe nhiều cụm cùng lúc; máy chủ dedupe theo (IP, tab) nên các luồng sẽ đá nhau",
    );
  }
  current.handlers.add(handler);
  handler({ type: "mode", mode: current.mode });
  return () => {
    if (!current.handlers.delete(handler) || current.handlers.size > 0) return;
    current.off();
    entries.delete(slug);
  };
}

/** Số luồng đang giữ (dùng trong test). */
export const openStreamCount = () => entries.size;
