"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { arrow, autoUpdate, computePosition, flip, hide, offset, shift } from "@floating-ui/dom";
import type { MascotState } from "@/features/chat-widget/mascot/types";
import { avoidRects } from "../dom/dialogs";
import {
  chooseSide,
  edgeAnchorSide,
  flightPath,
  isMobileViewport,
  placeMascot,
  targetVisibility,
  type EdgeSide,
  type Point,
  type Rect,
  type Viewport,
} from "../layout/placement";
import { TourBubble, type TourBubbleProps } from "./tour-bubble";
import { TourMascot } from "./tour-mascot";

// Lớp hiển thị (design 4.6): vùng sáng, Rái Cá bay theo đường cong, bong bóng định vị bằng floating-ui,
// mũi tên minh hoạ (Kanban). Toàn bộ `pointer-events: none` trừ bong bóng, nên mọi chỗ trên trang đều bấm
// được (QT-6). Một callback `update` ghi vị trí của cả ba bằng style.transform (không render React mỗi
// khung hình). Gốc `fixed` 0,0 dùng để đo gốc toạ độ: trong hộp thoại có transform, `fixed` tính theo
// hộp đó chứ không theo cửa sổ.

type Props = {
  bubble: Omit<TourBubbleProps, "style" | "edge">;
  bubbleRef: MutableRefObject<HTMLDivElement | null>;
  target: HTMLElement | null;
  /** Vẽ vùng sáng quanh đích (bước đang chỉ vào đích). */
  highlight: boolean;
  /** Bước trong hộp thoại: chỉ viền, không lớp tối (hộp thoại đã có overlay). */
  inDialog: boolean;
  placement: "auto" | "top" | "bottom";
  mascotState: MascotState;
  reducedMotion: boolean;
  /** Chỗ chừa cho BottomNav (px) ở đáy màn hình. */
  bottomInset: number;
  /** Bù chiều cao header dính khi tính đích bị khuất. */
  topInset: number;
  arrowPair: { from: HTMLElement; to: HTMLElement } | null;
  /** Đổi theo bước: lần cập nhật đầu của bước mới thì bay. */
  stepKey: string;
  /** Đang chờ phần tử chưa đáng hiện: không vẽ lại vị trí (giữ chỗ cũ). */
  quiet: boolean;
};

const SPOT_PAD = 4;
const toRect = (rect: DOMRect): Rect => ({
  left: rect.left,
  top: rect.top,
  width: rect.width,
  height: rect.height,
});

const isDark = () =>
  typeof document !== "undefined" && document.documentElement.classList.contains("dark");

