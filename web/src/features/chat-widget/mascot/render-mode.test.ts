import { describe, expect, it, vi } from "vitest";
import { RENDER_STORAGE_KEY } from "../config";
import {
  FPS_MEASURE_MS,
  FPS_WARMUP_MS,
  chooseRenderMode,
  createFpsGuard,
  type RenderEnv,
} from "./render-mode";

const gl = { ok: true };
const canvasWith = (webgl2: unknown, webgl: unknown) => ({
  getContext: (id: string) => (id === "webgl2" ? webgl2 : webgl),
});

/** ENV-OK: có WebGL2, không reduced-motion, không saveData, 8 nhân, 8 GB, không cờ. */
const envOk = (override: Partial<RenderEnv> = {}): RenderEnv => ({
  storage: { getItem: () => null },
  reducedMotion: false,
  navigator: { hardwareConcurrency: 8, deviceMemory: 8 },
  createCanvas: () => canvasWith(gl, gl),
  ...override,
});

describe("chooseRenderMode (chat-widget TC-129..TC-137)", () => {
  it("TC-129: ENV-OK → 3d", () => {
    expect(chooseRenderMode(envOk())).toBe("3d");
  });

  it("TC-130: cờ 2d trong tab → 2d", () => {
    const storage = { getItem: (k: string) => (k === RENDER_STORAGE_KEY ? "2d" : null) };
    expect(chooseRenderMode(envOk({ storage }))).toBe("2d");
  });

  it("TC-131: reduced-motion → 2d", () => {
    expect(chooseRenderMode(envOk({ reducedMotion: true }))).toBe("2d");
  });

  it("TC-132: saveData → 2d; không có connection thì bỏ qua", () => {
    expect(
      chooseRenderMode(
        envOk({ navigator: { hardwareConcurrency: 8, connection: { saveData: true } } }),
      ),
    ).toBe("2d");
    expect(chooseRenderMode(envOk({ navigator: { hardwareConcurrency: 8 } }))).toBe("3d");
    expect(
      chooseRenderMode(
        envOk({ navigator: { hardwareConcurrency: 8, connection: { saveData: false } } }),
      ),
    ).toBe("3d");
  });

  it.each([
    [1, "2d"],
    [2, "2d"],
    [4, "2d"],
    [5, "3d"],
    [8, "3d"],
    [undefined, "3d"],
  ] as const)("TC-133: hardwareConcurrency %s → %s", (cores, expected) => {
    expect(chooseRenderMode(envOk({ navigator: { hardwareConcurrency: cores } }))).toBe(expected);
  });

  it.each([
    [0.5, "2d"],
    [1, "2d"],
    [2, "2d"],
    [4, "3d"],
    [8, "3d"],
    [undefined, "3d"],
  ] as const)("TC-134: deviceMemory %s → %s", (memory, expected) => {
    expect(chooseRenderMode(envOk({ navigator: { deviceMemory: memory } }))).toBe(expected);
  });

  it("TC-135: không có WebGL / getContext ném lỗi / canvas không có getContext → 2d", () => {
    expect(chooseRenderMode(envOk({ createCanvas: () => canvasWith(null, null) }))).toBe("2d");
    expect(chooseRenderMode(envOk({ createCanvas: () => canvasWith(null, gl) }))).toBe("3d");
    expect(
      chooseRenderMode(
        envOk({
          createCanvas: () => ({
            getContext: () => {
              throw new Error("boom");
            },
          }),
        }),
      ),
    ).toBe("2d");
    expect(
      chooseRenderMode(
        envOk({ createCanvas: () => ({}) as unknown as { getContext: () => null } }),
      ),
    ).toBe("2d");
    expect(chooseRenderMode(envOk({ createCanvas: null }))).toBe("2d");
  });

  it("TC-136: getContext gọi với failIfMajorPerformanceCaveat: true", () => {
    const getContext = vi.fn().mockReturnValue(null);
    chooseRenderMode(envOk({ createCanvas: () => ({ getContext }) }));
    expect(getContext).toHaveBeenCalledWith("webgl2", { failIfMajorPerformanceCaveat: true });
    expect(getContext).toHaveBeenCalledWith("webgl", { failIfMajorPerformanceCaveat: true });
  });

  it("TC-137: sessionStorage.getItem ném lỗi → coi như chưa có cờ, vẫn kiểm điều kiện khác", () => {
    const storage = {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };
    expect(chooseRenderMode(envOk({ storage }))).toBe("3d");
    expect(chooseRenderMode(envOk({ storage, reducedMotion: true }))).toBe("2d");
  });
});

/** Mô phỏng khung hình đều nhau trong `ms` mili giây; trả kết luận đầu tiên. */
function run(fps: number, ms = FPS_WARMUP_MS + FPS_MEASURE_MS + 200, startAt = 1000) {
  const guard = createFpsGuard();
  const step = 1000 / fps;
  for (let t = 0; t <= ms; t += step) {
    const verdict = guard.frame(startAt + t);
    if (verdict) return verdict;
  }
  return null;
}

describe("createFpsGuard (TC-138)", () => {
  it("60 và 30 khung / giây: ổn", () => {
    expect(run(60)).toBe("ok");
    expect(run(30)).toBe("ok");
  });

  it("29 và 15 khung / giây: slow", () => {
    expect(run(29)).toBe("slow");
    expect(run(15)).toBe("slow");
  });

  it("kẹt 400ms trong 500ms đầu (biên dịch shader) không bị tính", () => {
    const guard = createFpsGuard();
    guard.frame(1000);
    guard.frame(1400); // kẹt 400ms, vẫn trong warm-up
    let verdict: ReturnType<typeof guard.frame> = null;
    for (
      let t = 1500;
      t <= 1000 + FPS_WARMUP_MS + FPS_MEASURE_MS + 200 && !verdict;
      t += 1000 / 60
    ) {
      verdict = guard.frame(t);
    }
    expect(verdict).toBe("ok");
  });

  it("chưa đủ thời gian đo thì chưa kết luận; sau khi kết luận không báo lại", () => {
    const guard = createFpsGuard();
    expect(run(15, 1500)).toBeNull();
    let count = 0;
    for (let t = 0; t < 8000; t += 33) if (guard.frame(1000 + t)) count += 1;
    expect(count).toBe(1);
  });

  it("reset (tab vừa hiện lại) đo lại từ đầu: khoảng ẩn tab không bị tính là chậm", () => {
    const guard = createFpsGuard();
    guard.frame(1000);
    guard.frame(1600);
    guard.frame(1633);
    guard.reset(); // tab ẩn 10 giây
    expect(guard.frame(12000)).toBeNull();
    let verdict: ReturnType<typeof guard.frame> = null;
    for (let t = 12016; t < 16000 && !verdict; t += 16.7) verdict = guard.frame(t);
    expect(verdict).toBe("ok");
  });
});
