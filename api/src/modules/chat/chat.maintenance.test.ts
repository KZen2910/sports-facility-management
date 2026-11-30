import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createExclusiveRunner, startChatMaintenance } from "./chat.maintenance";

// live-chat TC-145: job không tự chạy khi import app, setInterval có unref, chặn chạy chồng
describe("chat maintenance runner", () => {
  it("live-chat TC-145: job khởi động ở server.ts, không ở app.ts (test import app không tự chạy job)", () => {
    const read = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
    expect(read("app.ts")).not.toContain("startChatMaintenance");
    expect(read("server.ts")).toContain("startChatMaintenance()");
    expect(read("server.ts")).toContain("hub.closeAll()");
  });

  it("live-chat TC-145: gọi 2 lần song song chỉ 1 lần thực thi; lỗi không làm dừng", async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          calls++;
          release = resolve;
        }),
    );
    const tick = createExclusiveRunner(run);
    const first = tick();
    const second = await tick();
    expect(second).toBe(false);
    release();
    expect(await first).toBe(true);
    expect(calls).toBe(1);

    const failing = createExclusiveRunner(() => Promise.reject(new Error("lỗi")));
    expect(await failing()).toBe(true);
    expect(await failing()).toBe(true);
  });

  it("live-chat TC-145: setInterval có unref() và stop() xoá timer", async () => {
    vi.useFakeTimers();
    const run = vi.fn(() => Promise.resolve());
    const job = startChatMaintenance(1000, run);
    await vi.advanceTimersByTimeAsync(3500);
    expect(run).toHaveBeenCalledTimes(3);
    job.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
    const unref = vi.spyOn(globalThis, "setInterval");
    const real = startChatMaintenance(60_000, run);
    const timer = unref.mock.results[0]?.value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
    real.stop();
    unref.mockRestore();
  });
});
