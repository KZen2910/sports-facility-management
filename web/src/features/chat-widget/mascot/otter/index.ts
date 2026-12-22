import { EXPRESSIONS } from "../expression";
import type { MascotSkin } from "../types";
import { OtterBadge } from "./otter-badge";
import { OtterFlat } from "./otter-flat";

/** Linh vật Rái Cá (phương án A, ôm bóng). Chỉ còn bản 2.5D (SVG); bản 3D đã gỡ. */
export const otterSkin: MascotSkin = {
  id: "otter",
  displayName: "Rái Cá",
  expressions: EXPRESSIONS,
  Badge: OtterBadge,
  Flat: OtterFlat,
};
