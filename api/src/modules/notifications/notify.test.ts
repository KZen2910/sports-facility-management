import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import {
  MAX_PENDING,
  drain,
  getMemoryTransport,
  pendingCount,
  resetNotificationsForTest,
  setRecipientGuardForTest,
  setTransportForTest,
} from "./dispatcher";
import { notify } from "./notify";
import { createRecipientGuard } from "./recipientGuard";
import type { EmailData } from "./templates/types";
import { logger } from "../../lib/logger";

// email TC-052, TC-060, TC-061 (unit, không DB): hàng đợi 500 việc tính cả việc chờ thử lại
// [Q-QA-08], drain / reset, lỗi đồng bộ không lọt ra ngoài, timer unref.

const { loadMock } = vi.hoisted(() => ({ loadMock: vi.fn() }));
// Bước nạp chung (ADR-0042) trả { email, context }; test hàng đợi chỉ cần phần email (context = null)
vi.mock("./event.load", () => ({
  loadEvent: async (...args: unknown[]) => {
    const email = (await loadMock(...args)) as EmailData | null;
    return email === null ? null : { email, context: null };
  },
}));
// Test hàng đợi không cần ảnh QR thật (tạo 500 ảnh PNG làm chậm test)
vi.mock("./checkInQr", () => ({
  buildQrPart: () => Promise.resolve({ entries: [], attachments: [] }),
}));

const start = new Date("2026-11-28T11:00:00.000Z");
// Mỗi việc một tài khoản riêng (userId) → không vướng hạn mức tài khoản 10 / 24 giờ
let nextUserId = 1;
const data = (email = "an@test.local", userId = nextUserId++): EmailData => ({
  kind: "BOOKING_CONFIRMED",
  recipient: {
    email,
    userId,
    isActive: true,
    prefs: { bookingConfirmation: true, selfCancellation: true },
  },
  booking: {
    id: 1,
    startAt: start,
    endAt: new Date(start.getTime() + 90 * 60_000),
    totalPrice: new Prisma.Decimal(270000),
    venueName: "A",
    venueAddress: "B",
    courtName: "C",
    sportName: "D",
  },
  createdAt: new Date("2026-11-25T03:15:00.000Z"),
});

let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
const lines = () =>
  [...info.mock.calls, ...warn.mock.calls].map((c) => String((c as unknown[])[0]));

beforeEach(() => {
  resetNotificationsForTest();
  // mỗi việc một địa chỉ riêng → không vướng hạn mức 20 / 24 giờ
  let n = 0;
  loadMock.mockReset();
  loadMock.mockImplementation(() => Promise.resolve(data(`k${n++}@test.local`)));
  info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
  warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  await drain();
  resetNotificationsForTest();
  vi.restoreAllMocks();
});

describe("email TC-061 – drain / reset", () => {
  it("notify không chờ: trả ngay, việc chạy nền; drain chờ tới khi gửi xong", async () => {
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 1 });
    expect(getMemoryTransport().outbox).toHaveLength(0);
    expect(pendingCount()).toBe(1);
    await drain();
    expect(pendingCount()).toBe(0);
    expect(getMemoryTransport().outbox).toHaveLength(1);
  });

  it("drain chờ cả lần thử lại (không chờ thật 30 giây)", async () => {
    getMemoryTransport().behavior = (_m, attempt) => {
      if (attempt === 1) throw Object.assign(new Error("x"), { code: "ECONNECTION" });
    };
    const startedAt = Date.now();
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 1 });
    await drain();
    expect(Date.now() - startedAt).toBeLessThan(5_000);
    expect(getMemoryTransport().calls).toHaveLength(2);
    expect(getMemoryTransport().outbox).toHaveLength(1);
    expect(lines().some((l) => l.includes("result=sent attempts=2"))).toBe(true);
  });

  it("reset xoá outbox, hàng đợi, bộ đếm hạn mức", async () => {
    loadMock.mockImplementation(() => Promise.resolve(data("same@test.local")));
    for (let i = 0; i < 20; i++) notify({ kind: "BOOKING_CONFIRMED", bookingId: i });
    await drain();
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 21 });
    await drain();
    expect(lines().filter((l) => l.includes("reason=recipient_limit"))).toHaveLength(1);
    resetNotificationsForTest();
    expect(getMemoryTransport().outbox).toHaveLength(0);
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 22 });
    await drain();
    expect(getMemoryTransport().outbox).toHaveLength(1);
  });
});

