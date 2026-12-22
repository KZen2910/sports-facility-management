import { isMascot3dEnabled } from "../../config";
import { EXPRESSIONS } from "../expression";
import type { MascotSkin } from "../types";
import { OtterBadge } from "./otter-badge";
import { OtterFlat } from "./otter-flat";

/**
 * Linh vật Rái Cá (phương án A, ôm bóng). Tầng 2 (3D) chỉ nạp khi có yêu cầu: load3D là import động.
 * NEXT_PUBLIC_MASCOT_3D không phải true/1/on (mặc định) thì bỏ load3D: khung linh vật luôn ở 2.5D (mascot-stage xử lý sẵn).
 * Phải viết đúng `process.env.NEXT_PUBLIC_MASCOT_3D` để Next thay giá trị lúc build.
 */
export const otterSkin: MascotSkin = {
  id: "otter",
  displayName: "Rái Cá",
  expressions: EXPRESSIONS,
  Badge: OtterBadge,
  Flat: OtterFlat,
  ...(isMascot3dEnabled(process.env.NEXT_PUBLIC_MASCOT_3D)
    ? { load3D: () => import("./three/otter-3d") }
    : {}),
};
