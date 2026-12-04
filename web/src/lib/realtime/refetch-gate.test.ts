import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRefetchGate,
  RATE_LIMIT_BLOCK_MS,
  REFRESH_JITTER_MS,
  REFRESH_WINDOW_MS,
} from "./refetch-gate";

// realtime-slots TC-I01..I05 (bộ gộp làm mới): sự kiện đầu chạy sau 0–1 giây, các sự kiện sau gộp một
// lần ở cuối cửa sổ 10 giây, `ready` / focus không tính vào cửa sổ, đổi ngày đặt lại, 429 lùi 60 giây.

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T02:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

const make = (random = () => 0) => {
  const run = vi.fn();
  return { run, gate: createRefetchGate({ run, random }) };
};

describe("realtime-slots createRefetchGate", () => {
  it("TC-I01: jitter là một hằng số có tên 0–1 giây; sự kiện đầu chạy sau 0 / 500 / 999 ms", () => {
    expect(REFRESH_JITTER_MS).toBe(1000);
    for (const [random, expected] of [
      [0, 0],
      [0.5, 500],
      [0.999, 999],
    ] as const) {
      const { run, gate } = make(() => random);
      gate.trigger();
      if (expected > 0) {
        vi.advanceTimersByTime(expected - 1);
        expect(run).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
      } else {
        vi.advanceTimersByTime(0);
      }
      expect(run).toHaveBeenCalledTimes(1);
      gate.dispose();
    }
  });

  it("TC-I02: 5 sự kiện trong 10 giây sau lần chạy đầu gộp thành MỘT lần ở cuối cửa sổ", () => {
    const { run, gate } = make(() => 0.5);
    gate.trigger();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i += 1) {
      vi.advanceTimersByTime(1000);
      gate.trigger();
    }
    // 5,5 giây từ lần chạy đầu: chưa chạy lần hai
    expect(run).toHaveBeenCalledTimes(1);
    // Lần chạy đầu ở 500 ms; cửa sổ tới 10.500 ms, cộng jitter 500 ms: lần hai ở 11.000 ms
    vi.advanceTimersByTime(500 + REFRESH_WINDOW_MS + 500 - 5500 - 1);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(2);
    // Không bỏ lần cuối, không chạy thừa
    vi.advanceTimersByTime(60_000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("TC-I03: mô phỏng 15 phút mỗi giây một sự kiện + 10 lần xoay → ≤ 110 request", () => {
    const run = vi.fn();
    const gate = createRefetchGate({ run, random: () => 0.999 });
    let updateRuns = 0;
    let readyRuns = 0;
    for (let second = 0; second < 900; second += 1) {
      gate.trigger();
      // Mỗi 90 giây một lần xoay: nối lại xong → `ready` làm mới ngay (không qua cửa sổ gộp)
      if (second > 0 && second % 90 === 0) {
        readyRuns += 1;
        gate.now();
      }
      vi.advanceTimersByTime(1000);
    }
    updateRuns = run.mock.calls.length - readyRuns;
    const streamOpens = 10;
    expect(updateRuns).toBeLessThanOrEqual(90);
    expect(run.mock.calls.length + streamOpens).toBeLessThanOrEqual(110);
  });

  it("TC-I04: `now()` (ready / focus) không tính vào cửa sổ: sự kiện ngay sau vẫn chạy sau 0–1 giây", () => {
    const { run, gate } = make(() => 0.5);
    gate.now();
    expect(run).toHaveBeenCalledTimes(1);
    gate.trigger();
    vi.advanceTimersByTime(499);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("TC-I05: đổi ngày đặt lại, không tải lại cho ngày cũ", () => {
    const { run, gate } = make(() => 0);
    gate.trigger();
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(1);
    gate.trigger(); // hẹn cuối cửa sổ
    gate.reset();
    vi.advanceTimersByTime(20_000);
    expect(run).toHaveBeenCalledTimes(1);
    // Sau reset: sự kiện của ngày mới chạy ngay trong 0–1 giây (không phải chờ cửa sổ cũ)
    gate.trigger();
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("429: mọi lần làm mới sau (sự kiện, ready, 60 giây) không sớm hơn 60 giây kể từ lần 429", () => {
    const { run, gate } = make(() => 0);
    gate.block(RATE_LIMIT_BLOCK_MS);
    gate.trigger();
    gate.now();
    vi.advanceTimersByTime(RATE_LIMIT_BLOCK_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    // Hết chặn: bình thường lại
    gate.now();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("429 đến khi đã hẹn một lần sớm hơn: dời lần hẹn tới hết chặn", () => {
    const { run, gate } = make(() => 0.5);
    gate.trigger();
    gate.block(RATE_LIMIT_BLOCK_MS);
    vi.advanceTimersByTime(RATE_LIMIT_BLOCK_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(501);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("`now()` huỷ lần gộp đang hẹn (lần làm mới này đã gồm thay đổi đó): không chạy thừa", () => {
    const { run, gate } = make(() => 0.5);
    gate.trigger(); // hẹn sau 500 ms
    gate.now();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("`now()` bị dời vì chặn 429 KHÔNG tính vào cửa sổ gộp: sự kiện sau đó vẫn chạy sau 0–1 giây", () => {
    const { run, gate } = make(() => 0);
    gate.block(RATE_LIMIT_BLOCK_MS);
    gate.now();
    vi.advanceTimersByTime(RATE_LIMIT_BLOCK_MS);
    expect(run).toHaveBeenCalledTimes(1);
    gate.trigger();
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(2); // không phải chờ thêm 10 giây
  });

  it("chặn 429 kéo dài thêm thì lần `now()` đã hẹn cũng dời theo", () => {
    const { run, gate } = make(() => 0);
    gate.block(30_000);
    gate.now();
    vi.advanceTimersByTime(20_000);
    gate.block(RATE_LIMIT_BLOCK_MS);
    vi.advanceTimersByTime(30_000);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("dispose: không chạy nữa", () => {
    const { run, gate } = make();
    gate.trigger();
    gate.dispose();
    gate.now();
    gate.trigger();
    vi.advanceTimersByTime(60_000);
    expect(run).not.toHaveBeenCalled();
  });
});
