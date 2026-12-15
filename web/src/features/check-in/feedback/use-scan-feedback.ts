"use client";

import { useCallback, useEffect, useRef } from "react";
import { vibrate, type HapticKind } from "./haptics";
import { sharedTonePlayer } from "./tones";
import { useFeedbackSettings } from "./use-feedback-settings";

// Một chỗ gọi phản hồi quét mã (ui-polish-2 4.4): `signal(kind)` đọc cài đặt rồi rung / phát tiếng.
// "valid" (mã hợp lệ) chỉ rung, KHÔNG có tiếng (TQ-7): tiếng "ting" luôn nghĩa là "đã check-in xong".

export type ScanSignal = HapticKind;

export function useScanFeedback(): { signal: (kind: ScanSignal) => void; unlock: () => void } {
  const { settings } = useFeedbackSettings();
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const unlock = useCallback(() => {
    if (settingsRef.current.sound) sharedTonePlayer().unlock();
  }, []);

  // Âm thanh bật: mở khoá ở cử chỉ của người dùng (chính sách autoplay) cho tới khi context đã chạy.
  // Ẩn tab / rời trang thì tạm dừng context; quay lại mà context chưa chạy thì gắn lại listener mở khoá.
  useEffect(() => {
    if (!settings.sound) return;
    const options = { capture: true } as const;
    const detach = () => {
      window.removeEventListener("pointerdown", onGesture, options);
      window.removeEventListener("keydown", onGesture, options);
    };
    const attach = () => {
      // Cùng hàm + cùng capture thì addEventListener không gắn trùng
      window.addEventListener("pointerdown", onGesture, options);
      window.addEventListener("keydown", onGesture, options);
    };
    function onGesture() {
      const player = sharedTonePlayer();
      if (player.isRunning()) detach();
      else player.unlock();
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sharedTonePlayer().suspend();
      else if (!sharedTonePlayer().isRunning()) attach();
    };
    const onPageHide = () => sharedTonePlayer().suspend();
    attach();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      detach();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      sharedTonePlayer().suspend();
    };
  }, [settings.sound]);

  const signal = useCallback((kind: ScanSignal) => {
    const current = settingsRef.current;
    if (current.vibrate) vibrate(kind);
    if (current.sound && kind !== "valid") sharedTonePlayer().play(kind);
  }, []);

  return { signal, unlock };
}
