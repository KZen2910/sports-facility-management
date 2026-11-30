"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { createFpsGuard } from "../../render-mode";
import type { MascotProps } from "../../types";
import { OtterModel } from "./otter-model";

// Canvas R3F (tầng 2). CHỈ thư mục three/ được import `three` / `@react-three/*` (ESLint
// no-restricted-imports + chat-widget.bundle.test.ts). Canvas cố định kích thước theo khung cha
// (96×96 máy tính, 112×112 điện thoại), dpr ≤ 1.75, tab ẩn thì frameloop "never", gỡ component thì
// R3F tự dispose và dừng vòng vẽ.

/** Báo "đã vẽ khung đầu" và canh FPS: dưới 30 khung / giây trong 2 giây (sau 500ms đầu) → "slow". */
function Watchdog({ onReady, onFailure }: Pick<MascotProps, "onReady" | "onFailure">) {
  const [guard] = useState(createFpsGuard);
  const ready = useRef(false);
  const failed = useRef(false);
  const frameId = useRef(0);
  const latest = useRef({ onReady, onFailure });
  useEffect(() => {
    latest.current = { onReady, onFailure };
  });

  useEffect(() => {
    // Tab vừa hiện lại: đo lại từ đầu, không kết luận "chậm" vì tab bị ẩn
    const onVisibility = () => {
      if (!document.hidden) guard.reset();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [guard]);

  // Gỡ component trước khi khung kế tiếp tới thì huỷ, không gọi onReady cho khung đã đóng
  useEffect(() => () => cancelAnimationFrame(frameId.current), []);

  useFrame(() => {
    if (!ready.current) {
      ready.current = true;
      // useFrame chạy trước khi vẽ: chờ khung kế tiếp để chắc khung đầu đã lên màn hình
      frameId.current = requestAnimationFrame(() => latest.current.onReady?.());
    }
    if (failed.current) return;
    if (guard.frame(performance.now()) === "slow") {
      failed.current = true;
      latest.current.onFailure?.("slow");
    }
  });
  return null;
}

export default function Otter3D({
  state,
  liveRef,
  reducedMotion,
  theme,
  onReady,
  onFailure,
}: MascotProps) {
  const [visible, setVisible] = useState(() => !document.hidden);
  // R3F gọi forceContextLoss khi gỡ Canvas (đóng khung): sự kiện đó KHÔNG được coi là lỗi, nếu không
  // đóng khung sẽ ghi "2d" cho cả tab. Gỡ listener và đặt cờ khi unmount.
  const disposed = useRef(false);
  const removeContextListener = useRef<(() => void) | null>(null);
  const latestFailure = useRef(onFailure);
  useEffect(() => {
    latestFailure.current = onFailure;
  });
  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      removeContextListener.current?.();
      removeContextListener.current = null;
    };
  }, []);
  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return (
    <Canvas
      frameloop={visible ? "always" : "never"}
      dpr={[1, 1.75]}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      camera={{ fov: 30, position: [0, -0.1, 9.5], near: 0.1, far: 50 }}
      style={{ width: "100%", height: "100%" }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        const onLost = (event: Event) => {
          event.preventDefault();
          if (!disposed.current) latestFailure.current?.("context-lost");
        };
        canvas.addEventListener("webglcontextlost", onLost);
        removeContextListener.current = () =>
          canvas.removeEventListener("webglcontextlost", onLost);
      }}
    >
      <OtterModel state={state} liveRef={liveRef} reducedMotion={reducedMotion} theme={theme} />
      <Watchdog onReady={onReady} onFailure={onFailure} />
    </Canvas>
  );
}