describe("email TC-060 – hàng đợi tối đa 500 việc, tính cả việc chờ thử lại [Q-QA-08]", () => {
  // 500 người nhận khác nhau > hạn mức tổng 200 / 24 giờ (M-2) → nới hạn mức tổng cho riêng ca này
  beforeEach(() => {
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test", globalLimit: 10_000 }));
  });

  it("transport treo: việc 501 → skipped queue_full; hàng đợi rỗng lại nhận việc mới", async () => {
    expect(MAX_PENDING).toBe(500);
    getMemoryTransport().behavior = () => new Promise<void>(() => undefined);
    for (let i = 0; i < 500; i++) notify({ kind: "BOOKING_CONFIRMED", bookingId: i });
    expect(pendingCount()).toBe(500);
    expect(() => notify({ kind: "BOOKING_CONFIRMED", bookingId: 501 })).not.toThrow();
    expect(lines()).toContain(
      "[email] kind=BOOKING_CONFIRMED ref=booking:501 result=skipped reason=queue_full to=-",
    );
    expect(pendingCount()).toBe(500);
    // drain cho mọi lần gửi treo hết giờ (10 giây) và mọi lần chờ thử lại hết ngay
    await drain();
    expect(pendingCount()).toBe(0);
    getMemoryTransport().behavior = null;
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 502 });
    await drain();
    expect(getMemoryTransport().outbox).toHaveLength(1);
  });

  it("việc đang CHỜ THỬ LẠI vẫn tính vào 500", async () => {
    getMemoryTransport().behavior = () => {
      throw Object.assign(new Error("x"), { code: "ECONNECTION" });
    };
    for (let i = 0; i < 500; i++) notify({ kind: "BOOKING_CONFIRMED", bookingId: i });
    // chờ mọi việc lỗi lần 1 và chuyển sang chờ 30 giây
    await vi.waitFor(() => {
      expect(warn.mock.calls.length).toBeGreaterThanOrEqual(500);
    });
    expect(pendingCount()).toBe(500);
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 999 });
    expect(
      lines().some((l) => l.includes("ref=booking:999 result=skipped reason=queue_full")),
    ).toBe(true);
  });

  it("timer chờ thử lại không giữ tiến trình (unref)", async () => {
    const timers: Array<{ hasRef(): boolean }> = [];
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => {
      const t = realSetTimeout(fn, ms);
      timers.push(t);
      return t;
    }) as typeof setTimeout);
    getMemoryTransport().behavior = (_m, attempt) => {
      if (attempt === 1) throw Object.assign(new Error("x"), { code: "ECONNECTION" });
    };
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 1 });
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalled();
    });
    expect(timers.length).toBeGreaterThan(0);
    expect(timers.every((t) => !t.hasRef())).toBe(true);
  });
});

describe("email TC-052 – lỗi nền không lọt ra ngoài (unit)", () => {
  const unhandled = vi.fn();
  beforeEach(() => {
    unhandled.mockReset();
    process.on("unhandledRejection", unhandled);
  });
  afterEach(() => {
    process.off("unhandledRejection", unhandled);
  });

  it.each([
    [
      "send ném lỗi đồng bộ",
      () => {
        getMemoryTransport().behavior = () => {
          throw new Error("sync");
        };
      },
    ],
    [
      "send reject (bất đồng bộ)",
      () => {
        getMemoryTransport().behavior = () => Promise.reject(new Error("x"));
      },
    ],
    [
      "load ném lỗi",
      () => {
        loadMock.mockImplementation(() => Promise.reject(new Error("db down")));
      },
    ],
    [
      "render ném lỗi (dữ liệu hỏng)",
      () => {
        loadMock.mockImplementation(() =>
          Promise.resolve({ ...data(), booking: null } as unknown as EmailData),
        );
      },
    ],
  ])("%s → log failed, không unhandled rejection", async (_name, arrange) => {
    arrange();
    expect(() => notify({ kind: "BOOKING_CONFIRMED", bookingId: 7 })).not.toThrow();
    await drain();
    // cho Node một vòng để phát hiện unhandled rejection (nếu có)
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    expect(unhandled).not.toHaveBeenCalled();
    expect(lines().some((l) => l.includes("ref=booking:7 result=failed"))).toBe(true);
  });

  it("email TC-063 – chính bước ghi log lỗi cũng ném (L-3) → vẫn không unhandled rejection", async () => {
    loadMock.mockImplementation(() => Promise.reject(new Error("db down")));
    warn.mockImplementation(() => {
      throw new Error("console hỏng");
    });
    expect(() => notify({ kind: "BOOKING_CONFIRMED", bookingId: 8 })).not.toThrow();
    await drain();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    expect(unhandled).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    expect(pendingCount()).toBe(0);
  });

  it("email tắt (transport null): không gửi thư, không log từng việc; bước nạp vẫn chạy cho kênh trong web (ADR-0042)", async () => {
    setTransportForTest(null);
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 1 });
    await drain();
    expect(loadMock).toHaveBeenCalledTimes(1);
    expect(lines()).toEqual([]);
  });

  it("email tắt: sự kiện không có kênh trong web (thư bảo mật) không làm gì cả", async () => {
    setTransportForTest(null);
    notify({ kind: "PASSWORD_CHANGED", userId: 1, changedAt: new Date() });
    expect(pendingCount()).toBe(0);
    await drain();
    expect(loadMock).not.toHaveBeenCalled();
    expect(lines()).toEqual([]);
  });

  it("enqueue ném lỗi bất ngờ → notify vẫn không ném", () => {
    const bad = {
      get kind(): never {
        throw new Error("boom");
      },
    };
    expect(() => notify(bad as never)).not.toThrow();
  });
});

describe("email TC-062 – hết 10 giây phía mình: không thử lại, log timeout_unknown (BUG-01)", () => {
  it("transport treo → đúng 1 lần gửi, failed attempts=1 error=ETIMEOUT_LOCAL reason=timeout_unknown", async () => {
    getMemoryTransport().behavior = () => new Promise<void>(() => undefined);
    notify({ kind: "BOOKING_CONFIRMED", bookingId: 3 });
    await drain();
    expect(getMemoryTransport().calls).toHaveLength(1);
    expect(lines()).toContain(
      "[email] kind=BOOKING_CONFIRMED ref=booking:3 result=failed attempts=1 error=ETIMEOUT_LOCAL reason=timeout_unknown to=k***@test.local",
    );
  });
});
