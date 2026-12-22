import type { CoupletId } from "@/lib/tet-couplets";
import { gateOpen, loadFireworks, loadFx } from "./gsap-gate";
import { loadStill, loadSvg, preload, type InlineFile, type StillFile } from "./inline-svg";
import { createStillCanvas, type StillAlign } from "./still-canvas";

// Dựng hình Tết inline (tet-theme design 4.2, 4.5): Hero, câu đối ảnh bìa, lề hai bên. Chunk lười do
// `SeasonInline` nạp sau `load` + lúc rảnh; mỗi hàm `mount*` trả về hàm gỡ. Trạng thái mặc định của mọi
// hình là trạng thái cuối (không animation ở đợt này). Mọi hình `aria-hidden`, bố cục do CSS
// (app/home-tet.css, components/theme/season-inline.css), tên lớp / biến của SVG giữ nguyên cho hiệu ứng.

export type InlineKind = "hero" | "couplet" | "margin";
export type InlineOptions = { left?: CoupletId; right?: CoupletId };

const root = () => document.documentElement;
const isDark = () => root().classList.contains("dark");
const media = (query: string) => window.matchMedia(query);

/** Gọi `run` ngay và mỗi khi <html> đổi lớp / con giáp hoặc truy vấn media đổi; trả hàm gỡ. */
function watch(run: () => void, queries: readonly string[]): () => void {
  const lists = queries.map(media);
  const observer = new MutationObserver(run);
  observer.observe(root(), { attributes: true, attributeFilter: ["class", "data-season-zodiac"] });
  for (const list of lists) list.addEventListener("change", run);
  run();
  return () => {
    observer.disconnect();
    for (const list of lists) list.removeEventListener("change", run);
  };
}

/** Thay toàn bộ con của host bằng `nodes`; lần đầu hiện dần 200 ms (CSS, theo `data-ready`). */
function show(host: HTMLElement, nodes: readonly Element[]) {
  host.replaceChildren(...nodes);
  host.setAttribute("data-ready", "");
}

/** Vòng đời một lượt dựng bất đồng bộ: lượt mới huỷ lượt cũ. */
function latest() {
  let token = 0;
  return {
    next: () => {
      token += 1;
      const mine = token;
      return () => mine === token;
    },
    cancel: () => {
      token += 1;
    },
  };
}

function tagged<T extends Element | null>(el: T, className: string): T {
  el?.setAttribute("class", className);
  return el;
}

// ---------------------------------------------------------------------------------------------
// Hero

/** Môi trường để chọn cảnh Hero (hàm thuần, test được): chế độ, năm con giáp, truy vấn media. */
export type HeroEnv = { dark: boolean; dinhMui: boolean; matches: (query: string) => boolean };

export type HeroPlan = {
  /** Lớp động (inline): chỉ phần tử có animation / mục tiêu GSAP. */
  scene: InlineFile;
  /** Nền tĩnh (canvas) theo từng phần của cảnh: [trái, phải] (>= 1441), [giữa] (1024-1440), [trên, dưới] (hẹp). */
  stills: StillFile[];
  npcs: InlineFile[];
  fireworks: boolean;
  wide: boolean;
  wideScene: boolean;
  desktop: boolean;
  /** 1024-1440px: một cảnh cắt giữa (không cần bản nhân đôi). */
  centered: boolean;
  /** Khoá dựng lại: cảnh + nhân vật + chế độ + cách bố cục. Khoá không đổi thì không dựng lại (#14). */
  key: string;
};

const readEnv = (): HeroEnv => ({
  dark: isDark(),
  dinhMui: root().getAttribute("data-season-zodiac") === "dinh-mui",
  matches: (query) => media(query).matches,
});

