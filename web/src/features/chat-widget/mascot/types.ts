import type { ComponentType, RefObject } from "react";

export const MASCOT_STATES = [
  "idle",
  "thinking",
  "talking",
  "happy",
  "sorry",
  "wave",
  "point",
] as const;
export type MascotState = (typeof MASCOT_STATES)[number];

/** Tham số mặt + thân, chuẩn hoá, dùng chung cho 2.5D và 3D. */
export type FaceParams = {
  /** 0 nhắm … 1 mở (chớp mắt kéo về 0 trong 120ms). */
  eyeOpen: number;
  /** -1 cau … 1 nhướng. */
  browRaise: number;
  /** -1 buồn (đầu trong cao) … 1 tức (đầu trong thấp). */
  browTilt: number;
  /** 0 … 1. */
  mouthOpen: number;
  /** -1 mếu … 1 cười. */
  mouthCurve: number;
  /** 0 dựng … 1 cụp. */
  earDroop: number;
  /** 0 … 1 (giọt mồ hôi). */
  sweat: number;
  /** 0 … 1. */
  blush: number;
  /** Radian, -0.3 … 0.3. */
  headTilt: number;
};

/** Hướng nhìn, mỗi trục -1 … 1. */
export type Gaze = { x: number; y: number };

/** Dữ liệu đổi theo thời gian thực, đọc trong vòng vẽ (không gây render lại React). */
export type MascotLive = {
  /** Độ mở miệng khi đang trả lời (mouthForChar của ký tự vừa hiện). */
  talk: number;
  /** Hướng nhìn theo chuột; null = nhìn thẳng. */
  gaze: Gaze | null;
};

export type FailureReason = "load" | "context-lost" | "slow";

export type MascotProps = {
  state: MascotState;
  liveRef: RefObject<MascotLive>;
  reducedMotion: boolean;
  theme: "light" | "dark";
  /** 3D: đã vẽ khung hình đầu. */
  onReady?: () => void;
  onFailure?: (reason: FailureReason) => void;
};

export type MascotSkin = {
  id: string;
  displayName: string;
  expressions: Record<MascotState, FaceParams>;
  /** Icon nút nổi (tầng 0). */
  Badge: ComponentType;
  /** Bản 2.5D (tầng 1). */
  Flat: ComponentType<MascotProps>;
  /** Bản 3D (tầng 2); không có thì chỉ 2.5D. */
  load3D?: () => Promise<{ default: ComponentType<MascotProps> }>;
};
