"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { gateOpen, loadFireworks, loadFxWithin } from "@/components/theme/tet/gsap-gate";
import { useSeasonAttrs } from "@/components/theme/season-runtime";
import "./tet-li-xi.css";

// Bao lì xì chủ đề Tết bọc thông tin đơn ở màn hình đặt sân thành công (tet-theme BR-09, design 4.6).
// MỘT DOM: bọc chính `<dl>` thông tin đơn (con trực tiếp), không chép thông tin lần hai. Ngoài mùa, hoặc
// ở mức "chỉ nút gạt", lớp bọc không có kiểu dáng gì và các phần tử phụ bị ẩn.
// Trạng thái cuối (thiệp mở, đủ thông tin) là MẶC ĐỊNH: dùng cho SITE, giảm chuyển động, `already`, F5
// (khoá sessionStorage), và khi GSAP chưa sẵn sàng lúc có kết quả. Chỉ khi SITE_FX + cổng GSAP mở mới có
// hoạt cảnh: bao rơi 1 s, 4 quả pháo, nút "Mở lì xì" (hoặc tự mở sau 3 s), nắp lật, thiệp phóng về cỡ thật.
// `<dl>` không bao giờ aria-hidden / ẩn. Nút mở xong đổi thành "Đã mở lì xì" với aria-disabled (không disabled
// để không mất focus).

export const TET_LI_XI_WISH = "Năm mới bình an, ra sân là thắng!";

type Phase = "static" | "wait" | "open";

export function TetLiXi({
  children,
  already = false,
  storageKey,
}: {
  children: ReactNode;
  already?: boolean;
  /** Khoá một lần mỗi đơn (vd confettiKey("booking", id)); thiếu thì không giới hạn. */
  storageKey?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<(() => void) | null>(null);
  const [phase, setPhase] = useState<Phase>("static");
  const { season, scope } = useSeasonAttrs();
  const playable = season === "tet" && scope === "site_fx" && !already;

  useEffect(() => {
    const root = rootRef.current;
    if (!playable || !root || !gateOpen()) return;
    const key = storageKey ? `sfc-tet-lixi:${storageKey}` : null;
    try {
      if (key && window.sessionStorage.getItem(key)) return;
    } catch {
      return;
    }
    let gone = false;
    let cancel: (() => void) | null = null;
    let destroyFw: (() => void) | null = null;
    // GSAP phải SẴN SÀNG lúc có kết quả (đã tải trước ở trang đặt sân): chỉ chờ một nhịp ngắn
    void loadFxWithin(250).then((fx) => {
      if (gone || !fx) return;
      try {
        if (key) window.sessionStorage.setItem(key, "1");
      } catch {
        /* storage bị chặn: vẫn chạy một lần trong lần mount này */
      }
      setPhase("wait");
      const handle = fx.playLixi(
        root,
        () => setPhase("open"),
        () => undefined,
      );
      openRef.current = handle.open;
      cancel = handle.cancel;
      void loadFireworks().then((fw) => {
        const canvas = root.querySelector<HTMLCanvasElement>("canvas[data-tet-fw]");
        if (gone || !fw || !canvas) return;
        const show = fw.createFireworks(canvas);
        destroyFw = show.destroy;
        window.setTimeout(
          () => !gone && fw.playSuccessShow(show, canvas.clientWidth, canvas.clientHeight),
          1000,
        );
      });
    });
    return () => {
      gone = true;
      cancel?.();
      destroyFw?.();
      openRef.current = null;
      setPhase("static");
    };
  }, [playable, storageKey]);

  return (
    <div ref={rootRef} data-tet-lixi="" data-tet-phase={phase} className="relative w-full">
      <span aria-hidden="true" data-season-deco="tet-lixi-lid" className="hidden" />
      {children}
      <p data-season-part="tet" data-tet-wish="" className="hidden text-sm">
        {TET_LI_XI_WISH}
      </p>
      {phase !== "static" && (
        <>
          <canvas
            aria-hidden="true"
            data-tet-fw="success"
            className="pointer-events-none absolute inset-x-0 -top-24 -bottom-4 h-[calc(100%+7rem)] w-full"
          />
          <button
            type="button"
            data-tet-open=""
            aria-disabled={phase === "open"}
            onClick={() => openRef.current?.()}
            className="focus-ring mt-3 w-full rounded-md bg-[#f5c518] px-4 py-2 text-sm font-semibold text-[#1a1210] aria-disabled:opacity-70"
          >
            {phase === "open" ? "Đã mở lì xì" : "Mở lì xì"}
          </button>
        </>
      )}
    </div>
  );
}