export function heroPlan(env: HeroEnv): HeroPlan {
  const { dark, dinhMui, matches } = env;
  const wide = matches("(min-width: 768px)");
  const wideScene = matches("(min-width: 600px)");
  const lion = matches("(min-width: 1024px)");
  const desktop = lion;
  const centered = desktop && !matches("(min-width: 1441px)");
  const npcs: InlineFile[] = [];
  if (!wide) {
    if (dinhMui) npcs.push("de-chap-tay");
  } else if (dark) {
    if (dinhMui) npcs.push("de-canh-bep");
    if (lion) npcs.push("lan-mua");
  } else if (dinhMui) {
    npcs.push("de-om-mai");
  }
  const mode = dark ? "toi" : "sang";
  const scene: InlineFile = `hero-${mode}-${wideScene ? "rong" : "hep"}-dong`;
  const still = (variant: string) =>
    `hero-${mode}-${wideScene ? "rong" : "hep"}-nen-${variant}` as StillFile;
  const stills: StillFile[] = !wideScene
    ? [still("day"), still("day")]
    : !desktop
      ? [still("ben"), still("ben")] // 600-1023: các nhóm bị ẩn đã bỏ khỏi hình
      : centered
        ? [still("day")]
        : [still("nua"), still("nua")];
  return {
    scene,
    stills,
    npcs,
    fireworks: dark,
    wide,
    wideScene,
    desktop,
    centered,
    key: [scene, stills.join("+"), npcs.join("+"), wide, desktop, centered].join("|"),
  };
}

/** Bộ dọn của khung Hero (ngắt ResizeObserver / theo dõi DPR của canvas nền); gọi khi gỡ khung khỏi trang. */
const wrapDisposers = new WeakMap<Element, Array<() => void>>();
function releaseWrap(wrap: Element): void {
  for (const dispose of wrapDisposers.get(wrap) ?? []) dispose();
  wrapDisposers.delete(wrap);
  wrap.remove();
}

function fireworksStatic(): Element[] {
  return ["vang", "hong"].map((color) => {
    const span = document.createElement("span");
    span.setAttribute("aria-hidden", "true");
    span.setAttribute("data-season-deco", "hero-tet-fw");
    span.setAttribute("data-fw", color);
    return span;
  });
}

/**
 * Dựng khung Hero (chưa gắn vào trang) từ cảnh và nhân vật đã nạp. Cảnh được nhân đôi (cùng nội dung) để neo hai
 * nửa vào hai mép / hai phần trên - dưới mà không phóng to (CSS home-tet.css cắt bằng clip-path); riêng
 * 1024-1440px chỉ cần một bản. Bản đầu luôn hiện nên tham chiếu id nội bộ vẫn đúng.
 */
export function buildHeroScene(
  plan: HeroPlan,
  scene: SVGSVGElement,
  npcs: ReadonlyArray<SVGSVGElement | null>,
  stills: ReadonlyArray<HTMLImageElement> = [],
): HTMLDivElement {
  // Nền tĩnh (<canvas>) nằm dưới, lớp động (SVG inline) nằm trên cả hai nửa
  const back: Element[] = [];
  const front: Element[] = [];
  const disposers: Array<() => void> = [];
  const layout: Array<[string, StillAlign]> = plan.wideScene
    ? plan.centered
      ? [["tet-scene tet-scene-l tet-still tet-still-mid", "mid"]]
      : [
          ["tet-scene tet-scene-l tet-still", "left"],
          ["tet-scene tet-scene-r tet-still", "right"],
        ]
    : [
        ["tet-scene tet-scene-t tet-still", "fill"],
        ["tet-scene tet-scene-b tet-still", "fill"],
      ];
  stills.forEach((img, i) => {
    const slot = layout[i];
    if (!slot) return;
    const still = createStillCanvas(img, slot[1]);
    disposers.push(still.dispose);
    back.push(tagged(still.canvas, slot[0]));
  });
  if (plan.wideScene) {
    scene.setAttribute("preserveAspectRatio", `${plan.centered ? "xMid" : "xMin"}YMax slice`);
    front.push(tagged(scene, "tet-scene tet-scene-l"));
    if (!plan.centered) {
      const second = scene.cloneNode(true);
      if (second instanceof SVGSVGElement) {
        second.setAttribute("preserveAspectRatio", "xMaxYMax slice");
        front.push(tagged(second, "tet-scene tet-scene-r"));
      }
    }
  } else {
    scene.setAttribute("preserveAspectRatio", "xMidYMid meet");
    front.push(tagged(scene, "tet-scene tet-scene-t"));
    const second = scene.cloneNode(true);
    if (second instanceof SVGSVGElement) front.push(tagged(second, "tet-scene tet-scene-b"));
  }
  const parts: Element[] = [...back, ...front];
  const wrap = document.createElement("div");
  wrap.className = "tet-hero";
  wrap.setAttribute("data-anchor", plan.wide && !plan.desktop ? "left" : "center");
  npcs.forEach((npc, i) => {
    if (!npc) return;
    npc.setAttribute("preserveAspectRatio", "xMidYMax meet");
    parts.push(tagged(npc, `tet-npc tet-npc-${plan.npcs[i]}`));
  });
  if (plan.fireworks) parts.push(...fireworksStatic());
  wrap.append(...parts);
  if (disposers.length > 0) wrapDisposers.set(wrap, disposers);
  return wrap;
}

