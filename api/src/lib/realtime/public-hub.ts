import {
  DEFAULT_SSE_TIMING,
  type SseEvent,
  type SseSink,
  type SseTiming,
  formatEvent,
  startTimers,
  stopTimers,
  writeFrame,
} from "./sse";

// Hub SSE CÔNG KHAI theo cụm (design realtime-slots 2.2, ADR-0017 "Cập nhật 2026-12-04"): người xem
// lưới giờ trống không cần đăng nhập. Tách hẳn khỏi `hub` của chat: bộ đếm, trần và danh sách người
// nghe riêng, nên kẻ mở hàng loạt luồng ẩn danh chỉ làm cạn kênh này, không ảnh hưởng chat / đặt sân.
// Client công khai KHÔNG có userId, vai trò hay phiên: không thể lọt vào `hub.send()` của chat, và
// `broadcast` không thấy client chat. Chỉ chạy ĐÚNG MỘT tiến trình API (docs/deploy.md).

// 500 luồng / tiến trình, 10 / IP (Q1). Không đá luồng cũ của người khác (nhiều người chung Wi-Fi sẽ đá nhau liên
// tục); NGOẠI LỆ duy nhất: luồng mới cùng (IP, tab) thay luồng cũ của chính tab đó (bugfix 2026-12-04). Vượt trần thì route trả 503 SERVER_BUSY và web quay về tự làm mới mỗi 60 giây.
export const PUBLIC_MAX_STREAMS = 500;
export const PUBLIC_MAX_STREAMS_PER_IP = 10;

export type PublicHubOptions = SseTiming & {
  maxTotal: number;
  maxPerIp: number;
};

export const DEFAULT_PUBLIC_HUB_OPTIONS: PublicHubOptions = {
  ...DEFAULT_SSE_TIMING,
  maxTotal: PUBLIC_MAX_STREAMS,
  maxPerIp: PUBLIC_MAX_STREAMS_PER_IP,
};

// Chỉ có kênh (id cụm) và khoá IP để đếm trần; không có danh tính nào khác
export type PublicClient = {
  readonly topic: number;
  readonly ipKey: string;
  readonly sink: SseSink;
  heartbeat: NodeJS.Timeout | undefined;
  rotate: NodeJS.Timeout | undefined;
};

// ipKey có thể chứa ký tự bất kỳ nhưng không chứa "|" (IPv4 / IPv6 / khoá nội bộ); tab là UUID
const tabKey = (ipKey: string, tab: string): string => `${ipKey}|${tab}`;

export class PublicHub {
  private readonly byTopic = new Map<number, Set<PublicClient>>();
  private readonly byIp = new Map<string, number>();
  // Dedupe theo tab: khoá "ipKey|tab" → luồng đang giữ. Tách khỏi PublicClient để hình dạng client
  // (TC-D06: không có userId / vai trò / phiên) không đổi; tab luôn nằm trong khoá cùng IP nên tab trùng
  // của IP khác không đá được luồng người khác.
  private readonly byTab = new Map<string, PublicClient>();
  private readonly tabOf = new WeakMap<PublicClient, string>();
  private count = 0;
  private closing = false;
  private opts: PublicHubOptions = { ...DEFAULT_PUBLIC_HUB_OPTIONS };

  // Test đổi hạn mức nhỏ để chạy nhanh
  configure(partial: Partial<PublicHubOptions>): void {
    this.opts = { ...this.opts, ...partial };
  }

  resetOptions(): void {
    this.opts = { ...DEFAULT_PUBLIC_HUB_OPTIONS };
    this.closing = false;
  }

  options(): Readonly<PublicHubOptions> {
    return this.opts;
  }

  size(): number {
    return this.count;
  }

  topicSize(topic: number): number {
    return this.byTopic.get(topic)?.size ?? 0;
  }

  get isClosing(): boolean {
    return this.closing;
  }

