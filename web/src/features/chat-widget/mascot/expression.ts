import type { FaceParams, Gaze, MascotState } from "./types";

// Bảng biểu cảm cho 7 trạng thái (design chat-widget 4.5; số khớp bảng biểu cảm Figma rai-ca/bieu-cam)
// cùng các hàm làm mượt dùng chung cho 2.5D và 3D.

const face = (partial: Partial<FaceParams>): FaceParams => ({
  eyeOpen: 1,
  browRaise: 0,
  browTilt: 0,
  mouthOpen: 0,
  mouthCurve: 0,
  earDroop: 0,
  sweat: 0,
  blush: 0,
  headTilt: 0,
  ...partial,
});

export const EXPRESSIONS: Record<MascotState, FaceParams> = {
  idle: face({ mouthCurve: 0.4 }),
  thinking: face({ eyeOpen: 0.8, browRaise: 0.4, earDroop: 0.1, headTilt: 0.2 }),
  // mouthOpen thật của trạng thái này đến từ liveRef.talk (mouthForChar); 0.25 là giá trị nghỉ
  talking: face({ browRaise: 0.2, mouthOpen: 0.25, mouthCurve: 0.3 }),
  happy: face({ eyeOpen: 0.6, browRaise: 0.5, mouthOpen: 0.4, mouthCurve: 1, blush: 0.6 }),
  sorry: face({
    eyeOpen: 0.9,
    browRaise: 0.3,
    browTilt: -0.8,
    mouthOpen: 0.1,
    mouthCurve: -0.5,
    earDroop: 1,
    sweat: 1,
    headTilt: -0.15,
  }),
  wave: face({ browRaise: 0.5, mouthOpen: 0.3, mouthCurve: 0.9, headTilt: 0.1 }),
  point: face({ browRaise: 0.3, mouthOpen: 0.1, mouthCurve: 0.6 }),
};

/** Tốc độ làm mượt (lambda): mặt nhanh hơn thân. */
export const FACE_LAMBDA = 10;
export const BODY_LAMBDA = 6;
/** Chặn dt để tab quay lại không làm hình nhảy giật. */
export const MAX_DT = 0.1;

/** Đi từ `current` về `target` theo hàm mũ; dt chặn trong [0, MAX_DT]. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  const step = Math.min(Math.max(dt, 0), MAX_DT);
  return target + (current - target) * Math.exp(-lambda * step);
}

export function dampFace(
  current: FaceParams,
  target: FaceParams,
  lambda: number,
  dt: number,
): FaceParams {
  const next = { ...current };
  for (const key of Object.keys(target) as (keyof FaceParams)[]) {
    next[key] = damp(current[key], target[key], lambda, dt);
  }
  return next;
}

/** Độ mở miệng theo ký tự đang hiện (BR-04): nguyên âm rộng 0.8 / hẹp 0.5, phụ âm 0.25, trắng 0. */
const WIDE = new Set("aăâoôơ");
const NARROW = new Set("eêiuưy");
export function mouthForChar(ch: string): number {
  if (ch === "") return 0;
  const lower = ch.toLowerCase().normalize("NFC");
  if (lower.trim() === "" || /[\p{P}\p{S}]/u.test(lower)) return 0;
  // Bỏ dấu thanh (á à ả ã ạ …) nhưng giữ ă â ê ô ơ ư để phân nhóm
  const base = lower
    .normalize("NFD")
    .replace(/[\u0300\u0301\u0303\u0309\u0323]/g, "")
    .normalize("NFC");
  if (WIDE.has(base)) return 0.8;
  if (NARROW.has(base)) return 0.5;
  return 0.25;
}

/** Hướng nhìn đích: nghĩ thì liếc lên, chỉ tay thì nhìn xuống nút, còn lại theo chuột (hoặc thẳng). */
export function gazeTarget(state: MascotState, mouse: Gaze | null): Gaze {
  if (state === "thinking") return { x: 0.3, y: -0.8 };
  if (state === "point") return { x: 0, y: 0.8 };
  return mouse ?? { x: 0, y: 0 };
}
