import type { Tour, TourStep } from "./config";
import { matchRoute, type TourHref } from "./routes";
import type { TourTarget } from "./targets";

// Máy trạng thái THUẦN của bộ chạy (design 4.5): reduce(state, event, tour) → { state, effects }.
// Effect là dữ liệu; tour-runner.tsx thực thi (đổi URL, lưu, trả focus). Không đụng DOM nên test phủ mọi
// cạnh mà không cần jsdom.

export type Phase =
  | "routing" // chờ trang đúng của bước
  | "resolving" // đang tìm phần tử đích (Rái Cá "đang nghĩ")
  | "showing" // đang chỉ vào phần tử đích
  | "missingShown" // không tìm thấy: câu thay thế giữa màn hình
  | "hidden" // hộp thoại lạ đang mở: ẩn lớp hướng dẫn
  | "done"
  | "paused"
  | "exited";

export type MachineState = {
  phase: Phase;
  /** Chỉ số bước hiện tại trong tour.steps. */
  index: number;
  /** Số bước trước điểm xem tiếp, tính là ĐÃ HIỆN (không phải đã bỏ): bong bóng hiện "Bước 3/6" như danh sách. */
  offset: number;
  /** Bước đã bỏ: trước điểm bắt đầu, hoặc optional không thấy. Không tính vào n. */
  skipped: readonly number[];
  /** Các bước đã hiện (gồm bước hiện tại khi đã hiện), để "Quay lại" chỉ lùi về bước đã hiện. */
  shown: readonly number[];
  pathname: string;
  /** Phase trước khi bị ẩn bởi hộp thoại lạ. */
  hiddenFrom: "showing" | "missingShown" | "resolving" | null;
  /** Bước đã thử "Tiếp" nhưng href lấy từ phần tử không an toàn: "Tiếp" bị khoá ở bước đó. */
  unsafeAt: number | null;
  /** Lời chúc cuối bài ("Bạn làm được rồi!") khi tự hoàn tất bằng mốc doneWhen. */
  celebrated: boolean;
};

export type Effect =
  | { type: "navigate"; href: TourHref }
  | { type: "navigate-from"; target: TourTarget }
  | { type: "history-back" }
  | { type: "save"; status: "doing" | "done"; stepId: string | null; k?: number; n?: number }
  | { type: "finish"; reason: "done" | "exit" | "paused"; celebrate: boolean };

export type MachineEvent =
  | { type: "PATH_CHANGED"; pathname: string }
  | { type: "TARGET_FOUND" }
  | { type: "TARGET_MISSING" } // hết 5 giây, trang rỗng / lỗi, hoặc inDialog mà chưa có hộp thoại
  | { type: "TARGET_LOST" }
  | { type: "HREF_UNSAFE" }
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "USER_CLICKED" }
  | { type: "FOREIGN_DIALOG"; open: boolean }
  | { type: "DONE_MARKER" }
  | { type: "EXIT" };

export type Result = { state: MachineState; effects: Effect[] };

const stay = (state: MachineState): Result => ({ state, effects: [] });

const isLive = (phase: Phase) => phase !== "done" && phase !== "paused" && phase !== "exited";

/** Số bước tính cho "Bước k/n": n bỏ các bước đã bỏ; k tính trên bước đã hiện. */
export function progressOf(state: MachineState, tour: Tour): { k: number; n: number } {
  const n = Math.max(1, tour.steps.length - state.skipped.length);
  const shownCount = state.shown.includes(state.index)
    ? state.shown.length
    : state.shown.length + 1;
  const k = state.offset + shownCount;
  return { k: Math.min(k, n), n };
}

export const stepOf = (state: MachineState, tour: Tour): TourStep => tour.steps[state.index];

/** Bước kế có đi được từ trang này không (bước chờ bấm ở /venues không có `next` thì phải chờ người dùng bấm). */
export function canGoNext(state: MachineState, tour: Tour): boolean {
  if (state.phase !== "showing" && state.phase !== "missingShown") return false;
  if (state.unsafeAt === state.index) return false;
  const step = tour.steps[state.index];
  const nextStep = tour.steps[state.index + 1];
  if (!nextStep) return true;
  if (step.next) return true;
  return matchRoute(nextStep.path, state.pathname) || step.path === nextStep.path;
}

const withSkipped = (state: MachineState, indexes: readonly number[]): readonly number[] => [
  ...new Set([...state.skipped, ...indexes]),
];

