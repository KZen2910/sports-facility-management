import type { MascotState } from "./types";

// Máy trạng thái linh vật (design chat-widget 4.5): hàm thuần next(state, event). Hẹn giờ do
// use-mascot.ts đặt theo holdMs; hết hạn gửi TIMEOUT kèm trạng thái đã hẹn cho (`from`) để một hẹn giờ
// cũ không làm đổi trạng thái mới.

export type ReplyOutcome = "link" | "normal" | "sorry";

export type MascotEvent =
  | { type: "OPEN"; hasHistory: boolean }
  | { type: "ASK" }
  | { type: "REPLY_START" }
  | { type: "REPLY_DONE"; outcome: ReplyOutcome }
  | { type: "TIMEOUT"; from: MascotState }
  | { type: "CLOSE" };

export type MascotStep = {
  state: MascotState;
  /** Hẹn TIMEOUT sau bấy nhiêu ms; null = không hẹn. */
  holdMs: number | null;
  /** false = sự kiện bị bỏ qua, giữ nguyên trạng thái và hẹn giờ hiện có. */
  changed: boolean;
};

export const WAVE_MS = 1600;
export const POINT_MS = 1200;
export const HAPPY_MS = 1500;
export const SORRY_MS = 2000;

const go = (state: MascotState, holdMs: number | null = null): MascotStep => ({
  state,
  holdMs,
  changed: true,
});

export function next(state: MascotState, event: MascotEvent): MascotStep {
  switch (event.type) {
    case "OPEN":
      return event.hasHistory ? go("idle") : go("wave", WAVE_MS);
    case "ASK":
      // Hỏi giữa chừng luôn thắng, từ bất kỳ trạng thái nào
      return go("thinking");
    case "REPLY_START":
      return state === "thinking" ? go("talking") : { state, holdMs: null, changed: false };
    case "REPLY_DONE": {
      if (state !== "talking") return { state, holdMs: null, changed: false };
      if (event.outcome === "link") return go("point", POINT_MS);
      if (event.outcome === "sorry") return go("sorry", SORRY_MS);
      return go("happy", HAPPY_MS);
    }
    case "TIMEOUT": {
      if (event.from !== state) return { state, holdMs: null, changed: false };
      if (state === "wave") return go("idle");
      if (state === "point") return go("happy", HAPPY_MS);
      if (state === "happy" || state === "sorry") return go("idle");
      return { state, holdMs: null, changed: false };
    }
    case "CLOSE":
      return go("idle");
  }
}
