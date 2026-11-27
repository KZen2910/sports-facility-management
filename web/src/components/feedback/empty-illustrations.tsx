import type { ReactNode, SVGProps } from "react";

// Hình minh hoạ cho trạng thái rỗng (đợt 4, mục 4.6): nét mảnh màu chính nhạt, phong cách "vạch sân"
// (design-direction mục 4). SVG nội tuyến, không ảnh; `aria-hidden` vì chỉ để trang trí.

export type EmptyIllustration = "calendar" | "search" | "tasks" | "general";

const SVG_PROPS: SVGProps<SVGSVGElement> = {
  viewBox: "0 0 160 120",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
};

/** Mặt sân nhìn từ trên xuống: khung, vạch giữa, vòng tròn giữa, hai khung phạt. */
function General() {
  return (
    <>
      <rect x="16" y="20" width="128" height="80" rx="6" />
      <path d="M80 20v80" />
      <circle cx="80" cy="60" r="16" />
      <path d="M16 42h22v36H16M144 42h-22v36h22" />
    </>
  );
}

/** Lịch (đơn, lịch trống): thân lịch, hai vòng treo, hàng ô, vạch giữa sân nhỏ ở dưới. */
function Calendar() {
  return (
    <>
      <rect x="34" y="26" width="92" height="76" rx="8" />
      <path d="M34 48h92M58 18v16M102 18v16" />
      <path d="M54 66h12M74 66h12M94 66h12M54 84h12M74 84h12" />
      <circle cx="100" cy="84" r="6" />
    </>
  );
}

/** Tìm kiếm (không có kết quả lọc): mặt sân mờ và kính lúp có vòng tròn giữa sân. */
function Search() {
  return (
    <>
      <rect x="14" y="26" width="104" height="68" rx="6" strokeOpacity="0.55" />
      <path d="M66 26v68" strokeOpacity="0.55" />
      <circle cx="98" cy="56" r="24" className="fill-background" />
      <circle cx="98" cy="56" r="9" />
      <path d="M116 74l22 22" strokeWidth="3" />
    </>
  );
}

/** Danh sách việc (Kanban, việc của tôi): bảng ghi, kẹp, ba dòng việc có ô tích. */
function Tasks() {
  return (
    <>
      <rect x="42" y="22" width="76" height="82" rx="8" />
      <rect x="64" y="14" width="32" height="14" rx="4" className="fill-background" />
      <path d="M56 50l4 4 8-9" />
      <path d="M78 50h26" />
      <rect x="56" y="64" width="12" height="12" rx="3" />
      <path d="M78 70h26" />
      <rect x="56" y="84" width="12" height="12" rx="3" />
      <path d="M78 90h18" />
    </>
  );
}

const SHAPES: Record<EmptyIllustration, () => ReactNode> = {
  general: General,
  calendar: Calendar,
  search: Search,
  tasks: Tasks,
};

export function EmptyIllustrationSvg({ name }: { name: EmptyIllustration }) {
  const Shape = SHAPES[name];
  return (
    <svg {...SVG_PROPS} className="h-24 w-32 text-primary/40" data-illustration={name}>
      <Shape />
    </svg>
  );
}
