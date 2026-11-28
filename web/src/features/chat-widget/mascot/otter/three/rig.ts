import type { Pose } from "../../pose";
import { rightArmDegrees } from "../../pose";
import type { FaceParams, Gaze } from "../../types";

// Từ tham số mặt + tư thế + hướng nhìn ra số đo của từng bộ phận trong cảnh 3D (radian, đơn vị cảnh).
// Hàm thuần, KHÔNG import three nên test được trong môi trường node. otter-model.tsx chỉ việc gán các
// số này vào mesh mỗi khung hình.

export type Rig = {
  /** Dịch cả nhân vật lên xuống (nhún thở + nảy). */
  bodyY: number;
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  earLeftRotZ: number;
  earRightRotZ: number;
  earDropY: number;
  eyeScaleY: number;
  eyeOffsetX: number;
  eyeOffsetY: number;
  browY: number;
  browLeftRotZ: number;
  browRightRotZ: number;
  mouthOpenScaleY: number;
  mouthCurveScaleY: number;
  /** true: cung miệng hướng xuống (cười); false: hướng lên (mếu). */
  mouthSmile: boolean;
  blushOpacity: number;
  sweatOpacity: number;
  tailRotY: number;
  rightArmRotZ: number;
  ballY: number;
};

const DEG = Math.PI / 180;

export function rigFor({ face, pose, gaze }: { face: FaceParams; pose: Pose; gaze: Gaze }): Rig {
  return {
    bodyY: pose.bob * 0.03 + pose.bounce * 0.25,
    // Chiều quay 3D ngược chiều CSS: headTilt dương (nghiêng sang phải trong 2.5D) = quay âm quanh z
    headRotX: pose.nod * 0.06 + gaze.y * 0.08,
    headRotY: gaze.x * 0.14,
    headRotZ: -face.headTilt,
    earLeftRotZ: face.earDroop * 0.9,
    earRightRotZ: -face.earDroop * 0.9,
    earDropY: -face.earDroop * 0.25,
    eyeScaleY: Math.max(0.08, face.eyeOpen),
    eyeOffsetX: gaze.x * 0.05,
    eyeOffsetY: -gaze.y * 0.04,
    browY: 0.55 + face.browRaise * 0.12,
    browLeftRotZ: -face.browTilt * 0.4,
    browRightRotZ: face.browTilt * 0.4,
    mouthOpenScaleY: Math.max(0.001, face.mouthOpen),
    mouthCurveScaleY: Math.max(0.05, Math.abs(face.mouthCurve)),
    mouthSmile: face.mouthCurve >= 0,
    blushOpacity: face.blush * 0.7,
    sweatOpacity: face.sweat,
    tailRotY: pose.tailWag * 0.5,
    rightArmRotZ: -rightArmDegrees(pose) * DEG,
    ballY: pose.toss * 0.8,
  };
}
