"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { MASCOT_BOX_CLASS } from "../components/panel-layout";
import { ACTIVE_SKIN } from "./active-skin";
import type { MascotProps } from "./types";
import { useGaze } from "./use-mascot";

// Khung linh vật: chỉ bản 2.5D (SVG). Bản 3D đã gỡ (chore/tet-cleanup, thay thế ADR-0016 phần 3D).
// Khung có kích thước cố định. Là trang trí: aria-hidden.

type Props = MascotProps & { className?: string };

export function MascotStage({ state, liveRef, reducedMotion, theme, className }: Props) {
  const Flat = ACTIVE_SKIN.Flat;
  const containerRef = useRef<HTMLDivElement>(null);

  useGaze(containerRef, liveRef, true);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn("relative", MASCOT_BOX_CLASS, className)}
    >
      <div className="absolute inset-0">
        <Flat state={state} liveRef={liveRef} reducedMotion={reducedMotion} theme={theme} />
      </div>
    </div>
  );
}
