import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../../lib/errors";
import { type PreviewStore, createPreviewStore, newPreviewId } from "./imports.store";

// excel-import TC-E01..E08 (unit): kho bản xem trước trong bộ nhớ.

const parsed = { courtRows: [], priceRows: [] };
const input = (userId: number) => ({
  userId,
  venueId: 7,
  parsed,
  planKey: "k",
  newSportIds: [1],
});
const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (err) {
    return err instanceof AppError ? `${err.status} ${err.code}` : "khác";
  }
  return undefined;
};

let clock = 1_000;
const stores: PreviewStore[] = [];
const make = (options: Parameters<typeof createPreviewStore>[0] = {}) => {
  const store = createPreviewStore({ now: () => clock, ...options });
  stores.push(store);
  return store;
};
afterEach(() => {
  for (const s of stores.splice(0)) s.stop();
  clock = 1_000;
  vi.useRealTimers();
});

describe("excel-import TC-E01: take đồng bộ", () => {
  it("hai lần cùng tick: lần 1 lấy được, lần 2 → 409 IMPORT_IN_PROGRESS", () => {
    const store = make();
    const { previewId } = store.put(input(1));
    expect(codeOf(() => store.take(previewId, 1))).toBeUndefined();
    expect(codeOf(() => store.take(previewId, 1))).toBe("409 IMPORT_IN_PROGRESS");
  });
});

describe("excel-import TC-E02: 30 phút, hết hạn khi now ≥ expiresAt", () => {
  it("+29:59 lấy được; +30:00 hết hạn; expiresAt = put + 30 phút", () => {
    const store = make();
    const a = store.put(input(1));
    expect(a.expiresAt.getTime()).toBe(clock + 30 * 60_000);
    clock += 30 * 60_000 - 1000;
    expect(codeOf(() => store.take(a.previewId, 1))).toBeUndefined();
    const b = store.put(input(2));
    clock += 30 * 60_000;
    expect(codeOf(() => store.take(b.previewId, 2))).toBe("410 IMPORT_PREVIEW_EXPIRED");
  });
});

describe("excel-import TC-E03: không dò được token", () => {
  it("của người khác, không có, hết hạn, đã xong → cùng một lỗi; bản của người khác còn READY", () => {
    const store = make();
    const mine = store.put(input(1));
    const gone = store.put(input(2));
    store.remove(gone.previewId);
    const old = store.put(input(3));
    clock += 31 * 60_000;
    const expired = codeOf(() => store.take(old.previewId, 3));
    const fresh = store.put(input(1));
    const messages = [
      () => store.take(fresh.previewId, 99),
      () => store.take("A".repeat(22), 1),
      () => store.take(old.previewId, 3),
      () => store.take(gone.previewId, 2),
    ].map((fn) => {
      try {
        fn();
        return "ok";
      } catch (err) {
        return err instanceof AppError ? `${err.code}|${err.message}` : "khác";
      }
    });
    expect(new Set(messages).size).toBe(1);
    expect(messages[0]).toBe(
      "IMPORT_PREVIEW_EXPIRED|Bản xem trước đã hết hạn, vui lòng tải lại file",
    );
    expect(expired).toBe("410 IMPORT_PREVIEW_EXPIRED");
    expect(codeOf(() => store.take(fresh.previewId, 1))).toBeUndefined();
    expect(mine.previewId).not.toBe(fresh.previewId);
  });
});

describe("excel-import TC-E04, E05: một bản mỗi tài khoản, trần 50", () => {
  it("TC-E04: put lần 2 xoá bản cũ của chính tài khoản, không đụng tài khoản khác", () => {
    const store = make();
    const a1 = store.put(input(1));
    const b1 = store.put(input(2));
    const a2 = store.put(input(1));
    expect(codeOf(() => store.take(a1.previewId, 1))).toBe("410 IMPORT_PREVIEW_EXPIRED");
    expect(codeOf(() => store.take(a2.previewId, 1))).toBeUndefined();
    expect(codeOf(() => store.take(b1.previewId, 2))).toBeUndefined();
  });

  it("TC-E05: 51 tài khoản → còn 50, bỏ bản cũ nhất; bản IN_FLIGHT không bị bỏ nhầm", () => {
    const store = make();
    const first = store.put(input(1));
    store.take(first.previewId, 1); // IN_FLIGHT
    const ids = Array.from({ length: 49 }, (_, i) => store.put(input(i + 2)).previewId);
    expect(store.size).toBe(50);
    store.put(input(100));
    expect(store.size).toBe(50);
    // người cũ nhất READY (user 2) bị bỏ; IN_FLIGHT của user 1 còn
    expect(codeOf(() => store.take(ids[0] ?? "", 2))).toBe("410 IMPORT_PREVIEW_EXPIRED");
    expect(codeOf(() => store.take(first.previewId, 1))).toBe("409 IMPORT_IN_PROGRESS");
  });
});

describe("excel-import TC-E06, E07: trả về, xoá, dọn rác", () => {
  it("TC-E06: release → READY lấy lại được; remove → không còn", () => {
    const store = make();
    const a = store.put(input(1));
    store.take(a.previewId, 1);
    store.release(a.previewId);
    expect(codeOf(() => store.take(a.previewId, 1))).toBeUndefined();
    store.remove(a.previewId);
    expect(codeOf(() => store.take(a.previewId, 1))).toBe("410 IMPORT_PREVIEW_EXPIRED");
    expect(store.size).toBe(0);
  });

  it("TC-E07: setInterval dọn mỗi phút và được unref", () => {
    vi.useFakeTimers();
    const unref = vi.spyOn(global, "setInterval");
    const store = make({ sweepEveryMs: 60_000 });
    const timer = unref.mock.results[0]?.value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
    store.put(input(1));
    store.put(input(2));
    clock += 31 * 60_000;
    vi.advanceTimersByTime(60_000);
    expect(store.size).toBe(0);
    unref.mockRestore();
  });

  it("bản IN_FLIGHT không bị dọn dù đã quá hạn", () => {
    const store = make();
    const a = store.put(input(1));
    store.take(a.previewId, 1);
    clock += 31 * 60_000;
    store.sweep();
    expect(store.size).toBe(1);
  });
});

describe("excel-import TC-E08: previewId", () => {
  it("10.000 id: 22 ký tự base64url, không trùng; dùng randomBytes, không Math.random", () => {
    const random = vi.spyOn(Math, "random");
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const id = newPreviewId();
      expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
      seen.add(id);
    }
    expect(seen.size).toBe(10_000);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});
