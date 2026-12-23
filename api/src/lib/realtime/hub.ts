import type { Role } from "../../generated/prisma/enums";
import {
  HEARTBEAT_MS,
  MAX_BUFFERED_BYTES,
  ROTATE_JITTER_MS,
  ROTATE_MS,
  type SseEvent,
  type SseSink,
  type SseTiming,
  formatEvent,
  rotateDelayMs,
  startTimers,
  stopTimers,
  writeFrame,
} from "./sse";

// Phần dùng chung (khung, hằng số, kiểu) nằm ở sse.ts; re-export để mọi import cũ vẫn chạy
export {
  HEARTBEAT_MS,
  MAX_BUFFERED_BYTES,
  ROTATE_JITTER_MS,
  ROTATE_MS,
  formatEvent,
  rotateDelayMs,
  type SseEvent,
  type SseSink,
};

// Hub phát sự kiện SSE trong tiến trình (design live-chat 2.4, ADR-0017). KHÔNG biết gì về chat: chỉ
// giữ các luồng đang mở theo tài khoản, gửi sự kiện, heartbeat, xoay luồng và dọn dẹp. Bước 18 (lưới
// giờ real-time) dùng lại bằng cách thêm kênh công khai. Chỉ chạy ĐÚNG MỘT tiến trình API: hub,
// ngưỡng "đang gõ" và rate limit đều nằm trong bộ nhớ (docs/deploy.md).

export const MAX_STREAMS_PER_USER = 5;
// 1000 luồng / tiến trình (CHAT_MAX_STREAMS trong design): vượt mức thì route trả 503 SERVER_BUSY
export const MAX_STREAMS = 1000;
// Trần luồng đồng thời theo IP (clientKey), TB-2: một IP không chiếm hết chỗ của tiến trình
export const MAX_STREAMS_PER_IP = 20;
// CUSTOMER tối đa 80% trần tiến trình; phần còn lại dành cho STAFF / ADMIN (TB-2)
export const CUSTOMER_STREAM_SHARE = 0.8;

export type HubOptions = SseTiming & {
  maxPerUser: number;
  maxTotal: number;
  maxPerIp: number;
  customerShare: number;
};

export const DEFAULT_HUB_OPTIONS: HubOptions = {
  heartbeatMs: HEARTBEAT_MS,
  rotateMs: ROTATE_MS,
  rotateJitterMs: ROTATE_JITTER_MS,
  maxPerUser: MAX_STREAMS_PER_USER,
  maxTotal: MAX_STREAMS,
  maxPerIp: MAX_STREAMS_PER_IP,
  customerShare: CUSTOMER_STREAM_SHARE,
  maxBufferedBytes: MAX_BUFFERED_BYTES,
  random: Math.random,
};

export type StreamIdentity = {
  userId: number;
  role: Role;
  tokenVersion: number;
  // Nhóm tính trần 5 luồng: `user:<id>`; tài khoản demo dùng chung thêm IP (`user:<id>:<ip>`) để một
  // người không đá luồng của người khác (TB-1). Mặc định theo userId.
  groupKey?: string;
  // IP (clientKey) tính trần luồng theo IP (TB-2)
  ipKey?: string;
  // Mã phiên `sid` (sessions.id, ADR-0030): thu hồi / đăng xuất đóng đúng các luồng của phiên đó (T-3)
  sessionKey?: string;
};

export type StreamClient = StreamIdentity & {
  readonly groupKey: string;
  readonly sink: SseSink;
  readonly openedAt: Date;
  heartbeat: NodeJS.Timeout | undefined;
  rotate: NodeJS.Timeout | undefined;
};

export class Hub {
  private readonly byUser = new Map<number, Set<StreamClient>>();
  private count = 0;
  private closing = false;
  private opts: HubOptions = { ...DEFAULT_HUB_OPTIONS };

  // Test đổi hạn mức nhỏ để chạy nhanh (rotateMs, heartbeatMs, maxTotal...)
  configure(partial: Partial<HubOptions>): void {
    this.opts = { ...this.opts, ...partial };
  }

