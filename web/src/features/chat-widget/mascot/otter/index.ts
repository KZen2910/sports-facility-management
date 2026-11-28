import { EXPRESSIONS } from "../expression";
import type { MascotSkin } from "../types";
import { OtterBadge } from "./otter-badge";
import { OtterFlat } from "./otter-flat";

/** Linh vật Rái Cá (phương án A, ôm bóng). Tầng 2 (3D) chỉ nạp khi có yêu cầu: load3D là import động. */
export const otterSkin: MascotSkin = {
  id: "otter",
  displayName: "Rái Cá",
  expressions: EXPRESSIONS,
  Badge: OtterBadge,
  Flat: OtterFlat,
  load3D: () => import("./three/otter-3d"),
};
