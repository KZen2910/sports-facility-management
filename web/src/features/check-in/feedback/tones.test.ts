// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { TONES, createTonePlayer } from "./tones";

// ui-polish-2 TC-1357, TC-1358 (AudioContext giả)

type Osc = { type: string; freq: number; start: number; stop: number };

function fakeContext(state: AudioContextState = "running", resume?: () => Promise<void>) {
  const oscs: Osc[] = [];
  const ctx = {
    state,
    currentTime: 10,
    destination: {},
    resume: vi.fn(resume ?? (async () => undefined)),
    suspend: vi.fn(async () => undefined),
    createGain: () => ({
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }),
    createOscillator: () => {
      const osc: Osc = { type: "", freq: 0, start: 0, stop: 0 };
      oscs.push(osc);
      return {
        set type(v: string) {
          osc.type = v;
        },
        frequency: { setValueAtTime: (f: number) => (osc.freq = f) },
        connect: vi.fn(),
        start: (t: number) => (osc.start = t),
        stop: (t: number) => (osc.stop = t),
      };
    },
  };
  const Ctor = vi.fn(function () {
    return ctx;
  });
  return { ctx, oscs, Ctor: Ctor as unknown as new () => AudioContext, ctorMock: Ctor };
}

afterEach(() => {
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
});

describe("createTonePlayer", () => {
  it("TC-1357 success: 2 nốt sine 880 → 1320 Hz, tổng ≤ 0,26 s", () => {
    const f = fakeContext();
    createTonePlayer(() => f.Ctor).play("success");
    expect(f.oscs.map((o) => [o.type, o.freq])).toEqual([
      ["sine", 880],
      ["sine", 1320],
    ]);
    expect(Math.max(...f.oscs.map((o) => o.stop)) - 10).toBeLessThanOrEqual(0.26);
  });

  it("TC-1357 error: 2 nốt triangle 220 Hz, tổng ≤ 0,3 s; khác tiếng thành công", () => {
    const f = fakeContext();
    createTonePlayer(() => f.Ctor).play("error");
    expect(f.oscs.map((o) => [o.type, o.freq])).toEqual([
      ["triangle", 220],
      ["triangle", 220],
    ]);
    expect(Math.max(...f.oscs.map((o) => o.stop)) - 10).toBeLessThanOrEqual(0.3);
    expect(TONES.error).not.toEqual(TONES.success);
  });

  it("TC-1358 lười: chưa gọi unlock / play thì không tạo AudioContext", () => {
    const f = fakeContext();
    createTonePlayer(() => f.Ctor);
    expect(f.ctorMock).not.toHaveBeenCalled();
  });

  it("TC-1358 unlock gọi nhiều lần chỉ tạo 1 context và resume khi suspended", () => {
    const f = fakeContext("suspended");
    const player = createTonePlayer(() => f.Ctor);
    player.unlock();
    player.unlock();
    expect(f.ctorMock).toHaveBeenCalledTimes(1);
    expect(f.ctx.resume).toHaveBeenCalledTimes(2);
  });

  it("suspend: chỉ tạm dừng context đang chạy; chưa có context thì không tạo", () => {
    const none = fakeContext();
    createTonePlayer(() => none.Ctor).suspend();
    expect(none.ctorMock).not.toHaveBeenCalled();

    const running = fakeContext("running");
    const player = createTonePlayer(() => running.Ctor);
    expect(player.isRunning()).toBe(false);
    player.unlock();
    expect(player.isRunning()).toBe(true);
    player.suspend();
    expect(running.ctx.suspend).toHaveBeenCalledTimes(1);

    const suspended = fakeContext("suspended");
    const other = createTonePlayer(() => suspended.Ctor);
    other.unlock();
    other.suspend();
    expect(suspended.ctx.suspend).not.toHaveBeenCalled();
  });

  it("TC-1358 mọi lỗi bị nuốt im lặng: không có AudioContext, constructor ném, resume reject, suspended, tab ẩn", async () => {
    const error = vi.spyOn(console, "error");
    expect(() => createTonePlayer(() => undefined).play("success")).not.toThrow();
    const throwing = createTonePlayer(
      () =>
        function () {
          throw new Error("chặn");
        } as unknown as new () => AudioContext,
    );
    expect(() => throwing.unlock()).not.toThrow();
    expect(() => throwing.play("error")).not.toThrow();

    const rejecting = fakeContext("suspended", () => Promise.reject(new Error("autoplay")));
    const player = createTonePlayer(() => rejecting.Ctor);
    player.unlock();
    await Promise.resolve();
    player.play("success");
    expect(rejecting.oscs).toHaveLength(0); // suspended: không phát

    const hidden = fakeContext();
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    createTonePlayer(() => hidden.Ctor).play("success");
    expect(hidden.oscs).toHaveLength(0);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
