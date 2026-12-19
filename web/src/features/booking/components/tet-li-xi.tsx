import type { ReactNode } from "react";
import "./tet-li-xi.css";

// Bao lì xì chủ đề Tết bọc thông tin đơn ở màn hình đặt sân thành công (tet-theme BR-09, design 4.6).
// MỘT DOM: bọc chính `<dl>` thông tin đơn (con trực tiếp), không chép thông tin lần hai. Ngoài mùa, hoặc
// ở mức "chỉ nút gạt", lớp bọc không có kiểu dáng gì và các phần tử phụ bị ẩn. Trạng thái cuối là mặc
// định: thiệp mở, đủ thông tin (tet-li-xi.css). `<dl>` không bao giờ aria-hidden / ẩn. Hoạt cảnh bao rơi
// + nút "Mở lì xì" là đợt hiệu ứng sau; chữ câu chúc là chữ thật.

export const TET_LI_XI_WISH = "Năm mới bình an, ra sân là thắng!";

export function TetLiXi({ children }: { children: ReactNode }) {
  return (
    <div data-tet-lixi="" className="relative w-full">
      <span aria-hidden="true" data-season-deco="tet-lixi-lid" className="hidden" />
      {children}
      <p data-season-part="tet" data-tet-wish="" className="hidden text-sm">
        {TET_LI_XI_WISH}
      </p>
    </div>
  );
}
