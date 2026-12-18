"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createGestureController,
  type GestureController,
  type ZoomGestureOptions,
} from "./gesture-controller";

export { defaultMeasure, trackTransform } from "./gesture-controller";
export type { Measure, ZoomGestureOptions } from "./gesture-controller";

// Hook gắn / gỡ máy trạng thái cử chỉ (gesture-controller.ts) vào nội dung dialog và giữ mức phóng để vẽ
// aria-disabled của nút + / −.
export function useZoomGestures(options: ZoomGestureOptions) {
  const { root } = options;
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const [state, setState] = useState<{ root: HTMLElement | null; scale: number }>({
    root: null,
    scale: 1,
  });
  const scale = state.root === root ? state.scale : 1;
  const controller = useRef<GestureController | null>(null);

  useEffect(() => {
    if (!root) return;
    const created = createGestureController(
      root,
      () => optionsRef.current,
      (next) => setState({ root, scale: next }),
    );
    controller.current = created;
    return () => {
      controller.current = null;
      created.dispose();
    };
  }, [root]);

  const zoomIn = useCallback(() => controller.current?.step(1), []);
  const zoomOut = useCallback(() => controller.current?.step(-1), []);
  const resetZoom = useCallback(() => controller.current?.reset(), []);

  return { scale, zoomIn, zoomOut, resetZoom };
}