/** Chờ qua một khung hình (rồi một tác vụ) để tính style của từng phần tách khỏi nhau; quá 120 ms thì thôi (tab ẩn). */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    const guard = window.setTimeout(resolve, 120);
    const after = () => {
      window.clearTimeout(guard);
      window.setTimeout(resolve, 0);
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(after);
    else after();
  });

/** Nhường luồng chính một nhịp (chia việc dựng cảnh nặng thành nhiều tác vụ ngắn, tránh long task). */
const yieldToMain = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

/**
 * Nạp cảnh + nhân vật của kế hoạch và dựng khung; `null` khi cảnh chính lỗi (giữ nền gradient). Tải mạng song
 * song (preload) nhưng parse / importNode / clone chia thành các tác vụ riêng, mỗi hình một nhịp.
 */
async function buildHero(plan: HeroPlan): Promise<HTMLDivElement | null> {
  preload([plan.scene, ...plan.npcs], plan.stills);
  const [scene, imgs] = await Promise.all([
    loadSvg(plan.scene),
    Promise.all(Array.from(new Set(plan.stills), (file) => loadStill(file))),
  ]);
  const byFile = new Map(Array.from(new Set(plan.stills)).map((file, i) => [file, imgs[i]]));
  const stills: HTMLImageElement[] = [];
  for (const file of plan.stills) {
    const img = byFile.get(file);
    if (img) stills.push(img);
  }
  // Thiếu cảnh hoặc nền: giữ nền gradient của Hero (không hiện nửa cảnh)
  if (!scene || stills.length !== plan.stills.length) return null;
  const npcs: Array<SVGSVGElement | null> = [];
  for (const file of plan.npcs) {
    await yieldToMain();
    npcs.push(await loadSvg(file));
  }
  await yieldToMain();
  return buildHeroScene(plan, scene, npcs, stills);
}

/** Chạy `run` lúc trình duyệt rảnh (hoặc sau 300 ms nếu không có requestIdleCallback); trả hàm huỷ. */
function whenIdle(run: () => void, timeout = 3000): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 300);
  return () => window.clearTimeout(id);
}

/** Tên đặt chung cho khung (data-hero-hold: giữ bảng màu chữ của cảnh cũ lúc đổi Sáng / Tối). */
const sectionOf = (host: HTMLElement) => host.closest<HTMLElement>('[data-season-slot="hero"]');

/** Mờ chéo CSS / WAAPI (ms) và mốc kết thúc (cho phép hiệu ứng GSAP bù thêm tới 0,75 s). */
const FADE_MS = 500;
const SWAP_MS = 700;
const STATE = "data-hero-state";
const stateOf = (el: Element) => el.getAttribute(STATE);

/**
 * Vòng lặp CSS của một cảnh (animation của các phần tử BÊN TRONG, không tính mờ chéo của chính khung). Dừng / chạy
 * lại bằng API thay vì luật CSS `[data-hero-state] *`: đổi thuộc tính không buộc tính lại style của ~1000 phần tử.
 */
const targetOf = (animation: Animation): Element | null => {
  const effect = animation.effect;
  return effect && "target" in effect && effect.target instanceof Element ? effect.target : null;
};
const loopsOf = (el: Element): Animation[] =>
  (el.getAnimations?.({ subtree: true }) ?? []).filter((animation) => targetOf(animation) !== el);