  // Có nhận thêm luồng này không (false → 503 SERVER_BUSY): đang tắt, đủ trần tiến trình, hoặc IP đủ trần.
  // Có `tab` đang giữ một luồng của cùng IP: luồng mới THAY luồng cũ (add sẽ đóng luồng cũ) nên không
  // tốn thêm chỗ, được nhận cả khi IP đã đủ trần; chỉ khi đang tắt thì vẫn từ chối.
  canAdmit(ipKey: string, tab?: string): boolean {
    if (this.closing) return false;
    if (tab !== undefined && this.byTab.has(tabKey(ipKey, tab))) return true;
    if (this.count >= this.opts.maxTotal) return false;
    return (this.byIp.get(ipKey) ?? 0) < this.opts.maxPerIp;
  }

  // Thêm luồng. Người gọi PHẢI kiểm `canAdmit` ngay trước, không có `await` ở giữa (không vượt trần
  // khi nhiều request song song). Có `tab` (UUID đã validate) và cặp (ipKey, tab) đang có luồng cũ:
  // đóng luồng cũ IM LẶNG (không gửi `rotate`, xem ADR-0017) rồi mới thêm luồng mới.
  add(
    sink: SseSink,
    { topic, ipKey, tab }: { topic: number; ipKey: string; tab?: string | undefined },
  ): PublicClient {
    const client: PublicClient = { topic, ipKey, sink, heartbeat: undefined, rotate: undefined };
    if (tab !== undefined) {
      const key = tabKey(ipKey, tab);
      const previous = this.byTab.get(key);
      if (previous) this.close(previous);
      this.byTab.set(key, client);
      this.tabOf.set(client, key);
    }
    const set = this.byTopic.get(topic) ?? new Set<PublicClient>();
    set.add(client);
    this.byTopic.set(topic, set);
    this.byIp.set(ipKey, (this.byIp.get(ipKey) ?? 0) + 1);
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

  // Gỡ luồng, xoá timer, trả chỗ. Gọi nhiều lần / với luồng không có trong hub đều không lỗi.
  remove(client: PublicClient): void {
    stopTimers(client);
    client.heartbeat = undefined;
    client.rotate = undefined;
    const key = this.tabOf.get(client);
    if (key !== undefined) {
      this.tabOf.delete(client);
      // Chỉ gỡ khoá khi nó còn trỏ tới CHÍNH luồng này (luồng cũ bị đá đóng muộn không xoá khoá của luồng mới)
      if (this.byTab.get(key) === client) this.byTab.delete(key);
    }
    const set = this.byTopic.get(client.topic);
    if (!set?.delete(client)) return;
    this.count--;
    if (set.size === 0) this.byTopic.delete(client.topic);
    const perIp = (this.byIp.get(client.ipKey) ?? 1) - 1;
    if (perIp <= 0) this.byIp.delete(client.ipKey);
    else this.byIp.set(client.ipKey, perIp);
  }

  // Gửi MỘT khung đã dựng sẵn (dựng một lần, không DB) cho mọi luồng của kênh
  broadcast(topic: number, frame: string): void {
    for (const client of [...(this.byTopic.get(topic) ?? [])]) this.write(client, frame);
  }

  sendTo(client: PublicClient, event: SseEvent): void {
    this.write(client, formatEvent(event));
  }

  // Gửi sự kiện cuối (rotate) rồi đóng luồng
  close(client: PublicClient, last?: SseEvent): void {
    if (last) this.write(client, formatEvent(last));
    this.remove(client);
    if (!client.sink.writableEnded && !client.sink.destroyed) client.sink.end();
  }

  // SIGTERM: không nhận luồng mới, báo `rotate` cho mọi luồng TRƯỚC server.close()
  shutdown(): void {
    this.closing = true;
    for (const set of [...this.byTopic.values()]) {
      for (const client of [...set]) this.close(client, { event: "rotate" });
    }
  }

  private write(client: PublicClient, frame: string): void {
    const result = writeFrame(client.sink, frame, this.opts.maxBufferedBytes);
    if (result === "closed") this.remove(client);
    else if (result === "dropped") {
      this.remove(client);
      if (!client.sink.destroyed) client.sink.destroy();
    }
  }
}

export const publicHub = new PublicHub();
