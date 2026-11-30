import type { MascotState } from "./types";

// Ngôn ngữ cơ thể theo trạng thái và thời gian (thuần, không DOM, không three): 2.5D (otter-flat) và
// 3D (three/rig.ts) cùng dùng, nên hai bản chuyển động giống nhau và test được không cần trình duyệt.

export type Pose = {
  /** Nhún thở -1 … 1 (0.25 Hz). */
  bob: number;
  /** Vẫy đuôi -1 … 1. */
  tailWag: number;
  /** Tay phải giơ lên 0 … 1 (vẫy tay). */
  armRaise: number;
  /** Dao động của tay đang giơ -1 … 1. */
  armWave: number;
  /** Tay phải chỉ xuống nút liên kết 0 … 1. */
  armPoint: number;
  /** Tay gãi cằm 0 … 1 (đang nghĩ). */
  chin: number;
  /** Bóng tung lên 0 … 1 (rảnh lâu). */
  toss: number;
  /** Nảy người một lần 0 … 1 (vui). */
  bounce: number;
  /** Gật đầu theo câu -1 … 1. */
  nod: number;
};

export const IDLE_POSE: Pose = {
  bob: 0,
  tailWag: 0,
  armRaise: 0,
  armWave: 0,
  armPoint: 0,
  chin: 0,
  toss: 0,
  bounce: 0,
  nod: 0,
};

/** Rảnh lâu hơn từng này giây thì tung bóng một lần. */
export const TOSS_AFTER_S = 8;
export const TOSS_DURATION_S = 1;
/** Vẫy tay 2 nhịp trong 1,6 giây (WAVE_MS của máy trạng thái). */
export const WAVE_BEATS = 2;
export const WAVE_DURATION_S = 1.6;
const BOUNCE_DURATION_S = 0.5;
const TWO_PI = Math.PI * 2;

/**
 * Tư thế ĐÍCH. `t` là giờ chạy (giây); `tState` là số giây kể từ lúc vào trạng thái hiện tại;
 * `talk` là độ mở miệng đang nói (0 … 1). Khi reducedMotion: không nhún, vẫy đuôi, tung bóng, nảy,
 * gật, dao động tay; tay vẫn giơ / chỉ / gãi cằm để nhìn ra trạng thái.
 */
export function poseAt(
  state: MascotState,
  tState: number,
  t: number,
  reducedMotion: boolean,
  talk = 0,
): Pose {
  const pose: Pose = { ...IDLE_POSE };
  if (state === "wave") pose.armRaise = 1;
  if (state === "point") pose.armPoint = 1;
  if (state === "thinking") pose.chin = 1;
  if (reducedMotion) return pose;

  pose.bob = Math.sin(TWO_PI * 0.25 * t);
  pose.tailWag = 0.25 * Math.sin(TWO_PI * 0.5 * t);
  switch (state) {
    case "idle":
      if (tState >= TOSS_AFTER_S && tState < TOSS_AFTER_S + TOSS_DURATION_S) {
        pose.toss = Math.sin((Math.PI * (tState - TOSS_AFTER_S)) / TOSS_DURATION_S);
      }
      break;
    case "thinking":
      pose.bob *= 0.4;
      break;
    case "talking":
      pose.nod = Math.sin(TWO_PI * 1.4 * t) * Math.min(1, talk + 0.3);
      break;
    case "happy":
      pose.tailWag = Math.sin(TWO_PI * 3 * t);
      if (tState < BOUNCE_DURATION_S)
        pose.bounce = Math.sin((Math.PI * tState) / BOUNCE_DURATION_S);
      break;
    case "sorry":
      pose.bob = 0;
      pose.tailWag = -0.3;
      break;
    case "wave":
      pose.armWave = Math.sin((TWO_PI * WAVE_BEATS * tState) / WAVE_DURATION_S);
      break;
    case "point":
      break;
  }
  return pose;
}

/** Trường thay đổi chậm (đi về đích bằng damp); các trường còn lại là dao động, gán thẳng. */
export const SLOW_POSE_KEYS = [
  "armRaise",
  "armPoint",
  "chin",
] as const satisfies readonly (keyof Pose)[];

/** Góc quay (độ, chiều kim đồng hồ) của tay phải quanh vai: giơ lên khi vẫy, chỉ xuống nút, đưa lên cằm khi nghĩ. */
export function rightArmDegrees(
  pose: Pick<Pose, "armRaise" | "armWave" | "armPoint" | "chin">,
): number {
  return (
    pose.armRaise * -150 + pose.armWave * pose.armRaise * 14 + pose.armPoint * -35 + pose.chin * 112
  );
}