const freeze = (el: Element) => {
  for (const animation of loopsOf(el)) animation.pause();
};
const restart = (el: Element) => {
  for (const animation of loopsOf(el)) {
    animation.currentTime = 0;
    animation.play();
  }
};

/** Sự kiện báo ý định gạt Sáng / Tối trên nút `.tt-root` (con trỏ, chạm, bàn phím / focus). */
const INTENT_EVENTS = ["pointerover", "pointerdown", "touchstart", "focusin", "keydown"] as const;

export function mountHero(host: HTMLElement): () => void {
  const turn = latest();
  // Khung đã dựng theo khoá. Cả hai cảnh Sáng / Tối nằm lại trong DOM sau lần dựng đầu (cảnh không dùng:
  // data-hero-state="off" = opacity 0, vòng lặp CSS dừng bằng animation.pause) nên bấm nút gạt chỉ còn việc mờ chéo.
  const built = new Map<string, Promise<HTMLDivElement | null>>();
  let keep = new Set<string>();
  const wraps = () => Array.from(host.querySelectorAll<HTMLElement>(":scope > .tet-hero"));
  // Phần con chưa gắn của khung đang được đưa vào DOM từng mảnh (mỗi mảnh một khung hình)
  const pending = new WeakMap<HTMLElement, Element[]>();
  let disposed = false;
  /** Gắn nốt mọi mảnh còn lại ngay (khi cần hiện khung này). */
  const flush = (wrap: HTMLElement) => {
    const rest = pending.get(wrap);
    if (rest) wrap.append(...rest.splice(0));
  };
  /** Đưa khung vào host ngay (đủ mọi mảnh). */
  const adopt = (wrap: HTMLElement) => {
    flush(wrap);
    if (wrap.parentElement !== host) host.append(wrap);
  };
  /**
   * Đưa khung chưa dùng vào host ở trạng thái ẩn, từng mảnh một (mỗi bản cảnh / nhân vật một khung hình): tính style
   * của ~900 phần tử SVG tách thành nhiều nhịp ngắn lúc rảnh, bấm nút gạt không phải tính lại (ẩn bằng opacity: 0,
   * không dùng display / visibility).
   */
  const adoptStaged = async (wrap: HTMLElement) => {
    if (wrap.parentElement === host) return;
    const rest = Array.from(wrap.children);
    wrap.replaceChildren();
    pending.set(wrap, rest);
    host.append(wrap);
    while (!disposed && (pending.get(wrap)?.length ?? 0) > 0) {
      await nextFrame();
      const piece = pending.get(wrap)?.shift();
      if (piece && !disposed) {
        wrap.append(piece);
        // Vòng lặp của cảnh ẩn đứng yên (bắt đầu chạy từ đầu khi cảnh được hiện)
        await nextFrame();
        if (!disposed && stateOf(wrap) === "off") freeze(piece);
      }
    }
    pending.delete(wrap);
  };
  const getWrap = (plan: HeroPlan) => {
    let promise = built.get(plan.key);
    if (!promise) {
      promise = buildHero(plan).then((wrap) => {
        if (wrap) {
          wrap.setAttribute("data-hero-key", plan.key);
          // Chế độ của riêng khung: CSS chọn vòng lặp (cánh hoa) theo khung nên cảnh cũ không đổi hình lúc mờ chéo
          wrap.setAttribute("data-mode", plan.fireworks ? "toi" : "sang");
          wrap.setAttribute("aria-hidden", "true");
          wrap.setAttribute(STATE, "off");
          if (host.hasAttribute("data-ready") && built.get(plan.key) === promise)
            void adoptStaged(wrap);
        } else if (built.get(plan.key) === promise) built.delete(plan.key);
        return wrap;
      });
      built.set(plan.key, promise);
    }
    return promise;
  };
  const otherPlan = () => heroPlan({ ...readEnv(), dark: !isDark() });

  // Hiệu ứng đợt B: pháo hoa canvas (Tối), parallax (chỉ "/" >= 768px). Chỉ khi cổng mở (SITE_FX, không giảm chuyển động).
  let cleanups: Array<() => void> = [];
  const stopFx = () => {
    const stopping = cleanups;
    cleanups = [];
    // Một hàm dọn lỗi không được làm hỏng các hàm còn lại (hoặc cả lượt đổi cảnh đang chạy tiếp theo)
    for (const fn of stopping) {
      try {
        fn();
      } catch (error) {
        if (process.env.NODE_ENV !== "production")
          console.warn("[tet] hàm dọn hiệu ứng lỗi", error);
      }
    }
  };
  // Hai chốt chặn độc lập với `cleanups` (B-14): khoá giữ bảng màu cũ và việc chốt cảnh mới KHÔNG BAO GIỜ kẹt,
  // dù hàm dọn / hẹn giờ của lượt đổi bị huỷ hay lỗi giữa chừng.
  let holdGuard = 0;
  let settleGuard = 0;
  const clearGuards = () => {
    window.clearTimeout(holdGuard);
    window.clearTimeout(settleGuard);
  };
  let cancelIdleFx: (() => void) | null = null;
  const startFx = (wrap: HTMLElement, plan: HeroPlan, alive: () => boolean) => {
    if (!gateOpen()) return;
    if (plan.fireworks) {
      void loadFireworks().then((mod) => {
        // Lượt đã bị huỷ trong lúc nạp: không tạo gì (tránh rò pháo hoa)
        if (!mod || !alive() || !wrap.isConnected) return;
        for (const el of wrap.querySelectorAll("[data-season-deco=hero-tet-fw]")) el.remove();
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        canvas.setAttribute("data-tet-fw", "hero");
        canvas.className = "tet-fw";
        wrap.prepend(canvas);
        const fw = mod.createFireworks(canvas);
        mod.playHeroShow(
          fw,
          canvas.clientWidth || wrap.clientWidth,
          canvas.clientHeight || wrap.clientHeight,
        );
        cleanups.push(() => {
          fw.destroy();
          canvas.remove();
        });
      });
    }
    if (plan.wide && window.location.pathname === "/") {
      void loadFx().then(async (fx) => {
        if (!fx || !alive() || !wrap.isConnected) return;
        const off = await fx.parallax(wrap);
        // Hết hiệu lực trong lúc nạp ScrollTrigger: gỡ ngay, không đưa vào danh sách (tránh rò ScrollTrigger)
        if (!alive() || !wrap.isConnected) off();
        else cleanups.push(off);
      });
    }
    // Ngay khi rảnh chỉ nạp sẵn GSAP. Cảnh của chế độ còn lại KHÔNG tải lúc mở trang (BR-15, B-17): chỉ bắt đầu
    // tải khi người dùng có ý định gạt (xem `warm` bên dưới); đã tải một lần thì giữ lại cho các lần gạt sau
    cancelIdleFx?.();
    cancelIdleFx = whenIdle(() => {
      if (!alive()) return;
      void loadFx();
    }, 300);
  };

  /** Chốt trạng thái sau chuyển cảnh: chỉ `wrap` hiện; cảnh khác ẩn (còn trong khoá giữ lại) hoặc gỡ (khổ cũ). */
  const settle = (wrap: HTMLElement) => {
    for (const w of wraps()) {
      for (const animation of w.getAnimations?.() ?? []) animation.cancel();
      w.style.removeProperty("z-index");
      if (w === wrap) {
        // Vòng lặp của cảnh mới chỉ chạy sau khi mờ chéo xong (khỏi vẽ lại cả hai cảnh mỗi khung hình), từ đầu
        if (stateOf(w) !== "on") restart(w);
        w.setAttribute(STATE, "on");
      } else if (keep.has(w.getAttribute("data-hero-key") ?? "")) w.setAttribute(STATE, "off");
      else releaseWrap(w);
    }
  };

  /**
   * Đưa khung lên trang. Có cảnh cũ đang hiện và cổng hiệu ứng mở: mờ chéo NGAY (WAAPI, không chờ GSAP), cảnh
   * cũ tạm dừng vòng lặp CSS (`out`); GSAP chỉ thêm bánh vào nồi / lửa bùng nếu chunk đã sẵn; pháo hoa chỉ bắt đầu
   * sau khi xong. Ngược lại đổi tức thì.
   */
  const present = (wrap: HTMLDivElement, plan: HeroPlan, alive: () => boolean) => {
    const section = sectionOf(host);
    const release = () => section?.removeAttribute("data-hero-hold");
    host.setAttribute("data-mode", isDark() ? "toi" : "sang");
    stopFx();
    window.clearTimeout(settleGuard);
    const shown = wraps().filter((w) => w !== wrap && stateOf(w) !== "off");
    const wasShown = wrap.parentElement === host && stateOf(wrap) !== "off";
    if (
      shown.length > 0 &&
      host.hasAttribute("data-ready") &&
      gateOpen() &&
      typeof wrap.animate === "function"
    ) {
      const opacityOf = (el: HTMLElement) => {
        const value = parseFloat(getComputedStyle(el).opacity);
        return Number.isFinite(value) ? value : 1;
      };
      const options = { duration: FADE_MS, easing: "ease-in-out" } as const;
      host.removeAttribute("data-tet-fx-done");
      const fromOthers = shown.map(
        (el) => [el, el.getAnimations().length ? opacityOf(el) : 1] as const,
      );
      const fromWrap = wasShown ? opacityOf(wrap) : 0;
      for (const [el] of fromOthers) {
        el.setAttribute(STATE, "out");
        freeze(el); // cảnh cũ đứng hình trong lúc mờ chéo
      }
      if (!wasShown) freeze(wrap); // cảnh mới chỉ chạy vòng lặp sau khi mờ chéo xong
      adopt(wrap);
      for (const animation of wrap.getAnimations()) animation.cancel();
      if (wasShown) {
        // Quay lại cảnh còn đang hiện (bấm dồn): cảnh này lên đủ, các cảnh kia mờ dần, không nhảy độ đục
        for (const [el, from] of fromOthers) {
          for (const animation of el.getAnimations()) animation.cancel();
          el.animate([{ opacity: from }, { opacity: 0 }], { ...options, fill: "forwards" });
        }
        wrap.style.zIndex = "1";
      } else {
        wrap.style.zIndex = "2";
      }
      wrap.setAttribute(STATE, "in");
      wrap.animate([{ opacity: fromWrap }, { opacity: 1 }], options);
      let finished = false;
      const stopTimers: number[] = [];
      cleanups.push(() => {
        for (const id of stopTimers) window.clearTimeout(id);
      });
      stopTimers.push(window.setTimeout(release, FADE_MS / 2));
      const finish = () => {
        if (!alive() || finished) return;
        window.clearTimeout(settleGuard);
        finished = true;
        settle(wrap);
        release();
        host.setAttribute("data-tet-fx-done", "scene");
        startFx(wrap, plan, alive);
      };
      stopTimers.push(window.setTimeout(finish, SWAP_MS));
      // Chốt chặn: nếu hẹn giờ trên bị huỷ (hàm dọn của lượt khác) thì vẫn chốt cảnh mới sau 1,2 s
      settleGuard = window.setTimeout(finish, SWAP_MS + 500);
      // Bánh vào nồi / lửa bùng: chỉ thêm khi GSAP đã sẵn (không chờ nạp mới bắt đầu mờ)
      void loadFx().then((fx) => {
        if (!fx || finished || !alive()) return;
        cleanups.push(fx.swapScene(host, shown[shown.length - 1], wrap));
      });
      return;
    }
    release();
    adopt(wrap);
    settle(wrap);
    host.setAttribute("data-ready", "");
    startFx(wrap, plan, alive);
  };

  let wanted = "";
  const stopWatch = watch(() => {
    const plan = heroPlan(readEnv());
    // Khoá không đổi (vd chỉ đổi lớp khác trên <html>): giữ nguyên cảnh và lượt đang chạy
    if (plan.key === wanted) return;
    wanted = plan.key;
    const alive = turn.next();
    keep = new Set([plan.key, otherPlan().key]);
    for (const key of built.keys()) if (!keep.has(key)) built.delete(key);
    // Khung ẩn của khổ cũ (đổi cỡ cửa sổ) không còn dùng nữa: gỡ khỏi DOM
    for (const w of wraps()) {
      if (stateOf(w) === "off" && !keep.has(w.getAttribute("data-hero-key") ?? "")) releaseWrap(w);
    }
    // Đổi Sáng / Tối: giữ bảng màu chữ của cảnh cũ tới nửa chừng của chuyển cảnh (CSS `[data-hero-hold]`)
    const section = sectionOf(host);
    const shownMode = host.getAttribute("data-mode");
    if (
      section &&
      host.hasAttribute("data-ready") &&
      shownMode &&
      shownMode !== (isDark() ? "toi" : "sang")
    ) {
      section.setAttribute("data-hero-hold", shownMode);
      // Khoá giữ màu chỉ sống tối đa ~1 s (cảnh mới tới trễ + mờ chéo), gỡ cả khi cảnh mới không bao giờ tới
      window.clearTimeout(holdGuard);
      holdGuard = window.setTimeout(
        () => section.removeAttribute("data-hero-hold"),
        SWAP_MS + 3000,
      );
    }
    void getWrap(plan).then((wrap) => {
      if (!alive()) return;
      if (!wrap) {
        section?.removeAttribute("data-hero-hold");
        wanted = ""; // lần sau thử lại
        return;
      }
      present(wrap, plan, alive);
    });
  }, ["(min-width: 600px)", "(min-width: 768px)", "(min-width: 1024px)", "(min-width: 1441px)"]);
  // Tạm dừng vòng lặp CSS khi Hero ra khỏi khung nhìn
  const visible =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) host.removeAttribute("data-paused");
          else host.setAttribute("data-paused", "");
        });
  visible?.observe(host);
  // Ý định gạt (con trỏ vào / nhấn, chạm, focus hoặc phím trên nút Sáng / Tối): bắt đầu tải + dựng cảnh của chế độ
  // còn lại (nằm ẩn trong DOM). Gạt mà chưa có ý định (hoặc chưa tải xong) thì chuyển chế độ ngay, cảnh mờ chéo vào
  // khi tải xong (present chờ getWrap, khoá giữ màu có chốt chặn).
  const warm = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(".tt-root")) {
      void getWrap(otherPlan());
      void loadFx();
    }
  };
  for (const type of INTENT_EVENTS) document.addEventListener(type, warm, { passive: true });
  return () => {
    disposed = true;
    turn.cancel();
    stopWatch();
    visible?.disconnect();
    cancelIdleFx?.();
    clearGuards();
    stopFx();
    built.clear();
    for (const type of INTENT_EVENTS) document.removeEventListener(type, warm);
    for (const w of wraps()) releaseWrap(w);
    host.replaceChildren();
    host.removeAttribute("data-ready");
    host.removeAttribute("data-mode");
    sectionOf(host)?.removeAttribute("data-hero-hold");
  };
}

