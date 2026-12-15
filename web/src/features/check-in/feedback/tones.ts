// Tiếng báo tổng hợp bằng Web Audio, KHÔNG có file âm thanh (ui-polish-2 4.4, ADR-0034). AudioContext
// chỉ được tạo lười (khi Âm thanh bật); trình duyệt chặn autoplay thì context ở `suspended` và bị bỏ qua
// im lặng (BR-07): không toast, không console.error.

export type ToneKind = "success" | "error";

type Note = { freq: number; at: number; dur: number };
type Tone = { wave: OscillatorType; notes: Note[] };

/** success: 2 nốt sine 880 → 1320 Hz ("ting", ~0,24 s); error: 2 nốt triangle 220 Hz ("bụp bụp", ~0,28 s). */
export const TONES: Record<ToneKind, Tone> = {
  success: {
    wave: "sine",
    notes: [
      { freq: 880, at: 0, dur: 0.11 },
      { freq: 1320, at: 0.11, dur: 0.11 },
    ],
  },
  error: {
    wave: "triangle",
    notes: [
      { freq: 220, at: 0, dur: 0.1 },
      { freq: 220, at: 0.16, dur: 0.1 },
    ],
  },
};

const PEAK_GAIN = 0.18;
const TAIL = 0.02;

type AudioContextCtor = new () => AudioContext;

function defaultCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

export type TonePlayer = {
  unlock: () => void;
  play: (kind: ToneKind) => void;
  /** Tạm dừng AudioContext (rời trang, ẩn tab) để không giữ thiết bị âm thanh; không tạo context mới. */
  suspend: () => void;
  /** Context đã có và đang chạy (tiếng phát được ngay). */
  isRunning: () => boolean;
};

export function createTonePlayer(
  getCtor: () => AudioContextCtor | undefined = defaultCtor,
): TonePlayer {
  let context: AudioContext | null = null;

  const ensure = (): AudioContext | null => {
    if (context) return context;
    try {
      const Ctor = getCtor();
      if (!Ctor) return null;
      context = new Ctor();
      return context;
    } catch {
      return null;
    }
  };

  return {
    /** Gọi trong cử chỉ người dùng (chạm, phím) để trình duyệt cho phát tiếng. */
    unlock() {
      try {
        const ctx = ensure();
        if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      } catch {
        // bỏ qua
      }
    },
    suspend() {
      try {
        if (context && context.state === "running") void context.suspend().catch(() => undefined);
      } catch {
        // bỏ qua
      }
    },
    isRunning() {
      return context !== null && context.state === "running";
    },
    play(kind) {
      try {
        if (typeof document !== "undefined" && document.hidden) return;
        const ctx = ensure();
        if (!ctx || ctx.state !== "running") return;
        const { wave, notes } = TONES[kind];
        const base = ctx.currentTime;
        for (const note of notes) {
          const start = base + note.at;
          const end = start + note.dur;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = wave;
          osc.frequency.setValueAtTime(note.freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(PEAK_GAIN, start + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, end);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(end + TAIL);
        }
      } catch {
        // bỏ qua
      }
    },
  };
}

let shared: TonePlayer | null = null;

/** Bộ phát dùng chung của trang (AudioContext chỉ tạo khi có người gọi unlock / play). */
export function sharedTonePlayer(): TonePlayer {
  shared ??= createTonePlayer();
  return shared;
}