  resetOptions(): void {
    this.opts = { ...DEFAULT_HUB_OPTIONS };
    this.closing = false;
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

  // Có nhận thêm luồng này không (route trả 503 SERVER_BUSY khi false): đang tắt, đủ trần tiến trình,
  // CUSTOMER vượt 80% trần (phần còn lại dành cho STAFF / ADMIN), hoặc IP đã đủ trần luồng (TB-2)
  canAdmit(identity: Pick<StreamIdentity, "role" | "ipKey">): boolean {
    if (this.closing || this.isFull()) return false;
    const all = this.clients();
    if (identity.role === "CUSTOMER") {
      const limit = Math.floor(this.opts.maxTotal * this.opts.customerShare);
      if (all.filter((c) => c.role === "CUSTOMER").length >= limit) return false;
    }
    if (identity.ipKey !== undefined) {
      if (all.filter((c) => c.ipKey === identity.ipKey).length >= this.opts.maxPerIp) return false;
    }
    return true;
  }

  get isClosing(): boolean {
    return this.closing;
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
    const groupKey = identity.groupKey ?? `user:${identity.userId}`;
    const set = this.byUser.get(identity.userId) ?? new Set<StreamClient>();
    // Trần 5 luồng tính theo nhóm (tài khoản, hoặc tài khoản + IP với tài khoản demo dùng chung)
    for (;;) {
      const sameGroup = [...set].filter((c) => c.groupKey === groupKey);
      const oldest = sameGroup[0];
      if (sameGroup.length < this.opts.maxPerUser || !oldest) break;
      this.close(oldest, { event: "rotate" });
    }
    const client: StreamClient = {
      ...identity,
      groupKey,
      sink,
      openedAt: new Date(),
      heartbeat: undefined,
      rotate: undefined,
    };
    set.add(client);
    this.byUser.set(identity.userId, set);
    this.count++;

    const timers = startTimers(
      this.opts,
      () => this.write(client, ": ping\n\n"),
      () => this.close(client, { event: "rotate" }),
    );
    client.heartbeat = timers.heartbeat;
    client.rotate = timers.rotate;
    return client;
  }

  // Gỡ luồng và xoá timer. Gọi nhiều lần / với luồng không có trong hub đều không lỗi.
  remove(client: StreamClient): void {
    stopTimers(client);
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

  // Đăng xuất (T-3): đóng mọi luồng của đúng phiên đó bằng `session-expired`
  closeSession(sessionKey: string): number {
    const matched = this.clients().filter((c) => c.sessionKey === sessionKey);
    for (const client of matched) this.close(client, { event: "session-expired" });
    return matched.length;
  }

  // Thu hồi nhiều phiên (trần 10, đăng nhập thay phiên cũ): đóng luồng của mọi phiên trong danh sách
  closeSessions(sessionKeys: Iterable<string>): number {
    const keys = new Set(sessionKeys);
    if (keys.size === 0) return 0;
    const matched = this.clients().filter(
      (c) => c.sessionKey !== undefined && keys.has(c.sessionKey),
    );
    for (const client of matched) this.close(client, { event: "session-expired" });
    return matched.length;
  }

  // Đổi mật khẩu / ngừng tài khoản / "đăng xuất thiết bị khác": đóng mọi luồng của tài khoản, trừ phiên `except`
  closeUserSessions(userId: number, { except }: { except?: string | undefined } = {}): number {
    const matched = this.clientsOf(userId).filter(
      (c) => except === undefined || c.sessionKey !== except,
    );
    for (const client of matched) this.close(client, { event: "session-expired" });
    return matched.length;
  }

  // Đổi mật khẩu: luồng của phiên hiện tại được giữ lại, cập nhật token_version mới để thông báo trong web
  // (lọc theo token_version) không bỏ qua luồng này
  updateTokenVersion(userId: number, sessionKey: string | undefined, tokenVersion: number): number {
    const matched = this.clientsOf(userId).filter(
      (c) => sessionKey !== undefined && c.sessionKey === sessionKey,
    );
    for (const client of matched) client.tokenVersion = tokenVersion;
    return matched.length;
  }

  // SIGTERM: không nhận luồng mới (canAdmit false), báo `rotate` cho mọi luồng TRƯỚC server.close()
  shutdown(): void {
    this.closing = true;
    this.closeAll();
  }

  // Báo `rotate` cho mọi luồng; nếu không thì server.close chờ luồng SSE tới 90 giây
  closeAll(): void {
    for (const client of this.clients()) this.close(client, { event: "rotate" });
  }

  private write(client: StreamClient, frame: string): void {
    const result = writeFrame(client.sink, frame, this.opts.maxBufferedBytes);
    if (result === "closed") this.remove(client);
    else if (result === "dropped") this.drop(client);
  }

  private drop(client: StreamClient): void {
    this.remove(client);
    if (!client.sink.destroyed) client.sink.destroy();
  }
}

export const hub = new Hub();