// ---------------------------------------------------------------------------------------------
// Câu đối ảnh bìa

/** Giây bắt đầu + độ dài lớn nhất của các nét (biến `--t`, `--d` có sẵn trong SVG). */
function writeDuration(svg: SVGSVGElement): number {
  let end = 0;
  for (const seg of svg.querySelectorAll<SVGElement>(".seg")) {
    const t = parseFloat(seg.style.getPropertyValue("--t")) || 0;
    const d = parseFloat(seg.style.getPropertyValue("--d")) || 0;
    end = Math.max(end, t + d);
  }
  return end;
}

/**
 * Viết câu đối bằng animation CSS (`[data-write="run"] .seg`, season-inline.css): mỗi nét chạy stroke-dashoffset
 * 1 → 0 tuyến tính theo `--t` / `--d`, đúng bản duyệt preview-v3. Xong thì gỡ `data-write` để mask mở hẳn và gắn
 * `data-tet-fx-done="write"`. Trả hàm dọn (nhảy tới cuối).
 */
function writeCouplet(svg: SVGSVGElement, alive: () => boolean): () => void {
  svg.setAttribute("data-write", "run");
  const finish = () => {
    svg.removeAttribute("data-write");
    svg.setAttribute("data-tet-fx-done", "write");
  };
  const timer = window.setTimeout(
    () => {
      if (alive()) finish();
    },
    (writeDuration(svg) + 0.25) * 1000,
  );
  return () => {
    window.clearTimeout(timer);
    svg.removeAttribute("data-write");
  };
}

