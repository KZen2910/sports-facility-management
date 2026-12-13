// Vạch sân vẽ tay (SVG tĩnh) làm nền dải bìa khi chưa có ảnh: biên, vạch giữa sân, vòng tròn giữa sân.
// Màu lấy từ `currentColor` (đặt text-chalk/35 ở nơi dùng) nên đổi theo theme và mùa, không thêm JS.
export function CourtLines({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 300 100"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="8" y="8" width="284" height="84" rx="2" />
      <line x1="150" y1="8" x2="150" y2="92" />
      <circle cx="150" cy="50" r="17" />
      <circle cx="150" cy="50" r="1.5" fill="currentColor" />
      <rect x="8" y="30" width="30" height="40" />
      <rect x="262" y="30" width="30" height="40" />
    </svg>
  );
}
