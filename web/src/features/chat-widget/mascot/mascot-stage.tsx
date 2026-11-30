"use client";

import {
  Component,
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { MASCOT_BOX_CLASS } from "../components/panel-layout";
import { ACTIVE_SKIN } from "./active-skin";
import { browserRenderEnv, chooseRenderMode, rememberTwoD, type RenderMode } from "./render-mode";
import type { FailureReason, MascotProps } from "./types";
import { useGaze } from "./use-mascot";

// Khung linh vật: hiện 2.5D NGAY, rồi nếu máy đủ điều kiện thì tải chunk 3D ở nền và mờ chéo 150ms
// sang 3D khi khung hình đầu đã vẽ. Lỗi tải / mất context / quá chậm → ở lại 2.5D và nhớ "2d" cho cả
// tab. Khung có kích thước cố định nên đổi 2.5D ↔ 3D không dời bố cục (AC-04.4). Là trang trí: aria-hidden.

const Otter3D = ACTIVE_SKIN.load3D ? lazy(ACTIVE_SKIN.load3D) : null;
const FADE_MS = 150;

class Boundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Lỗi tải / dựng 3D đã có 2.5D thay thế: không báo Sentry (design chat-widget mục 5)
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Props = Omit<MascotProps, "onReady" | "onFailure"> & { className?: string };

export function MascotStage({ state, liveRef, reducedMotion, theme, className }: Props) {
  const Flat = ACTIVE_SKIN.Flat;
  const containerRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<RenderMode>("2d");
  const [ready3d, setReady3d] = useState(false);
  const [flatGone, setFlatGone] = useState(false);

  useGaze(containerRef, liveRef, true);

  // Chọn 3D sau khung hình đầu (startTransition): khung và lời chào không phải chờ
  useEffect(() => {
    if (!ACTIVE_SKIN.load3D || reducedMotion) return;
    startTransition(() => setMode(chooseRenderMode(browserRenderEnv(reducedMotion))));
  }, [reducedMotion]);

  const fail = useCallback((_reason: FailureReason) => {
    rememberTwoD();
    setMode("2d");
    setReady3d(false);
    setFlatGone(false);
  }, []);

  // Bản 2.5D rút đi sau khi mờ chéo xong (khỏi tốn một vòng vẽ nữa)
  useEffect(() => {
    if (!ready3d) return;
    const id = setTimeout(() => setFlatGone(true), FADE_MS + 20);
    return () => clearTimeout(id);
  }, [ready3d]);

  const show3d = mode === "3d" && !reducedMotion && Otter3D !== null;

  // Rời 3D (reduced-motion bật, hoặc lỗi) thì quên "đã sẵn sàng / 2.5D đã rút": bật lại 3D sau đó phải
  // bắt đầu từ 2.5D hiện đủ rồi mới mờ chéo, không để khoảng trống. Chỉnh state ngay trong lúc render
  // (cách React khuyến nghị cho state suy ra từ prop) nên không cần effect.
  const [wasShow3d, setWasShow3d] = useState(false);
  if (wasShow3d !== show3d) {
    setWasShow3d(show3d);
    if (!show3d) {
      setReady3d(false);
      setFlatGone(false);
    }
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-mode={show3d ? "3d" : "2d"}
      className={cn("relative", MASCOT_BOX_CLASS, className)}
    >
      {!flatGone || !show3d ? (
        <div
          className="absolute inset-0 motion-safe:transition-opacity"
          style={{ opacity: ready3d && show3d ? 0 : 1, transitionDuration: `${FADE_MS}ms` }}
        >
          <Flat state={state} liveRef={liveRef} reducedMotion={reducedMotion} theme={theme} />
        </div>
      ) : null}
      {show3d && Otter3D ? (
        <div
          className="absolute inset-0 motion-safe:transition-opacity"
          style={{ opacity: ready3d ? 1 : 0, transitionDuration: `${FADE_MS}ms` }}
        >
          <Boundary onError={() => fail("load")}>
            <Suspense fallback={null}>
              <Otter3D
                state={state}
                liveRef={liveRef}
                reducedMotion={reducedMotion}
                theme={theme}
                onReady={() => setReady3d(true)}
                onFailure={fail}
              />
            </Suspense>
          </Boundary>
        </div>
      ) : null}
    </div>
  );
}
