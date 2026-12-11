"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { SNOW_MAX, SNOW_MOBILE_QUERY } from "@/lib/seasonal-theme";

// Tuyết toàn trang: CSS thuần + <span> (không canvas, không vòng requestAnimationFrame). Chỉ
// transform / opacity chạy trên compositor. Lớp fixed, pointer-events none, z-30 (dưới BottomNav /
// chat z-40, dialog z-50). Keyframes `season-snowfall` nằm trong globals.css.

type Flake = {
  left: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  dx: number;
};

// 3 tầng chiều sâu: xa (nhỏ, chậm, mờ), giữa, gần (lớn, nhanh, rõ). 3–6px, opacity 0,5–0,8.
const LAYERS = [
  { size: 3, duration: 16, opacity: 0.5 },
  { size: 4.5, duration: 12, opacity: 0.65 },
  { size: 6, duration: 9, opacity: 0.8 },
] as const;

function makeFlakes(count: number): Flake[] {
  return Array.from({ length: count }, (_, i) => {
    const layer = LAYERS[i % LAYERS.length];
    return {
      left: Math.random() * 100,
      size: layer.size,
      duration: layer.duration * (0.8 + Math.random() * 0.4),
      delay: -Math.random() * layer.duration,
      opacity: layer.opacity,
      dx: (Math.random() - 0.5) * 80,
    };
  });
}

export default function SeasonSnow() {
  // Số bông và biến ngẫu nhiên chọn một lần khi mount (Q12)
  const [flakes] = useState(() =>
    makeFlakes(window.matchMedia(SNOW_MOBILE_QUERY).matches ? SNOW_MAX.mobile : SNOW_MAX.desktop),
  );
  const [paused, setPaused] = useState(() => document.hidden);

  useEffect(() => {
    const onVisibility = () => setPaused(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return (
    <div
      aria-hidden="true"
      data-season-snow=""
      data-paused={paused ? "" : undefined}
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
        zIndex: 30,
        contain: "strict",
      }}
    >
      {flakes.map((flake, i) => {
        const style: CSSProperties = {
          position: "absolute",
          top: 0,
          left: `${flake.left}%`,
          width: flake.size,
          height: flake.size,
          borderRadius: "50%",
          background: "#ffffff",
          opacity: flake.opacity,
          ["--dx" as string]: `${flake.dx}px`,
          animation: `season-snowfall ${flake.duration}s linear ${flake.delay}s infinite`,
          animationPlayState: paused ? "paused" : "running",
          willChange: "transform",
        };
        return <span key={i} style={style} />;
      })}
    </div>
  );
}
