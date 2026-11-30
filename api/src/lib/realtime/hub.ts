import type { Role } from "../../generated/prisma/enums";

// Hub phát sự kiện SSE trong tiến trình (design live-chat 2.4, ADR-0017). KHÔNG biết gì về chat: chỉ
// giữ các luồng đang mở theo tài khoản, gửi sự kiện, heartbeat, xoay luồng và dọn dẹp. Bước 18 (lưới
// giờ real-time) dùng lại bằng cách thêm kênh công khai. Chỉ chạy ĐÚNG MỘT tiến trình API: hub,
// ngưỡng "đang gõ" và rate limit đều nằm trong bộ nhớ (docs/deploy.md).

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
export const MAX_STREAMS_PER_USER = 5;
// 1000 luồng / tiến trình (CHAT_MAX_STREAMS trong design): vượt mức thì route trả 503 SERVER_BUSY
export const MAX_STREAMS = 1000;

export type HubOptions = {
  heartbeatMs: number;
  rotateMs: number;
  rotateJitterMs: number;
  maxPerUser: number;
  maxTotal: number;
  maxBufferedBytes: number;
  random: () => number;
};

export const DEFAULT_HUB_OPTIONS: HubOptions = {
  heartbeatMs: HEARTBEAT_MS,
  rotateMs: ROTATE_MS,
  rotateJitterMs: ROTATE_JITTER_MS,
  maxPerUser: MAX_STREAMS_PER_USER,
  maxTotal: MAX_STREAMS,
  maxBufferedBytes: MAX_BUFFERED_BYTES,
  random: Math.random,
};

// Khung SSE của một sự kiện: `id:` (nếu có), `event:`, `data:` một dòng JSON, dòng trống kết thúc
export const formatEvent = ({ event, data, id }: SseEvent): string =>
  `${id === undefined ? "" : `id: ${id}\n`}event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;

// Thời gian tới lần xoay: rotateMs ± jitter (các tab không nối lại cùng một lúc)
export const rotateDelayMs = (opts: HubOptions): number =>
  Math.max(0, Math.round(opts.rotateMs + (opts.random() * 2 - 1) * opts.rotateJitterMs));

export type StreamIdentity = { userId: number; role: Role; tokenVersion: number };

export type StreamClient = StreamIdentity & {
  readonly sink: SseSink;
  readonly openedAt: Date;
  heartbeat: NodeJS.Timeout | undefined;
  rotate: NodeJS.Timeout | undefined;
};

export class Hub {
  private readonly byUser = new Map<number, Set<StreamClient>>();
  private count = 0;
  private opts: HubOptions = { ...DEFAULT_HUB_OPTIONS };

  // Test đổi hạn mức nhỏ để chạy nhanh (rotateMs, heartbeatMs, maxTotal...)
  configure(partial: Partial<HubOptions>): void {
    this.opts = { ...this.opts, ...partial };
  }

  resetOptions(): void {
    this.opts = { ...DEFAULT_HUB_OPTIONS };
  }

  options(): Readonly<HubOptions> {
    return this.opts;
  }

  size(): number {
    return this.count;
  }

  isFull(): boolean {
    return this.count >= this.opts.maxTotal;
  }

  // Mọi luồng đang mở (bản sao); chat.events dùng để tìm người nhận tiềm năng
  clients(): StreamClient[] {
    return [...this.byUser.values()].flatMap((set) => [...set]);
  }

  clientsOf(userId: number): StreamClient[] {
    return [...(this.byUser.get(userId) ?? [])];
  }

  // Thêm một luồng: đủ 5 luồng của tài khoản thì đóng luồng CŨ NHẤT bằng `rotate`
  add(sink: SseSink, identity: StreamIdentity): StreamClient {
    const set = this.byUser.get(identity.userId) ?? new Set<StreamClient>();
    while (set.size >= this.opts.maxPerUser) {
      const oldest = set.values().next().value;
      if (!oldest) break;
      this.close(oldest, { event: "rotate" });
    }
    const client: StreamClient = {
      ...identity,
      sink,
      openedAt: new Date(),
      heartbeat: undefined,
      rotate: undefined,
    };
    set.add(client);
    this.byUser.set(identity.userId, set);
    this.count++;

    client.heartbeat = setInterval(() => this.write(client, ": ping\n\n"), this.opts.heartbeatMs);
    client.heartbeat.unref();
    client.rotate = setTimeout(
      () => this.close(client, { event: "rotate" }),
      rotateDelayMs(this.opts),
    );
    client.rotate.unref();
    return client;
  }

  // Gỡ luồng và xoá timer. Gọi nhiều lần / với luồng không có trong hub đều không lỗi.
  remove(client: StreamClient): void {
    if (client.heartbeat) clearInterval(client.heartbeat);
    if (client.rotate) clearTimeout(client.rotate);
    client.heartbeat = undefined;
    client.rotate = undefined;
    const set = this.byUser.get(client.userId);
    if (!set?.delete(client)) return;
    this.count--;
    if (set.size === 0) this.byUser.delete(client.userId);
  }

  // Gửi cho MỌI luồng của các tài khoản trong danh sách; tài khoản không có luồng thì bỏ qua
  send(userIds: Iterable<number>, event: SseEvent): void {
    const frame = formatEvent(event);
    for (const userId of new Set(userIds)) {
      for (const client of this.clientsOf(userId)) this.write(client, frame);
    }
  }

  sendTo(client: StreamClient, event: SseEvent): void {
    this.write(client, formatEvent(event));
  }

  // Gửi sự kiện cuối (rotate, session-expired) rồi đóng luồng
  close(client: StreamClient, last?: SseEvent): void {
    if (last) this.write(client, formatEvent(last));
    this.remove(client);
    if (!client.sink.writableEnded && !client.sink.destroyed) client.sink.end();
  }

  // SIGTERM: báo `rotate` cho mọi luồng TRƯỚC server.close(), nếu không server.close chờ luồng SSE
  closeAll(): void {
    for (const client of this.clients()) this.close(client, { event: "rotate" });
  }

  private write(client: StreamClient, frame: string): void {
    const { sink } = client;
    if (sink.writableEnded || sink.destroyed) {
      this.remove(client);
      return;
    }
    try {
      sink.write(frame);
    } catch {
      this.drop(client);
      return;
    }
    // Client chậm: buffer chờ quá ngưỡng thì ngắt, không để bộ nhớ phình ra
    if (sink.writableLength > this.opts.maxBufferedBytes) this.drop(client);
  }

  private drop(client: StreamClient): void {
    this.remove(client);
    if (!client.sink.destroyed) client.sink.destroy();
  }
}

export const hub = new Hub();