// Lưu kèm "bước k/n" đúng như bong bóng (đã trừ bước bỏ), để danh sách hiện cùng số (BR-06)
const savingDoing = (state: MachineState, tour: Tour): Effect => ({
  type: "save",
  status: "doing",
  stepId: tour.steps[state.index]?.id ?? null,
  ...progressOf(state, tour),
});

/** Bắt đầu / xem tiếp (design 4.5 "Bắt đầu / xem tiếp", QT-1, QT-5). */
export function start(tour: Tour, resumeStepId: string | null, pathname: string): Result {
  let from = Math.max(
    0,
    tour.steps.findIndex((step) => step.id === resumeStepId),
  );
  // QT-5: bước đang dở ở trang cần tham số mà người dùng không ở đó → xem tiếp từ đầu bài
  const resumeStep = tour.steps[from];
  if (from > 0 && resumeStep && !matchRoute(resumeStep.path, pathname)) {
    const needsParams = resumeStep.path === "/venues/[slug]" || resumeStep.path === "/booking/new";
    if (needsParams) from = 0;
  }
  let index = tour.steps.findIndex((step, i) => i >= from && matchRoute(step.path, pathname));
  const effects: Effect[] = [];
  let phase: Phase = "resolving";
  if (index < 0) {
    index = tour.steps.findIndex((step, i) => i >= from && matchRoute(step.path, tour.startHref));
    if (index < 0) index = from;
    phase = "routing";
    effects.push({ type: "navigate", href: tour.startHref });
  }
  // Xem tiếp (from > 0): các bước trước đó đã hiện ở lần chạy trước → tính vào k, không trừ khỏi n.
  // Bước bị bỏ vì khác trang (từ `from` tới `index`) mới là "đã bỏ".
  const offset = from;
  const skipped = Array.from({ length: Math.max(0, index - from) }, (_, i) => from + i);
  return {
    state: {
      phase,
      index,
      skipped,
      shown: [],
      pathname,
      hiddenFrom: null,
      celebrated: false,
      unsafeAt: null,
      offset,
    },
    effects,
  };
}

function finishDone(state: MachineState, celebrate: boolean): Result {
  return {
    state: { ...state, phase: "done", hiddenFrom: null, celebrated: celebrate },
    effects: [
      { type: "save", status: "done", stepId: null },
      { type: "finish", reason: "done", celebrate },
    ],
  };
}

/** Sang bước kế (sau Tiếp, người dùng tự bấm, hoặc bỏ bước optional). `nav` = đổi URL kèm theo. */
function advance(
  state: MachineState,
  tour: Tour,
  options: { nav?: Effect; dropCurrent?: boolean } = {},
): Result {
  const skipped = options.dropCurrent ? withSkipped(state, [state.index]) : state.skipped;
  const nextIndex = state.index + 1;
  if (nextIndex >= tour.steps.length) return finishDone({ ...state, skipped }, false);
  const nextStep = tour.steps[nextIndex];
  const here = matchRoute(nextStep.path, state.pathname);
  const next: MachineState = {
    ...state,
    phase: options.nav || !here ? "routing" : "resolving",
    index: nextIndex,
    skipped,
    hiddenFrom: null,
  };
  return { state: next, effects: options.nav ? [options.nav] : [] };
}

function pathChanged(state: MachineState, tour: Tour, pathname: string): Result {
  const moved = { ...state, pathname };
  const current = tour.steps[state.index];
  if (matchRoute(current.path, pathname)) {
    // Đúng trang của bước hiện tại: đang chờ trang (routing) thì tìm phần tử; còn lại giữ nguyên.
    if (state.phase === "routing") return { state: { ...moved, phase: "resolving" }, effects: [] };
    return { state: moved, effects: [] };
  }
  // Khớp một bước phía sau (người dùng tự bấm ô giờ…): đi tiếp, bỏ các bước ở giữa
  const ahead = tour.steps.findIndex(
    (step, i) => i > state.index && matchRoute(step.path, pathname),
  );
  if (ahead >= 0) {
    const between = Array.from({ length: ahead - state.index }, (_, i) => state.index + i).filter(
      (i) => !state.shown.includes(i),
    );
    return {
      state: {
        ...moved,
        phase: "resolving",
        index: ahead,
        skipped: withSkipped(state, between),
        hiddenFrom: null,
      },
      effects: [],
    };
  }
  // Khớp một bước đã hiện trước đó (nút Back của trình duyệt): về bước cuối của trang đó
  const back = [...state.shown].reverse().find((i) => matchRoute(tour.steps[i].path, pathname));
  if (back !== undefined) {
    return {
      state: {
        ...moved,
        phase: "resolving",
        index: back,
        shown: state.shown.filter((i) => i < back),
        hiddenFrom: null,
      },
      effects: [],
    };
  }
  // Trang ngoài bài (kể cả /login khi hết phiên): tạm dừng, lưu "Đang dở", không đuổi theo
  return {
    state: { ...moved, phase: "paused", hiddenFrom: null },
    effects: [savingDoing(state, tour), { type: "finish", reason: "paused", celebrate: false }],
  };
}

