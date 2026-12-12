import { useId } from "react";
import type { BallSport } from "@/lib/ball-sport";

// Ba quả bóng vẽ tay bằng SVG (24×24), dùng chung cho nút Sáng / Tối và bóng xoay của thanh tải.
// Chỉ trang trí nên aria-hidden. Màu cố định (không theo theme) để bóng nhận ra được ở nền sáng lẫn tối.

const PENTAGON_R = 4.2;
const point = (radius: number, degrees: number): [number, number] => {
  const rad = (degrees * Math.PI) / 180;
  return [12 + radius * Math.cos(rad), 12 + radius * Math.sin(rad)];
};
const fmt = (value: number) => value.toFixed(2);
const polygon = (cx: number, cy: number, radius: number, start: number): string =>
  Array.from({ length: 5 }, (_, i) => {
    const rad = ((start + i * 72) * Math.PI) / 180;
    return `${fmt(cx + radius * Math.cos(rad))},${fmt(cy + radius * Math.sin(rad))}`;
  }).join(" ");

function Football() {
  // id riêng cho từng quả (nút Sáng / Tối và bóng tải có thể cùng có mặt)
  const clipId = `sb-fb-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const seams = [-90, -18, 54, 126, 198];
  const patches = [-54, 18, 90, 162, 234];
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="10.6" />
        </clipPath>
      </defs>
      <circle cx="12" cy="12" r="10.6" fill="#fafaf7" />
      <g clipPath={`url(#${clipId})`} fill="#1d2420" stroke="#1d2420" strokeLinejoin="round">
        <polygon points={polygon(12, 12, PENTAGON_R, -90)} strokeWidth="0.6" />
        {patches.map((angle) => {
          const [x, y] = point(11.2, angle);
          return (
            <polygon
              key={angle}
              points={polygon(x, y, 3.4, angle + 180)}
              strokeWidth="0.6"
              data-patch=""
            />
          );
        })}
        <g fill="none" strokeWidth="0.9" strokeLinecap="round">
          {seams.map((angle) => {
            const [x1, y1] = point(PENTAGON_R, angle);
            const [x2, y2] = point(8, angle);
            const [x3, y3] = point(10.4, angle - 36);
            const [x4, y4] = point(10.4, angle + 36);
            return (
              <path
                key={angle}
                d={`M${fmt(x1)} ${fmt(y1)}L${fmt(x2)} ${fmt(y2)}M${fmt(x2)} ${fmt(y2)}L${fmt(x3)} ${fmt(y3)}M${fmt(x2)} ${fmt(y2)}L${fmt(x4)} ${fmt(y4)}`}
              />
            );
          })}
        </g>
      </g>
      <circle cx="12" cy="12" r="10.6" fill="none" stroke="#1d2420" strokeWidth="1" />
    </>
  );
}

function Pickleball() {
  const ring = Array.from({ length: 6 }, (_, i) => point(5.1, i * 60 + 30));
  const outer = Array.from({ length: 10 }, (_, i) => point(8.4, i * 36 + 9));
  return (
    <>
      <circle cx="12" cy="12" r="10.6" fill="#d7e43a" stroke="#8d9a12" strokeWidth="1" />
      <g fill="#8d9a12" data-holes="">
        <circle cx="12" cy="12" r="1.15" />
        {ring.map(([x, y], i) => (
          <circle key={`r${i}`} cx={fmt(x)} cy={fmt(y)} r="1.15" />
        ))}
        {outer.map(([x, y], i) => (
          <circle key={`o${i}`} cx={fmt(x)} cy={fmt(y)} r="0.95" />
        ))}
      </g>
      <path
        d="M5.2 8.2A8 8 0 0 1 10 4.2"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.55"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </>
  );
}

function Badminton() {
  const feathers = [-6.2, -3.7, -1.2, 1.2, 3.7, 6.2];
  return (
    <>
      <path
        d="M9.1 15.6 4.9 4.6Q12 2.2 19.1 4.6L14.9 15.6Z"
        fill="#fbfbf8"
        stroke="#b6bdc6"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <g stroke="#b6bdc6" strokeWidth="0.7" strokeLinecap="round">
        {feathers.map((dx) => (
          <path key={dx} d={`M${fmt(12 + dx * 0.34)} 15.4L${fmt(12 + dx * 0.95)} 3.9`} />
        ))}
      </g>
      <path d="M5.6 6.5Q12 4.5 18.4 6.5" fill="none" stroke="#e0364b" strokeWidth="1.3" />
      <circle cx="12" cy="18.4" r="3.9" fill="#e9c27c" stroke="#b78a3e" strokeWidth="0.9" />
      <path
        d="M9.1 16.6Q12 15.4 14.9 16.6"
        fill="none"
        stroke="#fbfbf8"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </>
  );
}

const BODY: Record<BallSport, () => React.JSX.Element> = {
  football: Football,
  pickleball: Pickleball,
  badminton: Badminton,
};

export function SportBall({ sport, className }: { sport: BallSport; className?: string }) {
  const Body = BODY[sport];
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-sport={sport}
      className={className}
    >
      <Body />
    </svg>
  );
}