export function TourLayer({
  bubble,
  bubbleRef,
  target,
  highlight,
  inDialog,
  placement,
  mascotState,
  reducedMotion,
  bottomInset,
  topInset,
  arrowPair,
  stepKey,
  quiet,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const mascotRef = useRef<HTMLDivElement>(null);
  const arrowSvgRef = useRef<SVGSVGElement>(null);
  const arrowPathRef = useRef<SVGPathElement>(null);
  const lastPos = useRef<Point | null>(null);
  const flying = useRef<Animation | null>(null);
  const latestPos = useRef<Point>({ x: 0, y: 0 });
  const lastKey = useRef<string | null>(null);
  const [flip_, setFlip] = useState(false);
  const [edge, setEdge] = useState<"above" | "below" | null>(null);
  const [landed, setLanded] = useState(true);
  const [theme] = useState<"light" | "dark">(() => (isDark() ? "dark" : "light"));

  useEffect(() => {
    const root = rootRef.current;
    const bubbleEl = bubbleRef.current;
    const spot = spotRef.current;
    const mascot = mascotRef.current;
    if (!root || !bubbleEl || !spot || !mascot) return;
    const arrowEl = bubbleEl.querySelector<HTMLElement>("[data-arrow]");
    let seq = 0;
    let firstOfStep = lastKey.current !== stepKey;
    lastKey.current = stepKey;

    const moveMascot = (to: Point) => {
      latestPos.current = to;
      const from = lastPos.current;
      const final = `translate(${to.x}px, ${to.y}px)`;
      if (flying.current) return; // đang bay: hạ cánh ở vị trí mới nhất (onfinish)
      if (!from) {
        mascot.style.transform = final;
        mascot.style.transition = reducedMotion ? "none" : "opacity 150ms";
        mascot.style.opacity = "1";
        lastPos.current = to;
        return;
      }
      if (!firstOfStep || Math.hypot(to.x - from.x, to.y - from.y) < 2) {
        mascot.style.transform = final;
        lastPos.current = to;
        return;
      }
      firstOfStep = false;
      if (reducedMotion) {
        // Không bay: đặt thẳng + mờ chéo 150ms
        mascot.style.transform = final;
        mascot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
        lastPos.current = to;
        return;
      }
      const path = flightPath(from, to);
      setLanded(false);
      const animation = mascot.animate(
        path.points.map((p) => ({ transform: `translate(${p.x}px, ${p.y}px)` })),
        { duration: path.duration, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" },
      );
      flying.current = animation;
      animation.onfinish = animation.oncancel = () => {
        flying.current = null;
        const end = latestPos.current;
        mascot.style.transform = `translate(${end.x}px, ${end.y}px)`;
        lastPos.current = end;
        animation.cancel();
        setLanded(true);
      };
    };

    const update = async () => {
      const mine = ++seq;
      if (quiet) return;
      const origin = root.getBoundingClientRect();
      const vv = window.visualViewport;
      const viewport: Viewport = {
        width: vv?.width ?? window.innerWidth,
        height: vv?.height ?? window.innerHeight,
      };
      const mobile = isMobileViewport(viewport);
      const width = bubbleEl.offsetWidth;
      const height = bubbleEl.offsetHeight;
      const pad = { top: topInset + 8, bottom: bottomInset + 8, left: 16, right: 16 };
      let targetRect: Rect | null = target?.isConnected
        ? toRect(target.getBoundingClientRect())
        : null;
      let nextEdge: "above" | "below" | null = null;
      let showSpot = false;
      let bubbleLeft = 0;
      let bubbleTop = 0;
      let arrowStyle: { side: EdgeSide; x: number | null; y: number | null } | null = null;

      if (targetRect) {
        const visibility = targetVisibility(targetRect, viewport, {
          top: topInset,
          bottom: bottomInset,
        });
        if (visibility !== "visible") {
          nextEdge = visibility;
          const side = edgeAnchorSide(visibility);
          bubbleLeft = (viewport.width - width) / 2 - origin.left;
          bubbleTop =
            (side === "top" ? pad.top : viewport.height - height - pad.bottom) - origin.top;
          targetRect = null;
        } else {
          const space = {
            top: targetRect.top - topInset,
            bottom: viewport.height - bottomInset - (targetRect.top + targetRect.height),
          };
          const preferred: EdgeSide =
            placement === "auto" ? (space.bottom >= space.top ? "bottom" : "top") : placement;
          const run = (side: EdgeSide) =>
            computePosition(target!, bubbleEl, {
              strategy: "fixed",
              placement: side,
              middleware: [
                offset(12),
                flip({ padding: pad }),
                shift({ padding: pad }),
                ...(arrowEl ? [arrow({ element: arrowEl, padding: 12 })] : []),
                hide(),
              ],
            });
          let result = await run(preferred);
          const avoid = avoidRects().map(toRect);
          if (avoid.length > 0) {
            const other: EdgeSide = preferred === "top" ? "bottom" : "top";
            const second = await run(other);
            const at = (side: EdgeSide): Rect => {
              const r = side === preferred ? result : second;
              return { left: r.x + origin.left, top: r.y + origin.top, width, height };
            };
            const choice = chooseSide({ preferred, bubbleAt: at, avoid });
            if (choice.anchoredToEdge) {
              result = {
                ...result,
                x: (viewport.width - width) / 2 - origin.left,
                y:
                  (choice.side === "top" ? pad.top : viewport.height - height - pad.bottom) -
                  origin.top,
              };
            } else if (choice.side !== preferred) {
              result = second;
            }
          }
          if (mine !== seq) return;
          // Đích quá lớn (lưới giờ trên điện thoại cao gần cả màn hình): không có chỗ cho bong bóng ở
          // hai phía → neo mép phía có nhiều chỗ hơn, đè lên đích (không thể tránh), không tràn ngoài màn hình
          const topInViewport = result.y + origin.top;
          const doesNotFit =
            topInViewport < pad.top - 1 ||
            topInViewport + height > viewport.height - pad.bottom + 1;
          if (doesNotFit) {
            const side: EdgeSide = space.bottom >= space.top ? "bottom" : "top";
            result = {
              ...result,
              x: (viewport.width - width) / 2 - origin.left,
              y: (side === "top" ? pad.top : viewport.height - height - pad.bottom) - origin.top,
            };
          }
          if (result.middlewareData.hide?.referenceHidden) {
            nextEdge = targetRect.top < viewport.height / 2 ? "above" : "below";
            targetRect = null;
            bubbleLeft = (viewport.width - width) / 2 - origin.left;
            bubbleTop =
              (nextEdge === "above" ? pad.top : viewport.height - height - pad.bottom) - origin.top;
          } else {
            bubbleLeft = result.x;
            bubbleTop = result.y;
            showSpot = true;
            const data = result.middlewareData.arrow;
            arrowStyle = doesNotFit
              ? null
              : {
                  side: result.placement.startsWith("top") ? "top" : "bottom",
                  x: data?.x ?? null,
                  y: data?.y ?? null,
                };
          }
        }
      } else {
        // Không có đích (giữa màn hình, đang nghĩ, không tìm thấy): giữa màn hình
        bubbleLeft = (viewport.width - width) / 2 - origin.left;
        bubbleTop = (viewport.height - height) / 2 - origin.top;
      }
      if (mine !== seq) return;

      bubbleEl.style.transform = `translate(${Math.round(bubbleLeft)}px, ${Math.round(bubbleTop)}px)`;
      if (arrowEl) {
        if (arrowStyle) {
          arrowEl.style.display = "block";
          arrowEl.style.left = arrowStyle.x !== null ? `${arrowStyle.x}px` : "";
          arrowEl.style.top = arrowStyle.side === "bottom" ? "-6px" : "";
          arrowEl.style.bottom = arrowStyle.side === "top" ? "-6px" : "";
          arrowEl.style.borderWidth = arrowStyle.side === "bottom" ? "1px 0 0 1px" : "0 1px 1px 0";
        } else {
          arrowEl.style.display = "none";
        }
      }
      setEdge((current) => (current === nextEdge ? current : nextEdge));

      if (showSpot && targetRect && highlight) {
        spot.style.display = "block";
        spot.style.transform = `translate(${targetRect.left - SPOT_PAD - origin.left}px, ${
          targetRect.top - SPOT_PAD - origin.top
        }px)`;
        spot.style.width = `${targetRect.width + SPOT_PAD * 2}px`;
        spot.style.height = `${targetRect.height + SPOT_PAD * 2}px`;
      } else {
        spot.style.display = "none";
      }

      // Rái Cá: theo hình chữ nhật THẬT của bong bóng sau khi đặt
      const bubbleBox = toRect(bubbleEl.getBoundingClientRect());
      const placed = placeMascot({ target: targetRect, bubble: bubbleBox, viewport });
      setFlip((current) => (current === placed.flip ? current : placed.flip));
      moveMascot({ x: placed.x - origin.left, y: placed.y - origin.top });

      // Mũi tên minh hoạ (Kanban): chỉ máy tính, chỉ khi cả hai cột đang hiện
      const svg = arrowSvgRef.current;
      const path = arrowPathRef.current;
      if (svg && path) {
        if (arrowPair && !mobile && arrowPair.from.isConnected && arrowPair.to.isConnected) {
          const a = arrowPair.from.getBoundingClientRect();
          const b = arrowPair.to.getBoundingClientRect();
          const x1 = a.right - origin.left;
          const y1 = a.top + a.height / 2 - origin.top;
          const x2 = b.left - origin.left;
          const y2 = b.top + b.height / 2 - origin.top;
          const midX = (x1 + x2) / 2;
          path.setAttribute("d", `M ${x1} ${y1} Q ${midX} ${Math.min(y1, y2) - 40} ${x2} ${y2}`);
          svg.style.display = "block";
        } else {
          svg.style.display = "none";
        }
      }
    };

    const run = () => void update();
    const cleanupAuto = target
      ? autoUpdate(target, bubbleEl, run, { layoutShift: true })
      : (() => {
          window.addEventListener("resize", run);
          window.addEventListener("scroll", run, true);
          return () => {
            window.removeEventListener("resize", run);
            window.removeEventListener("scroll", run, true);
          };
        })();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", run);
    vv?.addEventListener("scroll", run);
    run();

    return () => {
      seq++;
      cleanupAuto();
      vv?.removeEventListener("resize", run);
      vv?.removeEventListener("scroll", run);
    };
  }, [
    target,
    stepKey,
    quiet,
    highlight,
    placement,
    reducedMotion,
    bottomInset,
    topInset,
    arrowPair,
    bubbleRef,
    bubble.text,
    bubble.k,
    bubble.n,
    bubble.resolution,
    bubble.canBack,
    bubble.canNext,
    bubble.missingTourLabel,
  ]);

  // Hủy bay khi rời bài
  useEffect(
    () => () => {
      flying.current?.cancel();
    },
    [],
  );

  return (
    <div
      ref={rootRef}
      data-tour-layer=""
      className="pointer-events-none fixed top-0 left-0 z-[60] size-0"
    >
      <div
        ref={spotRef}
        aria-hidden="true"
        data-tour-spot=""
        style={{
          display: "none",
          position: "fixed",
          top: 0,
          left: 0,
          borderRadius: 8,
          outline: "3px solid var(--ring)",
          boxShadow: inDialog ? undefined : "0 0 0 200vmax rgb(0 0 0 / 0.5)",
          pointerEvents: "none",
        }}
      />
      <svg
        ref={arrowSvgRef}
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none fixed top-0 left-0 hidden size-full overflow-visible"
        style={{ display: "none" }}
      >
        <path
          ref={arrowPathRef}
          fill="none"
          stroke="var(--ring)"
          strokeWidth="3"
          strokeDasharray="6 6"
          strokeLinecap="round"
        />
      </svg>
      <TourMascot
        ref={mascotRef}
        state={landed ? mascotState : "idle"}
        reducedMotion={reducedMotion}
        theme={theme}
        flip={flip_}
      />
      <TourBubble ref={bubbleRef} {...bubble} edge={edge} />
    </div>
  );
}
