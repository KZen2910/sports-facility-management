import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SPORT_IMAGE_HEIGHT, SPORT_IMAGE_WIDTH, type SportImageKey } from "../sport-image";

// Minh hoạ theo môn vẽ thẳng bằng <svg> trong HTML (cùng nội dung public/images/sports/*.svg, file đó
// vẫn dùng cho ảnh Open Graph). Vì sao không dùng <img> / next/image (BUG-03):
// - SVG tự vẽ ~1 KB: chèn thẳng bớt một request mỗi môn, ảnh hiện cùng lần vẽ đầu.
// - <svg> không phải ứng viên LCP; ảnh minh hoạ không mang nội dung, phần tử LCP thành tên cụm / tiêu
//   đề, nên Lighthouse Mobile không còn đo LCP sau khi tải hết JavaScript.
// role="img" + aria-label giữ vai trò của alt cũ ("Minh hoạ sân <môn>").

const ART: Record<SportImageKey, ReactNode> = {
  "bong-da": (
    <>
      <rect width="640" height="360" fill="#f5f5f5" />
      <rect x="60" y="40" width="520" height="280" rx="8" fill="#d1fae5" />
      <rect
        x="60"
        y="40"
        width="520"
        height="280"
        rx="8"
        fill="none"
        stroke="#065f46"
        strokeWidth="4"
      />
      <line x1="320" y1="40" x2="320" y2="320" stroke="#065f46" strokeWidth="4" />
      <circle cx="320" cy="180" r="48" fill="none" stroke="#065f46" strokeWidth="4" />
      <circle cx="320" cy="180" r="5" fill="#065f46" />
      <rect x="60" y="120" width="60" height="120" fill="none" stroke="#065f46" strokeWidth="4" />
      <rect x="520" y="120" width="60" height="120" fill="none" stroke="#065f46" strokeWidth="4" />
      <rect x="44" y="150" width="16" height="60" fill="none" stroke="#404040" strokeWidth="4" />
      <rect x="580" y="150" width="16" height="60" fill="none" stroke="#404040" strokeWidth="4" />
      <g transform="translate(410 230)">
        <circle r="30" fill="#ffffff" stroke="#262626" strokeWidth="4" />
        <path d="M0-12 11-4 7 10H-7l-4-14Z" fill="#262626" />
        <path
          d="M0-12V-28M11-4 26-9M7 10l9 13M-7 10l-9 13M-11-4-26-9"
          stroke="#262626"
          strokeWidth="3"
        />
      </g>
    </>
  ),
  pickleball: (
    <>
      <rect width="640" height="360" fill="#f5f5f5" />
      <rect x="80" y="50" width="480" height="260" rx="6" fill="#dbeafe" />
      <rect
        x="80"
        y="50"
        width="480"
        height="260"
        rx="6"
        fill="none"
        stroke="#1e3a8a"
        strokeWidth="4"
      />
      <line x1="320" y1="40" x2="320" y2="320" stroke="#404040" strokeWidth="6" />
      <line x1="250" y1="50" x2="250" y2="310" stroke="#1e3a8a" strokeWidth="4" />
      <line x1="390" y1="50" x2="390" y2="310" stroke="#1e3a8a" strokeWidth="4" />
      <line x1="80" y1="180" x2="250" y2="180" stroke="#1e3a8a" strokeWidth="4" />
      <line x1="390" y1="180" x2="560" y2="180" stroke="#1e3a8a" strokeWidth="4" />
      <g transform="translate(470 110) rotate(35)">
        <rect x="-28" y="-40" width="56" height="70" rx="24" fill="#404040" />
        <rect x="-7" y="26" width="14" height="44" rx="4" fill="#262626" />
      </g>
      <g transform="translate(180 250)">
        <circle r="20" fill="#fde047" stroke="#854d0e" strokeWidth="3" />
        <circle cx="-7" cy="-5" r="3" fill="#854d0e" />
        <circle cx="6" cy="-7" r="3" fill="#854d0e" />
        <circle cx="0" cy="6" r="3" fill="#854d0e" />
        <circle cx="9" cy="6" r="2.5" fill="#854d0e" />
      </g>
    </>
  ),
  "cau-long": (
    <>
      <rect width="640" height="360" fill="#f5f5f5" />
      <rect x="70" y="50" width="500" height="260" rx="6" fill="#fef3c7" />
      <rect
        x="70"
        y="50"
        width="500"
        height="260"
        rx="6"
        fill="none"
        stroke="#92400e"
        strokeWidth="4"
      />
      <line x1="70" y1="72" x2="570" y2="72" stroke="#92400e" strokeWidth="3" />
      <line x1="70" y1="288" x2="570" y2="288" stroke="#92400e" strokeWidth="3" />
      <line x1="250" y1="50" x2="250" y2="310" stroke="#92400e" strokeWidth="3" />
      <line x1="390" y1="50" x2="390" y2="310" stroke="#92400e" strokeWidth="3" />
      <line x1="70" y1="180" x2="250" y2="180" stroke="#92400e" strokeWidth="3" />
      <line x1="390" y1="180" x2="570" y2="180" stroke="#92400e" strokeWidth="3" />
      <line
        x1="320"
        y1="40"
        x2="320"
        y2="320"
        stroke="#404040"
        strokeWidth="6"
        strokeDasharray="6 4"
      />
      <g transform="translate(470 150) rotate(-30)">
        <path d="M0 0-18-48H18Z" fill="#ffffff" stroke="#404040" strokeWidth="3" />
        <path d="M-9-48-4 0M9-48 4 0M0-48V0" stroke="#a3a3a3" strokeWidth="2" />
        <circle cx="0" cy="6" r="10" fill="#404040" />
      </g>
      <g transform="translate(170 240) rotate(40)">
        <ellipse rx="26" ry="34" fill="none" stroke="#262626" strokeWidth="5" />
        <rect x="-4" y="32" width="8" height="52" rx="3" fill="#262626" />
      </g>
    </>
  ),
  "san-the-thao": (
    <>
      <rect width="640" height="360" fill="#f5f5f5" />
      <rect x="70" y="50" width="500" height="260" rx="8" fill="#e5e5e5" />
      <rect
        x="70"
        y="50"
        width="500"
        height="260"
        rx="8"
        fill="none"
        stroke="#404040"
        strokeWidth="4"
      />
      <line x1="320" y1="50" x2="320" y2="310" stroke="#404040" strokeWidth="4" />
      <circle cx="320" cy="180" r="44" fill="none" stroke="#404040" strokeWidth="4" />
      <rect
        x="236"
        y="148"
        width="168"
        height="64"
        rx="10"
        fill="#ffffff"
        stroke="#404040"
        strokeWidth="3"
      />
      <path
        d="M262 166h20v28h-20zM296 166h20v28h-20zM330 166h20v28h-20zM364 166h20v28h-20z"
        fill="#d4d4d4"
      />
    </>
  ),
};

export function SportIllustration({
  imageKey,
  label,
  className,
  preserveAspectRatio,
}: {
  imageKey: SportImageKey;
  label: string;
  className?: string;
  /** "xMidYMid slice": phủ kín khung khác tỉ lệ 16:9 (thẻ cụm sân 16:10). */
  preserveAspectRatio?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${SPORT_IMAGE_WIDTH} ${SPORT_IMAGE_HEIGHT}`}
      width={SPORT_IMAGE_WIDTH}
      height={SPORT_IMAGE_HEIGHT}
      preserveAspectRatio={preserveAspectRatio}
      role="img"
      aria-label={label}
      className={cn("h-auto", className)}
    >
      {ART[imageKey]}
    </svg>
  );
}
