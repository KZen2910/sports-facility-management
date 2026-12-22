"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MascotAnimator } from "../animator";
import { EXPRESSIONS } from "../expression";
import type { MascotProps } from "../types";
import { applyFlat, mouthPath } from "./flat-apply";
import { OTTER_COLORS as C, rimFilter } from "./palette";

// Rái Cá 2.5D (tầng 1): SVG inline, mỗi bộ phận là một <g> riêng. Hình học theo ui-design.md
// (viewBox 200x200, phương án A ôm bóng). Tham số ghi bằng CSS custom properties + đường miệng trong
// một vòng requestAnimationFrame chỉ chạy khi component còn mount (khung mở); reduced-motion không
// có vòng, chỉ gán một lần mỗi lần đổi trạng thái. Toàn bộ là trang trí: aria-hidden (AC-04.5).

const anchored = (origin: string, transform: string): CSSProperties => ({
  transformOrigin: origin,
  transform,
});

const BALL_CENTER = { x: 100, y: 150 };
const polygon = (cx: number, cy: number, radius: number, offsetDeg: number) =>
  Array.from({ length: 5 }, (_, k) => {
    const a = ((offsetDeg + 72 * k) * Math.PI) / 180;
    return `${(cx + radius * Math.cos(a)).toFixed(1)},${(cy + radius * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
const BALL_PATCHES = Array.from({ length: 5 }, (_, k) => {
  const a = ((-54 + 72 * k) * Math.PI) / 180;
  return polygon(
    BALL_CENTER.x + 21 * Math.cos(a),
    BALL_CENTER.y + 21 * Math.sin(a),
    6,
    -90 + 72 * k,
  );
});

const nowSeconds = () => performance.now() / 1000;

export function OtterFlat({ state, liveRef, reducedMotion, theme }: MascotProps) {
  const rootRef = useRef<SVGSVGElement>(null);
  const mouthRef = useRef<SVGPathElement>(null);
  const [animator] = useState(() => new MascotAnimator(EXPRESSIONS, state));

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const mouth = mouthRef.current;
    const entered = nowSeconds();
    const run = (dt: number) => {
      const t = nowSeconds();
      animator.step({
        dt,
        t,
        state,
        tState: t - entered,
        reducedMotion,
        live: liveRef.current,
      });
      applyFlat(root, mouth, animator);
    };

    if (reducedMotion) {
      run(0);
      return;
    }

    let frame = 0;
    let last = nowSeconds();
    const loop = () => {
      const now = nowSeconds();
      run(now - last);
      last = now;
      frame = requestAnimationFrame(loop);
    };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = nowSeconds();
        frame = requestAnimationFrame(loop);
      }
    };
    frame = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [animator, liveRef, reducedMotion, state]);

  return (
    <>
      <svg
        ref={rootRef}
        viewBox="0 0 200 200"
        aria-hidden="true"
        focusable="false"
        data-state={state}
        data-theme={theme}
        className="size-full"
        style={{ filter: rimFilter(theme), overflow: "visible" }}
      >
        <g
          style={{ transform: "translateY(calc(var(--bob, 0) * 1.5px - var(--bounce, 0) * 8px))" }}
        >
          {/* Đuôi */}
          <g style={anchored("140px 172px", "rotate(calc(var(--tail, 0) * 14deg))")}>
            <path
              d="M138 172 C172 176 190 154 184 124"
              fill="none"
              stroke={C.fur}
              strokeWidth="11"
              strokeLinecap="round"
            />
          </g>
          {/* Thân quả lê + bụng kem */}
          <path
            d="M100 98 C62 98 50 138 55 168 C58 184 76 190 100 190 C124 190 142 184 145 168 C150 138 138 98 100 98 Z"
            fill={C.fur}
          />
          <ellipse cx="100" cy="150" rx="32" ry="34" fill={C.belly} />
          <ellipse cx="84" cy="189" rx="14" ry="6.5" fill={C.furShade} />
          <ellipse cx="116" cy="189" rx="14" ry="6.5" fill={C.furShade} />
          {/* Bóng đá (tung lên khi rảnh lâu). Trong mùa Noel (mức Cả trang trở lên) quả bóng ẩn và hộp
            quà thế chỗ, dùng chung nhóm --toss nên được tung ở đủ 7 tư thế. Ẩn / hiện bằng CSS (globals.css). */}
          <g style={{ transform: "translateY(calc(var(--toss, 0) * -30px))" }}>
            <g data-season-part="off">
              <circle
                cx="100"
                cy="150"
                r="28"
                fill={C.ballWhite}
                stroke={C.ballBlack}
                strokeWidth="1.5"
              />
              <polygon points={polygon(100, 150, 9.5, -90)} fill={C.ballBlack} />
              {BALL_PATCHES.map((points) => (
                <polygon key={points} points={points} fill={C.ballBlack} />
              ))}
            </g>
            <g data-season-part="noel" aria-hidden="true" transform="translate(74, 124)">
              <rect
                x="0"
                y="10"
                width="52"
                height="40"
                rx="6"
                fill={C.giftRed}
                stroke={C.giftEdge}
                strokeWidth="1.5"
              />
              <rect
                x="-2"
                y="4"
                width="56"
                height="11"
                rx="4"
                fill={C.giftRedLid}
                stroke={C.giftEdge}
                strokeWidth="1.2"
              />
              <rect x="21" y="4" width="10" height="46" fill={C.giftRibbon} />
              <rect x="0" y="26" width="52" height="7" fill={C.giftRibbon} />
              <path
                d="M26 4 C16 -8 6 2 20 4 M26 4 C36 -8 46 2 32 4"
                fill="none"
                stroke={C.giftBow}
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </g>
          </g>
          {/* Tay trái ôm bóng */}
          <g transform="rotate(18 72 146)">
            <ellipse cx="72" cy="146" rx="11" ry="21" fill={C.fur} />
            <circle cx="72" cy="163" r="8" fill={C.furShade} />
          </g>

          {/* Đầu: nghiêng theo headTilt, gật theo nod, quanh (100, 112) */}
          <g
            style={anchored(
              "100px 112px",
              "rotate(calc(var(--head-tilt, 0) * 57.3deg + var(--nod, 0) * 3deg))",
            )}
          >
            <g
              style={{
                transform:
                  "translate(calc(var(--ear-droop, 0) * -4px), calc(var(--ear-droop, 0) * 16px))",
              }}
            >
              <ellipse cx="55" cy="56" rx="10" ry="9" fill={C.furShade} />
              <ellipse cx="55" cy="57" rx="5" ry="4.5" fill={C.highlight} />
            </g>
            <g
              style={{
                transform:
                  "translate(calc(var(--ear-droop, 0) * 4px), calc(var(--ear-droop, 0) * 16px))",
              }}
            >
              <ellipse cx="145" cy="56" rx="10" ry="9" fill={C.furShade} />
              <ellipse cx="145" cy="57" rx="5" ry="4.5" fill={C.highlight} />
            </g>
            <ellipse cx="100" cy="80" rx="50" ry="42" fill={C.fur} />
            <ellipse cx="100" cy="95" rx="40" ry="25" fill={C.belly} />
            {/* Má hồng */}
            <ellipse
              cx="69"
              cy="94"
              rx="8"
              ry="5"
              fill={C.blush}
              style={{ opacity: "calc(var(--blush, 0) * 0.7)" }}
            />
            <ellipse
              cx="131"
              cy="94"
              rx="8"
              ry="5"
              fill={C.blush}
              style={{ opacity: "calc(var(--blush, 0) * 0.7)" }}
            />
            {/* Lông mày */}
            <line
              x1="70"
              y1="62"
              x2="90"
              y2="62"
              stroke={C.eye}
              strokeWidth="3"
              strokeLinecap="round"
              style={anchored(
                "80px 62px",
                "translateY(calc(var(--brow-raise, 0) * -4px)) rotate(calc(var(--brow-tilt, 0) * 14deg))",
              )}
            />
            <line
              x1="110"
              y1="62"
              x2="130"
              y2="62"
              stroke={C.eye}
              strokeWidth="3"
              strokeLinecap="round"
              style={anchored(
                "120px 62px",
                "translateY(calc(var(--brow-raise, 0) * -4px)) rotate(calc(var(--brow-tilt, 0) * -14deg))",
              )}
            />
            {/* Mắt: tròn khi mở, cung cười khi nheo (eyeOpen < 0.7) */}
            {[80, 120].map((cx) => (
              <g key={cx}>
                <g
                  style={{
                    transform:
                      "translate(calc(var(--gaze-x, 0) * 2.5px), calc(var(--gaze-y, 0) * 2px))",
                  }}
                >
                  <g
                    style={{
                      transformBox: "fill-box",
                      transformOrigin: "center",
                      transform: "scaleY(var(--eye-open, 1))",
                      opacity: "clamp(0, calc((var(--eye-open, 1) - 0.65) * 20), 1)",
                    }}
                  >
                    <ellipse cx={cx} cy="76" rx="5.5" ry="6.5" fill={C.eye} />
                    <circle cx={cx + 1.8} cy="73.6" r="1.8" fill={C.eyeShine} />
                  </g>
                </g>
                <path
                  d={`M${cx - 6} 78 Q${cx} 70 ${cx + 6} 78`}
                  fill="none"
                  stroke={C.eye}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  style={{ opacity: "clamp(0, calc((0.65 - var(--eye-open, 1)) * 20), 1)" }}
                />
              </g>
            ))}
            {/* Mũi, ria, miệng */}
            <ellipse cx="100" cy="88" rx="6.5" ry="4.5" fill={C.nose} />
            <g stroke={C.furShade} strokeWidth="1.2" strokeLinecap="round" opacity="0.7">
              <line x1="72" y1="97" x2="56" y2="93" />
              <line x1="72" y1="101" x2="55" y2="102" />
              <line x1="128" y1="97" x2="144" y2="93" />
              <line x1="128" y1="101" x2="145" y2="102" />
            </g>
            <path
              ref={mouthRef}
              d={mouthPath(0.4, 0)}
              fill={C.mouth}
              fillOpacity="0"
              stroke={C.nose}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Mũ Santa (Noel): gắn vào nhóm đầu nên theo headTilt / nod / bounce */}
            <g data-season-part="noel" aria-hidden="true">
              <path d="M60 48 C66 18 108 6 142 24 C130 32 130 40 138 48 Z" fill={C.santaRed} />
              <circle
                cx="145"
                cy="25"
                r="7.5"
                fill={C.santaTrim}
                stroke={C.santaTrimEdge}
                strokeWidth="1"
              />
              <rect
                x="54"
                y="42"
                width="92"
                height="13"
                rx="6.5"
                fill={C.santaTrim}
                stroke={C.santaTrimEdge}
                strokeWidth="1.2"
              />
            </g>
            {/* Giọt mồ hôi */}
            <path
              d="M143 44 C149 53 151 57 147 61 C143 65 136 62 137 57 C138 53 141 50 143 44Z"
              fill={C.sweat}
              style={{ opacity: "var(--sweat, 0)" }}
            />
          </g>

          {/* Khăn quàng đỏ (Noel), ở cổ dưới cằm */}
          <g data-season-part="noel" aria-hidden="true">
            <path d="M62 110 Q100 124 138 110 L135 122 Q100 132 65 122 Z" fill={C.scarf} />
            <rect x="112" y="114" width="12" height="18" rx="4" fill={C.scarfTail} />
          </g>

          {/* Tay phải (vẽ sau đầu): vẫy, chỉ xuống nút liên kết, hoặc gãi cằm khi nghĩ */}
          <g style={anchored("128px 118px", "rotate(calc(var(--arm-r, 0) * 1deg))")}>
            <g transform="rotate(-14 130 146)">
              <ellipse cx="130" cy="146" rx="11" ry="22" fill={C.fur} />
              <circle cx="130" cy="165" r="8.5" fill={C.furShade} />
            </g>
          </g>
        </g>
      </svg>
      {/* Chủ đề Tết: 3 hình theo tư thế (câu đối / lì xì / cành đào) làm nền phần tử rỗng này; CSS ẩn SVG cũ và thêm chuyển động theo data-state (tet.css, B-10); data-still = giảm chuyển động */}
      <span
        aria-hidden="true"
        data-season-deco="otter-tet"
        data-state={state}
        data-still={reducedMotion ? "" : undefined}
        className="pointer-events-none absolute inset-0 hidden"
      />
    </>
  );
}