export function mountCouplet(host: HTMLElement, options: InlineOptions): () => void {
  const turn = latest();
  // Mọi thứ của lượt hiện tại (observer, timeline viết chữ): lượt mới hoặc gỡ thì dọn hết (#16)
  let turnStops: Array<() => void> = [];
  const endTurn = () => {
    for (const fn of turnStops) fn();
    turnStops = [];
  };
  const { left, right } = options;
  const stopWatch = watch(() => {
    if (!left || !right) return;
    endTurn();
    const alive = turn.next();
    const wide = media("(min-width: 768px)").matches;
    const wanted: [CoupletId, string][] = [[left, "tet-cd tet-cd-l"]];
    if (wide) wanted.push([right, "tet-cd tet-cd-r"]);
    void Promise.all(wanted.map(([id]) => loadSvg(`cuon-${id}`))).then((svgs) => {
      if (!alive()) return;
      const nodes = svgs.flatMap((svg, i) => (svg ? [tagged(svg, wanted[i][1])] : []));
      if (nodes.length === 0) return;
      // SITE_FX: chữ chờ được viết (mask đóng), viết bằng animation CSS như bản duyệt (không phụ thuộc chunk GSAP:
      // chunk tới trễ / không tới thì trước đây chữ hiện sẵn hoặc viết giật, B-7)
      const writing = gateOpen();
      if (writing) for (const svg of nodes) svg.setAttribute("data-write", "wait");
      show(host, nodes);
      if (!writing) return;
      // Không có IntersectionObserver (trình duyệt cũ): viết ngay, không để chữ kẹt ở trạng thái chờ
      if (typeof IntersectionObserver === "undefined") {
        for (const svg of nodes) turnStops.push(writeCouplet(svg, alive));
        return;
      }
      const view = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || !(entry.target instanceof SVGSVGElement)) continue;
          view.unobserve(entry.target);
          turnStops.push(writeCouplet(entry.target, alive));
        }
      });
      for (const svg of nodes) view.observe(svg);
      turnStops.push(() => view.disconnect());
    });
  }, ["(min-width: 768px)"]);
  return () => {
    turn.cancel();
    stopWatch();
    endTurn();
    host.replaceChildren();
    host.removeAttribute("data-ready");
  };
}

