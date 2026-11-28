import { otterSkin } from "./otter";

// Linh vật đang dùng ở tầng 1 (khung chat). Đổi linh vật = thêm một MascotSkin khác và đổi dòng này
// cùng dòng ở active-badge.ts (tầng 0 chỉ được nạp huy hiệu tĩnh, không nạp cả skin) (BR-15c).
export const ACTIVE_SKIN = otterSkin;
