"use client";

import "./theme-toggle.css";
import { SportBall } from "@/components/brand/sport-ball";
import { nextSport, useBallSport } from "@/lib/ball-sport";
import { cn } from "@/lib/utils";
import { useResolvedTheme, useThemePreference } from "./use-theme";

// Dây đèn Noel: [x, y, màu] dọc mép trên sân
const GARLAND: ReadonlyArray<readonly [number, number, string]> = [
  [18, 11, "#ff6b6b"],
  [38, 14, "#ffe066"],
  [58, 10, "#63e6be"],
  [78, 14, "#ff8787"],
  [98, 10, "#ffd43b"],
  [118, 14, "#74c0fc"],
  [138, 10, "#ff6b6b"],
  [158, 13, "#ffe066"],
];

/**
 * Nút gạt Sáng ↔ Tối "sân mini" (role="switch"), nơi duy nhất đổi giao diện: một sân bóng nhìn từ trên
 * xuống có vạch kẻ thật. Sáng = cỏ sọc dưới nắng, bóng ở đầu trái; Tối = sân đêm có quầng đèn pha, bóng
 * lăn sang đầu phải. Mỗi lần bấm đổi luôn môn của quả bóng (bóng đá → pickleball → cầu lông, lib/ball-sport).
 *
 * Hình theo class `dark` trên <html> (script <head> gắn TRƯỚC khi vẽ) chứ không theo aria-checked nên
 * không nháy khi tải trang. Trang trí Noel chỉ hiện khi <html data-season="noel"> (script lib/season-init.ts,
 * ADR-0025): thuần CSS nên server và client render giống nhau.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [, setPreference] = useThemePreference();
  const resolved = useResolvedTheme();
  const sport = useBallSport();
  const dark = resolved === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Giao diện tối"
      className={cn("tt-root", className)}
      onClick={() => {
        nextSport();
        setPreference(dark ? "light" : "dark");
      }}
    >
      <span className="tt-frame" aria-hidden="true">
        <span className="tt-pill">
          <span className="tt-sky" />
          <span className="tt-night">
            <i className="tt-beam tt-beam-a" />
            <i className="tt-beam tt-beam-b" />
            <i className="tt-lamp tt-lamp-a" />
            <i className="tt-lamp tt-lamp-b" />
          </span>

          <svg className="tt-pitch" viewBox="0 0 176 74">
            <g fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round">
              <rect x="6" y="6" width="164" height="62" rx="26" />
              <path d="M88 6V68" />
              <circle cx="88" cy="37" r="13" />
              <path d="M6 22H24V52H6M170 22H152V52H170" />
            </g>
            <circle cx="88" cy="37" r="1.7" fill="#fff" />
          </svg>

          <svg className="tt-deco" viewBox="0 0 176 74">
            <g className="tt-noel">
              <path
                d="M6 9Q30 19 52 9T98 9T144 9T170 11"
                fill="none"
                stroke="#2b5d3a"
                strokeWidth="1"
              />
              <g className="tt-lights">
                {GARLAND.map(([x, y, fill]) => (
                  <circle key={x} cx={x} cy={y} r="2" fill={fill} />
                ))}
              </g>
              <rect x="63" y="60" width="4" height="5" rx="1" fill="#7a4b2a" />
              <polygon points="65,40 55,61 75,61" fill="#146a3f" />
              <polygon points="65,34 57,50 73,50" fill="#1e8855" />
              <path d="M65 34 61 42Q65 40 69 42Z" fill="#f4fbff" />
              <path
                d="M65 28 66.3 31.3 69.8 31.5 67 33.7 68 37 65 35.1 62 37 63 33.7 60.2 31.5 63.7 31.3Z"
                fill="#ffc82c"
              />
              <circle className="tt-flake" cx="30" cy="8" r="1.7" />
              <circle className="tt-flake" cx="118" cy="6" r="1.4" />
              <circle className="tt-flake" cx="146" cy="9" r="1.6" />
            </g>
          </svg>

          <span className="tt-ball" data-sport={sport}>
            <SportBall sport={sport} />
          </span>
        </span>
      </span>
    </button>
  );
}