// ---------------------------------------------------------------------------------------------
// Lề hai bên (chỉ khi rộng >= 1440 và cao >= 700)

const MARGIN_QUERY = "(min-width: 1440px) and (min-height: 700px)";

export function mountMargin(host: HTMLElement): () => void {
  const turn = latest();
  const stopWatch = watch(() => {
    const alive = turn.next();
    if (!media(MARGIN_QUERY).matches) {
      host.replaceChildren();
      host.removeAttribute("data-ready");
      return;
    }
    // Chỗ trống mỗi bên = (100vw - 1280) / 2; dưới 240 chỉ lấy dây ô thoi (bỏ đèn lồng), design 4.5
    const full = media("(min-width: 1760px)").matches;
    const pair: [InlineFile, string, string][] = [
      ["le-trai", "tet-margin tet-margin-l", full ? "0 0 240 720" : "40 0 108 720"],
      ["le-phai", "tet-margin tet-margin-r", full ? "0 0 240 720" : "92 0 108 720"],
    ];
    void Promise.all(pair.map(([file]) => loadSvg(file))).then((svgs) => {
      if (!alive() || !media(MARGIN_QUERY).matches) return;
      const nodes = svgs.flatMap((svg, i) => {
        if (!svg) return [];
        svg.setAttribute("viewBox", pair[i][2]);
        svg.setAttribute("preserveAspectRatio", "xMidYMin meet");
        return [tagged(svg, pair[i][1])];
      });
      if (nodes.length > 0) show(host, nodes);
    });
  }, ["(min-width: 1440px) and (min-height: 700px)", "(min-width: 1760px)"]);
  return () => {
    turn.cancel();
    stopWatch();
    host.replaceChildren();
    host.removeAttribute("data-ready");
  };
}

export function mountInline(
  kind: InlineKind,
  host: HTMLElement,
  options: InlineOptions,
): () => void {
  if (kind === "hero") return mountHero(host);
  if (kind === "couplet") return mountCouplet(host, options);
  return mountMargin(host);
}