export function reduce(state: MachineState, event: MachineEvent, tour: Tour): Result {
  if (!isLive(state.phase)) return stay(state);
  const step = tour.steps[state.index];

  switch (event.type) {
    case "PATH_CHANGED":
      if (event.pathname === state.pathname) return stay(state);
      return pathChanged(state, tour, event.pathname);

    case "TARGET_FOUND": {
      if (state.phase !== "resolving") return stay(state);
      const shown = state.shown.includes(state.index) ? state.shown : [...state.shown, state.index];
      const next = { ...state, phase: "showing" as const, shown, unsafeAt: null };
      return { state: next, effects: [savingDoing(next, tour)] };
    }

    case "TARGET_MISSING": {
      if (state.phase !== "resolving") return stay(state);
      if (step.optional) return advance(state, tour, { dropCurrent: true });
      const shown = state.shown.includes(state.index) ? state.shown : [...state.shown, state.index];
      const next = { ...state, phase: "missingShown" as const, shown };
      return { state: next, effects: [savingDoing(next, tour)] };
    }

    case "HREF_UNSAFE": {
      // "Tiếp" cần href lấy từ phần tử nhưng không an toàn: coi như phần tử không thấy
      if (state.phase !== "showing") return stay(state);
      return { state: { ...state, phase: "missingShown", unsafeAt: state.index }, effects: [] };
    }

    case "TARGET_LOST": {
      if (state.phase !== "showing") return stay(state);
      // Mất đích (hộp thoại đóng): về bước "chờ bấm" gần nhất phía trước
      let back = -1;
      for (let i = state.index - 1; i >= 0; i--) {
        if (tour.steps[i].kind === "await-click" && !state.skipped.includes(i)) {
          back = i;
          break;
        }
      }
      if (back < 0) return { state: { ...state, phase: "resolving" }, effects: [] };
      return {
        state: {
          ...state,
          phase: "resolving",
          index: back,
          shown: state.shown.filter((i) => i < back),
        },
        effects: [],
      };
    }

    case "NEXT":
    case "USER_CLICKED": {
      if (state.phase !== "showing" && state.phase !== "missingShown") return stay(state);
      const isLast = state.index === tour.steps.length - 1;
      if (isLast) return event.type === "NEXT" ? finishDone(state, false) : stay(state);
      if (event.type === "NEXT" && !canGoNext(state, tour)) return stay(state);
      if (event.type === "NEXT" && step.next) {
        const nav: Effect =
          "href" in step.next
            ? { type: "navigate", href: step.next.href }
            : { type: "navigate-from", target: step.next.hrefFrom };
        return advance(state, tour, { nav });
      }
      return advance(state, tour);
    }

    case "BACK": {
      if (state.phase !== "showing" && state.phase !== "missingShown") return stay(state);
      const before = state.shown.filter((i) => i !== state.index);
      const previous = before[before.length - 1];
      if (previous === undefined) return stay(state);
      const prevStep = tour.steps[previous];
      const here = matchRoute(prevStep.path, state.pathname);
      return {
        state: {
          ...state,
          phase: here ? "resolving" : "routing",
          index: previous,
          shown: before.slice(0, -1),
        },
        effects: here ? [] : [{ type: "history-back" }],
      };
    }

    case "FOREIGN_DIALOG": {
      if (event.open) {
        if (state.phase === "hidden") return stay(state);
        if (
          state.phase !== "showing" &&
          state.phase !== "missingShown" &&
          state.phase !== "resolving"
        )
          return stay(state);
        return {
          state: { ...state, phase: "hidden", hiddenFrom: state.phase },
          effects: [],
        };
      }
      if (state.phase !== "hidden") return stay(state);
      return {
        state: { ...state, phase: state.hiddenFrom ?? "showing", hiddenFrom: null },
        effects: [],
      };
    }

    case "DONE_MARKER":
      return finishDone(state, true);

    case "EXIT":
      return {
        state: { ...state, phase: "exited", hiddenFrom: null },
        effects: [savingDoing(state, tour), { type: "finish", reason: "exit", celebrate: false }],
      };
  }
}
