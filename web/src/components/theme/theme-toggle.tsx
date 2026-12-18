"use client";

import "./theme-toggle.css";
import { SportBall } from "@/components/brand/sport-ball";
import { nextSport, useBallSport } from "@/lib/ball-sport";
import { cn } from "@/lib/utils";
import { useResolvedTheme, useThemePreference } from "./use-theme";

/**
 * Nút gạt Sáng ↔ Tối (role="switch"), nơi duy nhất đổi giao diện. Hai kiểu hình trong cùng một nút, CSS chọn
 * theo <html data-season> (script <head> lib/season-init.ts gắn TRƯỚC lần vẽ đầu, ADR-0025) nên không nháy / CLS 0:
 *  - Không có mùa: "sân mini" (.tp-frame): sân bóng có vạch kẻ, ban ngày cỏ sọc, ban đêm đèn pha; quả bóng lăn
 *    sang phải bằng transform. Mỗi lần bấm đổi môn của quả bóng (bóng đá → pickleball → cầu lông, lib/ball-sport).
 *  - Có mùa (Noel, mọi mức): nút bầu trời / đồi / cây thông cũ (.tt-frame, .tt-noel), giữ nguyên như trước ui-shell.
 * Hình theo class `dark` trên <html> chứ không theo aria-checked.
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
            {/* Tết (tet-theme FE-6): cành mai ở Sáng, đèn lồng ở Tối; tĩnh, nét đơn giản kiểu tranh Đông Hồ */}
            <g className="tt-tet">
              <g className="tt-mai">
                <path
                  d="M176 34 C160 30 148 26 132 14 M152 27 C150 20 146 17 142 15"
                  fill="none"
                  stroke="#5A3A22"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <g fill="#F2B705">
                  <circle cx="132" cy="14" r="3.4" />
                  <circle cx="142" cy="15" r="3" />
                  <circle cx="152" cy="27" r="3.4" />
                  <circle cx="164" cy="31" r="3" />
                  <circle cx="146" cy="22" r="2.4" />
                </g>
                <g fill="#B03A55">
                  <circle cx="132" cy="14" r="1" />
                  <circle cx="152" cy="27" r="1" />
                  <circle cx="142" cy="15" r="0.9" />
                  <circle cx="164" cy="31" r="0.9" />
                </g>
              </g>
              <g className="tt-lantern">
                <circle cx="34" cy="22" r="17" fill="#F2B705" opacity="0.22" />
                <path d="M34 0 V8" stroke="#F2B705" strokeWidth="1.2" />
                <rect x="28" y="8" width="12" height="3" rx="1" fill="#F2B705" />
                <ellipse cx="34" cy="21" rx="9" ry="10" fill="#B8322A" />
                <path
                  d="M34 11 V31 M28.5 13 Q25.5 21 28.5 29 M39.5 13 Q42.5 21 39.5 29"
                  stroke="#F2B705"
                  strokeWidth="0.8"
                  fill="none"
                />
                <rect x="28" y="31" width="12" height="3" rx="1" fill="#F2B705" />
                <path d="M34 34 V40" stroke="#F2B705" strokeWidth="1.2" />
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
      <span className="tp-frame" aria-hidden="true">
        <span className="tp-pill">
          <span className="tp-sky" />
          <span className="tp-night">
            <i className="tp-beam tp-beam-a" />
            <i className="tp-beam tp-beam-b" />
            <i className="tp-lamp tp-lamp-a" />
            <i className="tp-lamp tp-lamp-b" />
          </span>

          <svg className="tp-pitch" viewBox="0 0 176 74">
            <g fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round">
              <rect x="6" y="6" width="164" height="62" rx="26" />
              <path d="M88 6V68" />
              <circle cx="88" cy="37" r="13" />
              <path d="M6 22H24V52H6M170 22H152V52H170" />
            </g>
            <circle cx="88" cy="37" r="1.7" fill="#fff" />
          </svg>

          <span className="tp-ball" data-sport={sport}>
            <SportBall sport={sport} />
          </span>
        </span>
      </span>
    </button>
  );
}
