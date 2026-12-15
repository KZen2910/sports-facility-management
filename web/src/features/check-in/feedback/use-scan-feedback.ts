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

  // Âm thanh bật: mở khoá ở cử chỉ đầu tiên của người dùng (chính sách autoplay)
  useEffect(() => {
    if (!settings.sound) return;
    const onGesture = () => sharedTonePlayer().unlock();
    const options = { capture: true, once: true } as const;
    window.addEventListener("pointerdown", onGesture, options);
    window.addEventListener("keydown", onGesture, options);
    return () => {
      window.removeEventListener("pointerdown", onGesture, options);
      window.removeEventListener("keydown", onGesture, options);
    };
  }, [settings.sound]);

  const signal = useCallback((kind: ScanSignal) => {
    const current = settingsRef.current;
    if (current.vibrate) vibrate(kind);
    if (current.sound && kind !== "valid") sharedTonePlayer().play(kind);
  }, []);

  return { signal, unlock };
}
