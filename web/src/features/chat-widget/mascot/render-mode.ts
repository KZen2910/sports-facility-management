import { RENDER_STORAGE_KEY } from "../config";

// Chọn Rái Cá 3D hay 2.5D (design chat-widget 4.5). Hàm thuần nhận `env` tiêm vào để test; trình
// duyệt thật dùng browserRenderEnv().

export type RenderMode = "2d" | "3d";

type CanvasLike = { getContext: (id: string, attributes?: Record<string, unknown>) => unknown };

export type RenderEnv = {
  storage: Pick<Storage, "getItem"> | null;
  reducedMotion: boolean;
  navigator: {
    hardwareConcurrency?: number;
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  createCanvas: (() => CanvasLike) | null;
};

/** Máy có từng này nhân CPU trở xuống thì giữ 2.5D (QT-3: BA gợi ý 2, chốt 4). */
export const MAX_WEAK_CORES = 4;
/** RAM (GB) trở xuống là máy yếu; chỉ Chromium có giá trị này. */
export const MAX_WEAK_MEMORY_GB = 2;

function hasWebGL(createCanvas: RenderEnv["createCanvas"]): boolean {
  if (!createCanvas) return false;
  try {
    const canvas = createCanvas();
    // failIfMajorPerformanceCaveat: renderer phần mềm bị coi như không có WebGL
    const attributes = { failIfMajorPerformanceCaveat: true };
    return Boolean(
      canvas.getContext("webgl2", attributes) ?? canvas.getContext("webgl", attributes),
    );
  } catch {
    return false;
  }
}

function readFlag(storage: RenderEnv["storage"]): string | null {
  try {
    return storage?.getItem(RENDER_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function chooseRenderMode(env: RenderEnv): RenderMode {
  if (readFlag(env.storage) === "2d") return "2d";
  if (env.reducedMotion) return "2d";
  if (env.navigator.connection?.saveData === true) return "2d";
  const cores = env.navigator.hardwareConcurrency;
  if (typeof cores === "number" && cores <= MAX_WEAK_CORES) return "2d";
  const memory = env.navigator.deviceMemory;
  if (typeof memory === "number" && memory <= MAX_WEAK_MEMORY_GB) return "2d";
  if (!hasWebGL(env.createCanvas)) return "2d";
  return "3d";
}

/** Môi trường trình duyệt thật cho chooseRenderMode. */
export function browserRenderEnv(reducedMotion: boolean): RenderEnv {
  let storage: RenderEnv["storage"] = null;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  return {
    storage,
    reducedMotion,
    navigator: navigator as RenderEnv["navigator"],
    createCanvas: () => document.createElement("canvas"),
  };
}

/** Ghi cờ "máy không chạy nổi 3D" cho cả tab (lỗi tải, mất context, quá chậm). */
export function rememberTwoD(): void {
  try {
    window.sessionStorage.setItem(RENDER_STORAGE_KEY, "2d");
  } catch {
    // Không ghi được: lần mở sau thử lại 3D, không sao
  }
}

// FPS guard: bỏ 500ms đầu (biên dịch shader), đo 2 giây; trung bình dưới 30 khung / giây → "slow".
export const FPS_WARMUP_MS = 500;
export const FPS_MEASURE_MS = 2000;
export const FPS_MIN = 30;

export type FpsGuard = {
  /** Gọi mỗi khung hình với mốc thời gian (ms). Trả kết luận một lần khi đo xong, ngoài ra null. */
  frame: (now: number) => "ok" | "slow" | null;
  /** Đo lại từ đầu (tab vừa hiện lại: không kết luận "chậm" vì tab bị ẩn). */
  reset: () => void;
};

export function createFpsGuard(): FpsGuard {
  let t0: number | null = null;
  let start: number | null = null;
  let frames = 0;
  let done = false;
  return {
    frame(now) {
      if (done) return null;
      if (t0 === null) {
        t0 = now;
        return null;
      }
      if (now - t0 < FPS_WARMUP_MS) return null;
      if (start === null) {
        start = now;
        frames = 0;
        return null;
      }
      frames += 1;
      const elapsed = now - start;
      if (elapsed < FPS_MEASURE_MS) return null;
      done = true;
      // Dung sai nhỏ cho sai số số thực khi đúng 30 khung / giây
      return frames / (elapsed / 1000) < FPS_MIN - 0.01 ? "slow" : "ok";
    },
    reset() {
      t0 = null;
      start = null;
      frames = 0;
      done = false;
    },
  };
}
