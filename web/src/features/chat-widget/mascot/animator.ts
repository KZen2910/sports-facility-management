import { BODY_LAMBDA, FACE_LAMBDA, damp, dampFace, gazeTarget } from "./expression";
import { IDLE_POSE, SLOW_POSE_KEYS, poseAt, type Pose } from "./pose";
import type { FaceParams, Gaze, MascotLive, MascotState } from "./types";

// Bộ chuyển động dùng chung cho 2.5D và 3D: mỗi khung hình đi mặt và thân về đích bằng damp, thêm
// chớp mắt ngẫu nhiên. Thuần (không DOM); `random` tiêm vào để test.

const BLINK_DURATION_S = 0.12;
const BLINK_MIN_S = 2.5;
const BLINK_MAX_S = 5;

export type StepInput = {
  dt: number;
  /** Giờ chạy (giây). */
  t: number;
  state: MascotState;
  /** Số giây kể từ lúc vào trạng thái. */
  tState: number;
  reducedMotion: boolean;
  live: MascotLive;
};

export class MascotAnimator {
  /** Tham số mặt hiện tại (chưa tính chớp mắt). */
  face: FaceParams;
  /** Tham số mặt để vẽ: face + chớp mắt. */
  view: FaceParams;
  pose: Pose = { ...IDLE_POSE };
  gaze: Gaze = { x: 0, y: 0 };
  private nextBlinkAt: number | null = null;
  private blinkStart = -1;

  constructor(
    private readonly expressions: Record<MascotState, FaceParams>,
    initial: MascotState = "idle",
    private readonly random: () => number = Math.random,
  ) {
    this.face = { ...expressions[initial] };
    this.view = { ...this.face };
  }

  step({ dt, t, state, tState, reducedMotion, live }: StepInput): void {
    const target: FaceParams = { ...this.expressions[state] };
    if (state === "talking") target.mouthOpen = live.talk;
    const poseTarget = poseAt(state, tState, t, reducedMotion, live.talk);
    const gaze = gazeTarget(state, live.gaze);

    if (reducedMotion) {
      // Không chuyển động: gán thẳng đích, vẫn đổi biểu cảm
      this.face = target;
      this.pose = poseTarget;
      this.gaze = gaze;
      this.view = { ...this.face };
      return;
    }

    this.face = dampFace(this.face, target, FACE_LAMBDA, dt);
    const next: Pose = { ...poseTarget };
    for (const key of SLOW_POSE_KEYS)
      next[key] = damp(this.pose[key], poseTarget[key], BODY_LAMBDA, dt);
    this.pose = next;
    this.gaze = {
      x: damp(this.gaze.x, gaze.x, FACE_LAMBDA, dt),
      y: damp(this.gaze.y, gaze.y, FACE_LAMBDA, dt),
    };
    this.view = { ...this.face, eyeOpen: this.face.eyeOpen * this.blinkFactor(t) };
  }

  /** 1 = mở, 0 = nhắm hẳn; chớp trong 120ms, cách nhau 2,5–5 giây. */
  private blinkFactor(t: number): number {
    if (this.nextBlinkAt === null) {
      this.nextBlinkAt = t + BLINK_MIN_S + this.random() * (BLINK_MAX_S - BLINK_MIN_S);
    }
    if (this.blinkStart < 0 && t >= this.nextBlinkAt) this.blinkStart = t;
    if (this.blinkStart < 0) return 1;
    const p = (t - this.blinkStart) / BLINK_DURATION_S;
    if (p >= 1) {
      this.blinkStart = -1;
      this.nextBlinkAt = t + BLINK_MIN_S + this.random() * (BLINK_MAX_S - BLINK_MIN_S);
      return 1;
    }
    return 1 - Math.sin(Math.PI * p);
  }
}
