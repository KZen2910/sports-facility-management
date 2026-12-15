"use client";

import { useId, useSyncExternalStore } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { canVibrate } from "../feedback/haptics";
import { sharedTonePlayer } from "../feedback/tones";
import { useFeedbackSettings } from "../feedback/use-feedback-settings";

// Hai công tắc phản hồi quét mã (ui-polish-2 4.4, AC-04.4): Âm thanh (mặc định tắt) và Rung (mặc định
// bật), lưu theo thiết bị. Máy không có navigator.vibrate (iOS Safari): công tắc Rung vẫn hiện nhưng bị
// khoá kèm chữ "Thiết bị không hỗ trợ" (QB-3).

const noopSubscribe = () => () => undefined;

export function FeedbackSwitches() {
  const { settings, setFeedback } = useFeedbackSettings();
  // Server snapshot = true để HTML server khớp lúc hydrate; máy không hỗ trợ cập nhật ngay sau đó
  const vibrateSupported = useSyncExternalStore(noopSubscribe, canVibrate, () => true);
  const soundId = useId();
  const vibrateId = useId();
  const hintId = useId();

  return (
    <div
      role="group"
      aria-label="Phản hồi quét check-in"
      className="flex flex-wrap gap-x-6 gap-y-1"
    >
      <div className="flex min-h-11 items-center gap-2">
        <Switch
          id={soundId}
          checked={settings.sound}
          onCheckedChange={(sound) => {
            // Bật Âm thanh là một cử chỉ người dùng: mở khoá AudioContext ngay (chính sách autoplay)
            if (sound) sharedTonePlayer().unlock();
            setFeedback({ sound });
          }}
        />
        <Label htmlFor={soundId} className="text-sm">
          Âm thanh
        </Label>
      </div>
      <div className="flex min-h-11 items-center gap-2">
        <Switch
          id={vibrateId}
          checked={vibrateSupported && settings.vibrate}
          disabled={!vibrateSupported}
          aria-describedby={vibrateSupported ? undefined : hintId}
          onCheckedChange={(vibrate) => setFeedback({ vibrate })}
        />
        <Label htmlFor={vibrateId} className="text-sm">
          Rung
        </Label>
        {!vibrateSupported && (
          <span id={hintId} className="text-xs text-muted-foreground">
            Thiết bị không hỗ trợ
          </span>
        )}
      </div>
    </div>
  );
}
