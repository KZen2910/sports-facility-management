"use client";

import { useEffect, useRef } from "react";
import type { CoupletId } from "@/lib/tet-couplets";
import { cn } from "@/lib/utils";
import "./season-inline.css";
import { useSeasonAttrs } from "./season-runtime";

// Chỗ chèn hình Tết lớn (tet-theme design 4.2, ADR-0026): Hero, câu đối ảnh bìa, lề hai bên. LUÔN render
// một `div` rỗng aria-hidden (không đổi HTML, không tốn byte hình ngoài mùa). Chỉ khi Tết ở mức Cả trang
// trở lên, sau sự kiện `load` + lúc rảnh, mới `import()` chunk dựng hình (inline sau `load` nên không bao
// giờ là LCP). Gỡ hình khi rời trang / hết mùa. Giữ file này nhỏ: mọi logic nằm trong chunk lười.

type Kind = "hero" | "couplet" | "margin";

function whenIdle(run: () => void): () => void {
  let cancelled = false;
  let cancelIdle: (() => void) | undefined;
  const go = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 2000 });
      cancelIdle = () => window.cancelIdleCallback(id);
    } else {
      const id = setTimeout(run, 200);
      cancelIdle = () => clearTimeout(id);
    }
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", go);
    cancelIdle?.();
  };
}

export function SeasonInline({
  kind,
  pair,
  className,
}: {
  kind: Kind;
  /** Chỉ cho `couplet`: cặp câu đối theo slug cụm sân (server tính bằng coupletPairForSlug). */
  pair?: { left: CoupletId; right: CoupletId };
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { season, scope } = useSeasonAttrs();
  const active = season === "tet" && (scope === "site" || scope === "site_fx");
  const left = pair?.left;
  const right = pair?.right;

  useEffect(() => {
    const host = ref.current;
    if (!active || !host) return;
    let unmount: (() => void) | undefined;
    let gone = false;
    const cancel = whenIdle(() => {
      void import("./tet/mount")
        .then((module) => {
          if (!gone) unmount = module.mountInline(kind, host, { left, right });
        })
        .catch(() => {});
    });
    return () => {
      gone = true;
      cancel();
      unmount?.();
    };
  }, [active, kind, left, right]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-season-inline={kind}
      className={cn("pointer-events-none", className)}
    />
  );
}
