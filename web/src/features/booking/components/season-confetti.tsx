"use client";

import { useEffect, useState, type CSSProperties } from "react";

// Confetti Noel khi đặt sân thành công (seasonal-themes, design 4.6, BR-15): ~32 mảnh 3 màu trong lớp
// fixed pointer-events none z-30, chạy MỘT lần 3,5 giây (noel-nang-cao 4.9) rồi tự gỡ khỏi DOM. Keyframes `season-confetti`
// nằm trong public/themes/noel.css (đã tải ở mức Cả trang trở lên). Chunk riêng, chỉ nạp ở SITE_FX.

const COUNT = 32;
const COLORS = ["#dc2626", "#16a34a", "#fbbf24"] as const;
/** Thời gian chạy (ms) và hẹn giờ dự phòng gỡ khỏi DOM. */
export const CONFETTI_DURATION_MS = 3500;
export const CONFETTI_FALLBACK_MS = 4000;

type Piece = { left: number; tx: number; ty: number; rot: number; size: number; color: string };

function makePieces(): Piece[] {
  return Array.from({ length: COUNT }, (_, i) => ({
    left: 30 + Math.random() * 40,
    tx: (Math.random() - 0.5) * 520,
    ty: 120 + Math.random() * 420,
    rot: (Math.random() - 0.5) * 900,
    size: 6 + Math.random() * 6,
    color: COLORS[i % COLORS.length],
  }));
}

export default function SeasonConfetti() {
  const [pieces] = useState(makePieces);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDone(true), CONFETTI_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, []);

  if (done) return null;
  return (
    <div
      aria-hidden="true"
      data-season-confetti=""
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
    >
      {pieces.map((piece, i) => {
        const style: CSSProperties = {
          position: "absolute",
          top: "28%",
          left: `${piece.left}%`,
          width: piece.size,
          height: piece.size * 0.6,
          borderRadius: 1,
          background: piece.color,
          ["--tx" as string]: `${piece.tx}px`,
          ["--ty" as string]: `${piece.ty}px`,
          ["--rot" as string]: `${piece.rot}deg`,
          animation: `season-confetti ${CONFETTI_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`,
        };
        return (
          <span
            key={i}
            style={style}
            onAnimationEnd={i === pieces.length - 1 ? () => setDone(true) : undefined}
          />
        );
      })}
    </div>
  );
}
