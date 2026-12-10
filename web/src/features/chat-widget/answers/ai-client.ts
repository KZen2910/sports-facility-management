import { ApiError, INVALID_RESPONSE, apiFetch } from "@/lib/api";
import { parseAiLink } from "../links";
import type {
  AiAction,
  AiAnswer,
  AiLink,
  AiQuota,
  AiStatus,
  ConfirmResult,
  ProposalCard,
  RecentMessage,
} from "./ai-types";

// Gọi /api/ai/* (design ai-assistant 2.2, 2.3, 2.7, 2.8). Dùng apiFetch của dự án (cookie phiên, ApiError
// theo error.code). Dạng dữ liệu nhận về được kiểm BẰNG TAY (không Zod: ngân sách tầng 1); sai dạng →
// ApiError INVALID_RESPONSE để chỗ gọi hiện câu "tạm nghỉ" thay vì vỡ giao diện.

/** Web tự huỷ câu hỏi sau 20 giây (máy chủ hạn 15 giây cho cả lượt). */
export const ASK_TIMEOUT_MS = 20_000;
const CONFIRM_TIMEOUT_MS = 30_000;
const STATUS_TIMEOUT_MS = 10_000;
/** Mã tự đặt khi quá hạn phía web (không phải mã của API). */
export const AI_TIMEOUT = "AI_TIMEOUT";

const invalid = () => new ApiError(200, INVALID_RESPONSE, "Máy chủ trả về phản hồi không hợp lệ");

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isIso = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));

export function parseQuota(raw: unknown): AiQuota | null {
  if (!isRec(raw)) return null;
  if (!isInt(raw.limit) || !isInt(raw.remaining) || !isIso(raw.resetAt)) return null;
  if (raw.limit < 0 || raw.remaining < 0) return null;
  return { limit: raw.limit, remaining: raw.remaining, resetAt: raw.resetAt };
}

/** Thẻ xác nhận từ mạng; sai dạng → null. */
export function parseCard(raw: unknown): ProposalCard | null {
  if (!isRec(raw)) return null;
  const { venue, court } = raw;
  if (!isStr(raw.id) || raw.id === "" || raw.id.length > 64) return null;
  if (raw.kind !== "BOOK" && raw.kind !== "CANCEL") return null;
  if (raw.status !== "PENDING" && raw.status !== "DONE" && raw.status !== "EXPIRED") return null;
  if (!isIso(raw.expiresAt) || !isIso(raw.startAt) || !isIso(raw.endAt)) return null;
  if (!isRec(venue) || !isStr(venue.slug) || !isStr(venue.name)) return null;
  if (!isRec(court) || !isInt(court.id) || !isStr(court.name) || !isStr(court.sport)) return null;
  if (!isStr(raw.totalPrice) || !/^\d+(\.\d+)?$/.test(raw.totalPrice)) return null;
  if (raw.bookingId !== null && !isInt(raw.bookingId)) return null;
  return {
    id: raw.id,
    kind: raw.kind,
    status: raw.status,
    expiresAt: raw.expiresAt,
    venue: { slug: venue.slug, name: venue.name },
    court: { id: court.id, name: court.name, sport: court.sport },
    startAt: raw.startAt,
    endAt: raw.endAt,
    totalPrice: raw.totalPrice,
    bookingId: raw.bookingId,
  };
}

/** Thẻ mới trong `details.card` của 409 PRICE_CHANGED (đề xuất về PENDING với giá mới). */
export function priceChangedCard(error: unknown): ProposalCard | null {
  if (!(error instanceof ApiError) || error.code !== "PRICE_CHANGED") return null;
  return isRec(error.details) ? parseCard(error.details.card) : null;
}

type Timed = { signal: AbortSignal; timedOut: () => boolean; done: () => void };

/** Hạn riêng cho một lời gọi, nối với `signal` của người gọi (đóng khung / câu mới thì huỷ). */
function withTimeout(ms: number, outer?: AbortSignal): Timed {
  const controller = new AbortController();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, ms);
  const onOuter = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener("abort", onOuter, { once: true });
  return {
    signal: controller.signal,
    timedOut: () => expired,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onOuter);
    },
  };
}

async function request<T>(
  path: string,
  options: { method: "GET" | "POST"; json?: unknown; ms: number; signal?: AbortSignal },
): Promise<T> {
  const timed = withTimeout(options.ms, options.signal);
  try {
    return await apiFetch<T>(path, {
      method: options.method,
      cache: "no-store",
      signal: timed.signal,
      ...(options.json !== undefined ? { json: options.json } : {}),
    });
  } catch (error) {
    // Quá hạn phía web khác với người dùng chủ động huỷ (AbortError giữ nguyên cho nơi gọi)
    if (timed.timedOut() && !options.signal?.aborted) {
      throw new ApiError(0, AI_TIMEOUT, "Quá thời gian chờ trợ lý AI");
    }
    throw error;
  } finally {
    timed.done();
  }
}

export async function fetchAiStatus(signal?: AbortSignal): Promise<AiStatus> {
  const body = await request<unknown>("/api/ai/status", {
    method: "GET",
    ms: STATUS_TIMEOUT_MS,
    signal,
  });
  const data = isRec(body) ? body.data : null;
  if (!isRec(data) || typeof data.available !== "boolean") throw invalid();
  const reason =
    data.reason === "OFF" || data.reason === "ROLE" || data.reason === "BUDGET"
      ? data.reason
      : null;
  return { available: data.available, reason, quota: parseQuota(data.quota) };
}

const MAX_REPLY_LINKS = 2;

export async function askAi(
  messages: readonly RecentMessage[],
  signal?: AbortSignal,
): Promise<AiAnswer> {
  const body = await request<unknown>("/api/ai/ask", {
    method: "POST",
    json: { messages },
    ms: ASK_TIMEOUT_MS,
    signal,
  });
  if (!isRec(body) || !isRec(body.data)) throw invalid();
  const data = body.data;
  if (data.kind !== "ai" && data.kind !== "refusal") throw invalid();
  if (!isStr(data.text) || !Array.isArray(data.links)) throw invalid();
  const links: AiLink[] = [];
  for (const raw of data.links) {
    const link = parseAiLink(raw);
    if (link) links.push(link);
    if (links.length === MAX_REPLY_LINKS) break;
  }
  const action: AiAction | null =
    data.action === "handoff" || data.action === "login" ? data.action : null;
  const meta = isRec(body.meta) ? body.meta : null;
  return {
    kind: data.kind,
    text: data.text,
    links,
    action,
    card: data.card === null || data.card === undefined ? null : parseCard(data.card),
    quota: meta ? parseQuota(meta.quota) : null,
  };
}

/** Bấm "Xác nhận đặt" / "Xác nhận huỷ". Lỗi của service giữ nguyên error.code (xem card-errors.ts). */
export async function confirmCard(id: string, signal?: AbortSignal): Promise<ConfirmResult> {
  const body = await request<unknown>(`/api/ai/proposals/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
    json: {},
    ms: CONFIRM_TIMEOUT_MS,
    signal,
  });
  const card = isRec(body) && isRec(body.data) ? parseCard(body.data.card) : null;
  if (!card) throw invalid();
  return { card };
}

/** "Bỏ qua" / "Giữ đơn" / "Bắt đầu lại": máy chủ trả 204; gọi ở chế độ best effort. */
export async function dismissCard(id: string, signal?: AbortSignal): Promise<void> {
  await request<undefined>(`/api/ai/proposals/${encodeURIComponent(id)}/dismiss`, {
    method: "POST",
    json: {},
    ms: STATUS_TIMEOUT_MS,
    signal,
  });
}
