import { cn } from "@/lib/utils";

// Điểm nhấn "vạch sân" (design-direction mục 4): khung sân nhìn từ trên xuống, nét phấn trên nền mặt
// sân. SVG không có viewBox, toạ độ theo % nên giãn theo khối chứa mà vòng tròn không bị méo và nét
// giữ đúng độ dày. Chỉ là trang trí: aria-hidden. pathLength=1 để CSS "vẽ" nét (globals.css
// .chalk-draw, tắt khi prefers-reduced-motion).

type PitchLinesProps = {
  /** Bán kính vòng tròn giữa (px). */
  circleRadius: number;
  className?: string;
};

export function PitchLines({ circleRadius, className }: PitchLinesProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="100%"
      height="100%"
      fill="none"
      stroke="currentColor"
      className={cn("chalk-draw text-chalk", className)}
    >
      <rect x="1.5%" y="5%" width="97%" height="90%" rx="6" pathLength="1" />
      <line x1="50%" y1="5%" x2="50%" y2="95%" pathLength="1" />
      <circle cx="50%" cy="50%" r={circleRadius} pathLength="1" />
      <rect x="1.5%" y="32%" width="9%" height="36%" pathLength="1" />
      <rect x="1.5%" y="42%" width="3.5%" height="16%" pathLength="1" />
      <rect x="89.5%" y="32%" width="9%" height="36%" pathLength="1" />
      <rect x="95%" y="42%" width="3.5%" height="16%" pathLength="1" />
    </svg>
  );
}
