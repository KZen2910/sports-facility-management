import type { Request, Response } from "express";

// Phần dùng chung của mọi luồng SSE trong tiến trình (design realtime-slots 2.2, ADR-0017): khung sự
// kiện, header, hằng số thời gian, ghi có kiểm buffer, timer heartbeat / xoay và mở luồng. KHÔNG biết
// gì về chat hay về lưới giờ: `hub.ts` (chat, có phiên) và `public-hub.ts` (công khai) dùng chung phần
// này nhưng giữ bộ đếm, trần và danh sách người nghe RIÊNG.

// Phần của `res` mà hub dùng; Response của Express thoả mãn, test dùng đối tượng giả
export interface SseSink {
  write(chunk: string): boolean;
  end(): void;
  destroy(): void;
  readonly writableLength: number;
  readonly writableEnded: boolean;
  readonly destroyed: boolean;
}

export type SseEvent = {
  event: string;
  data?: unknown;
  // Chỉ sự kiện bền (tin nhắn) có id: trình duyệt chỉ nhớ Last-Event-ID của dữ liệu đã lưu
  id?: number;
};

export const HEARTBEAT_MS = 20_000;
export const ROTATE_MS = 90_000;
export const ROTATE_JITTER_MS = 10_000;
export const MAX_BUFFERED_BYTES = 64 * 1024;

export type SseTiming = {
  heartbeatMs: number;
  rotateMs: number;
  rotateJitterMs: number;
  maxBufferedBytes: number;
  random: () => number;
};

export const DEFAULT_SSE_TIMING: SseTiming = {
  heartbeatMs: HEARTBEAT_MS,
  rotateMs: ROTATE_MS,
  rotateJitterMs: ROTATE_JITTER_MS,
  maxBufferedBytes: MAX_BUFFERED_BYTES,
  random: Math.random,
};

// Độ trễ ghi comment ": open" sau ready: đủ để là một lần ghi tách rời. Đo trên production
// 2026-12-02: rewrite của Vercel giữ phần mở đầu tới khi có một lần ghi TÁCH RỜI sau đó.
export const OPEN_FLUSH_DELAY_MS = 250;

export const STREAM_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform: Next / proxy không nén và không gom buffer
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
} as const;

// Khung SSE của một sự kiện: `id:` (nếu có), `event:`, `data:` một dòng JSON, dòng trống kết thúc
export const formatEvent = ({ event, data, id }: SseEvent): string =>
  `${id === undefined ? "" : `id: ${id}\n`}event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;

// Thời gian tới lần xoay: rotateMs ± jitter (các tab không nối lại cùng một lúc)
export const rotateDelayMs = (opts: SseTiming): number =>
  Math.max(0, Math.round(opts.rotateMs + (opts.random() * 2 - 1) * opts.rotateJitterMs));

export type WriteResult = "ok" | "closed" | "dropped";

// Ghi một khung. "closed": sink đã đóng (không ghi). "dropped": ghi ném lỗi, hoặc client chậm làm
// buffer chờ quá ngưỡng (không để bộ nhớ phình ra) – người gọi gỡ luồng và `destroy` sink.
export const writeFrame = (sink: SseSink, frame: string, maxBufferedBytes: number): WriteResult => {
  if (sink.writableEnded || sink.destroyed) return "closed";
  try {
    sink.write(frame);
  } catch {
    return "dropped";
  }
  return sink.writableLength > maxBufferedBytes ? "dropped" : "ok";
};

export type SseTimers = {
  heartbeat: NodeJS.Timeout;
  rotate: NodeJS.Timeout;
};

// Heartbeat (`: ping`) và hẹn giờ xoay; hai timer đều `unref` để không giữ tiến trình sống
export const startTimers = (
  timing: SseTiming,
  onPing: () => void,
  onRotate: () => void,
): SseTimers => {
  const heartbeat = setInterval(onPing, timing.heartbeatMs);
  heartbeat.unref();
  const rotate = setTimeout(onRotate, rotateDelayMs(timing));
  rotate.unref();
  return { heartbeat, rotate };
};

export const stopTimers = (timers: Partial<SseTimers>): void => {
  if (timers.heartbeat) clearInterval(timers.heartbeat);
  if (timers.rotate) clearTimeout(timers.rotate);
};

// Mở luồng: 200 + header, tắt Nagle, `retry: 2000` (trình duyệt nối lại sau 2 giây)
export const openSse = (req: Request, res: Response): void => {
  res.status(200).set(STREAM_HEADERS);
  res.flushHeaders();
  req.socket.setNoDelay(true);
  res.write("retry: 2000\n\n");
};

// Ghi comment ": open" sau OPEN_FLUSH_DELAY_MS (client SSE bỏ qua dòng comment); tự huỷ khi đóng
export const scheduleOpenFlush = (res: Response): void => {
  const flush = setTimeout(() => {
    if (!res.writableEnded && !res.destroyed) res.write(": open\n\n");
  }, OPEN_FLUSH_DELAY_MS);
  flush.unref();
  res.on("close", () => clearTimeout(flush));
};
