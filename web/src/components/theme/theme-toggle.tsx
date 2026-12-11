"use client";

import { useSyncExternalStore } from "react";
import { activeSeason, type SeasonId } from "@/lib/seasonal-theme";
import "./theme-toggle.css";
import { useResolvedTheme, useThemePreference } from "./use-theme";

// Ngày không đổi trong lúc xem trang nên không cần lắng nghe thay đổi.
const noSubscribe = () => () => {};
const clientSeason = (): SeasonId | null => activeSeason(new Date());
// Server (trang tĩnh / ISR) không biết hôm nay là ngày nào lúc người dùng xem: render bản thường,
// trình duyệt thêm trang trí theo mùa sau khi hydrate.
const serverSeason = (): SeasonId | null => null;

/**
 * Nút gạt Sáng ↔ Tối trên thanh điều hướng (role="switch"), nơi duy nhất đổi giao diện. Chưa bấm lần
 * nào thì theo hệ điều hành; bấm là chọn hẳn Sáng hoặc Tối. Hình theo class `dark` trên <html> nên không nháy khi
 * tải trang; trang trí Noel chỉ hiện trong mùa (lib/seasonal-theme).
 */
export function ThemeToggle() {
  const [, setPreference] = useThemePreference();
  const resolved = useResolvedTheme();
  const season = useSyncExternalStore(noSubscribe, clientSeason, serverSeason);
  const dark = resolved === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Giao diện tối"
      data-season={season ?? undefined}
      className="tt-root"
      onClick={() => setPreference(dark ? "light" : "dark")}
    >
      <span className="tt-frame" aria-hidden="true">
        <span className="tt-pill">
          <span className="tt-sky" />
          <span className="tt-night" />

          <svg className="tt-stars" viewBox="0 0 78 58">
            <path
              className="tt-twinkle"
              d="M16 7Q16 12 21 12Q16 12 16 17Q16 12 11 12Q16 12 16 7Z"
            />
            <path className="tt-twinkle" d="M46 5Q46 9 50 9Q46 9 46 13Q46 9 42 9Q46 9 46 5Z" />
            <path
              className="tt-twinkle"
              d="M31 28Q31 31.5 34.5 31.5Q31 31.5 31 35Q31 31.5 27.5 31.5Q31 31.5 31 28Z"
            />
            <circle className="tt-twinkle" cx="62" cy="14" r="1.4" />
            <circle className="tt-twinkle" cx="12" cy="36" r="1.2" />
            <circle className="tt-twinkle" cx="54" cy="38" r="1.1" />
            <g className="tt-noel">
              <circle className="tt-flake" cx="24" cy="6" r="1.6" />
              <circle className="tt-flake" cx="40" cy="4" r="1.3" />
              <circle className="tt-flake" cx="59" cy="8" r="1.5" />
            </g>
          </svg>

          <span className="tt-halo">
            <i />
            <i />
            <i />
          </span>

          <svg className="tt-day-drift" viewBox="0 0 120 62">
            <g className="tt-cloud" fill="#DCEEFF">
              <circle cx="52" cy="24" r="14" />
              <circle cx="72" cy="18" r="16" />
              <circle cx="94" cy="22" r="15" />
            </g>
            <path d="M12 62 C36 42, 74 36, 120 46 L120 62 Z" fill="#FFFFFF" opacity=".95" />
            <polygon points="94,25 85,43 103,43" fill="#2A9662" />
            <polygon points="94,18 87,32 101,32" fill="#34AC72" />
          </svg>

          <svg className="tt-scene" viewBox="0 0 176 74">
            <path className="tt-hill-back" d="M0 64 Q44 50 88 58 T176 56 L176 74 L0 74 Z" />
            <path className="tt-hill-front" d="M0 69 Q54 58 94 63 T176 64 L176 74 L0 74 Z" />
            <g className="tt-noel">
              <rect x="83" y="56" width="5" height="7" rx="1" fill="#7A4B2A" />
              <polygon className="tt-tree-dark" points="85.5,33 72,57 99,57" />
              <polygon className="tt-tree-mid" points="85.5,24 75,45 96,45" />
              <polygon className="tt-tree-mid" points="85.5,16 78,32 93,32" />
              <path
                className="tt-tree-snow"
                d="M85.5 16 L80.5 26 Q83 24 85.5 26 Q88 24 90.5 26 Z"
              />
              <path
                className="tt-tree-star"
                d="M85.5 10 L87 13.5 L90.8 13.8 L87.8 16.2 L88.8 19.8 L85.5 17.8 L82.2 19.8 L83.2 16.2 L80.2 13.8 L84 13.5 Z"
              />
              <g className="tt-lights">
                <circle cx="83" cy="28" r="1.7" fill="#FF6B6B" />
                <circle cx="88" cy="35" r="1.8" fill="#FFE066" />
                <circle cx="80" cy="41" r="1.7" fill="#63E6BE" />
                <circle cx="91" cy="48" r="1.8" fill="#FF8787" />
                <circle cx="79" cy="52" r="1.8" fill="#FFD43B" />
              </g>
              <g transform="translate(94, 52)">
                <rect x="0" y="2" width="11" height="9" rx="1.5" fill="#E0314B" />
                <rect x="-0.8" y="0" width="12.6" height="3" rx="1" fill="#F03E58" />
                <rect x="4.5" y="0" width="2" height="11" fill="#FFD43B" />
                <path
                  d="M5.5 0 C3.5 -2.5 2 0 4.5 0 M5.5 0 C7.5 -2.5 9 0 6.5 0"
                  stroke="#FFD43B"
                  strokeWidth="1.2"
                  fill="none"
                />
              </g>
            </g>
          </svg>

          <span className="tt-thumb">
            <svg viewBox="0 0 62 62">
              <circle cx="22" cy="24" r="6.5" />
              <circle cx="40" cy="38" r="8" />
              <circle cx="39" cy="18" r="3.6" />
            </svg>
          </span>
        </span>
      </span>
    </button>
  );
}
