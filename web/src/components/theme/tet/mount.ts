import type { CoupletId } from "@/lib/tet-couplets";
import { gateOpen, loadFireworks, loadFx, loadFxWithin } from "./gsap-gate";
import { loadSvg, type InlineFile } from "./inline-svg";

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
  scene: InlineFile;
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
  const scene: InlineFile = `hero-${dark ? "toi" : "sang"}-${wideScene ? "rong" : "hep"}`;
  return {
    scene,
    npcs,
    fireworks: dark,
    wide,
    wideScene,
    desktop,
    centered,
    key: [scene, npcs.join("+"), wide, desktop, centered].join("|"),
  };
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
): HTMLDivElement {
  const parts: Element[] = [];
  if (plan.wideScene) {
    scene.setAttribute("preserveAspectRatio", `${plan.centered ? "xMid" : "xMin"}YMax slice`);
    parts.push(tagged(scene, "tet-scene tet-scene-l"));
    if (!plan.centered) {
      const second = scene.cloneNode(true);
      if (second instanceof SVGSVGElement) {
        second.setAttribute("preserveAspectRatio", "xMaxYMax slice");
        parts.push(tagged(second, "tet-scene tet-scene-r"));
      }
    }
  } else {
    scene.setAttribute("preserveAspectRatio", "xMidYMid meet");
    parts.push(tagged(scene, "tet-scene tet-scene-t"));
    const second = scene.cloneNode(true);
    if (second instanceof SVGSVGElement) parts.push(tagged(second, "tet-scene tet-scene-b"));
  }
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
  return wrap;
}

/** Nạp cảnh + nhân vật của kế hoạch và dựng khung; `null` khi cảnh chính lỗi (giữ nền gradient). */
async function buildHero(plan: HeroPlan): Promise<HTMLDivElement | null> {
  const [scene, ...npcs] = await Promise.all([
    loadSvg(plan.scene),
    ...plan.npcs.map((file) => loadSvg(file)),
  ]);
  return scene ? buildHeroScene(plan, scene, npcs) : null;
}

/** Chạy `run` lúc trình duyệt rảnh (hoặc sau 300 ms nếu không có requestIdleCallback); trả hàm huỷ. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 300);
  return () => window.clearTimeout(id);
}

/** Tên đặt chung cho khung (data-hero-hold: giữ bảng màu chữ của cảnh cũ lúc đổi Sáng / Tối). */
const sectionOf = (host: HTMLElement) => host.closest<HTMLElement>('[data-season-slot="hero"]');

export function mountHero(host: HTMLElement): () => void {
  const turn = latest();
  // Khung đã dựng sẵn theo khoá (cảnh của chế độ còn lại được dựng lúc rảnh để bấm nút gạt là hiện ngay, AC-03.1)
  const built = new Map<string, Promise<HTMLDivElement | null>>();
  const getWrap = (plan: HeroPlan) => {
    let promise = built.get(plan.key);
    if (!promise) {
      promise = buildHero(plan);
      built.set(plan.key, promise);
      void promise.then((wrap) => {
        if (!wrap && built.get(plan.key) === promise) built.delete(plan.key);
      });
    }
    return promise;
  };
  const otherPlan = () => heroPlan({ ...readEnv(), dark: !isDark() });

  // Hiệu ứng đợt B: pháo hoa canvas (Tối), parallax (chỉ "/" >= 768px). Chỉ khi cổng mở (SITE_FX, không giảm chuyển động).
  let cleanups: Array<() => void> = [];
  const stopFx = () => {
    for (const fn of cleanups) fn();
    cleanups = [];
  };
  let cancelWarm: (() => void) | null = null;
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
    // Rảnh thì dựng sẵn cảnh của chế độ còn lại và nạp sẵn GSAP: bấm nút gạt chỉ còn việc chạy chuyển cảnh
    cancelWarm?.();
    cancelWarm = whenIdle(() => {
      if (!alive()) return;
      void loadFx();
      void getWrap(otherPlan());
    });
  };

  /** Đưa khung mới lên trang: mờ chéo khi đang có cảnh cũ và GSAP sẵn sàng, ngược lại hiện tức thì. */
  const present = (wrap: HTMLDivElement, plan: HeroPlan, alive: () => boolean) => {
    const section = sectionOf(host);
    const release = () => section?.removeAttribute("data-hero-hold");
    host.setAttribute("data-mode", isDark() ? "toi" : "sang");
    // Cảnh đang hiện là cảnh SAU CÙNG (bấm liên tiếp có thể còn cảnh đang mờ dần ở dưới)
    const shown = host.querySelectorAll(":scope > .tet-hero");
    const previous = shown.length > 0 ? shown[shown.length - 1] : null;
    stopFx();
    if (previous && host.hasAttribute("data-ready") && gateOpen()) {
      void loadFx().then((fx) => {
        if (!alive()) return;
        if (fx) cleanups.push(fx.swapScene(host, previous, wrap));
        else {
          release();
          show(host, [wrap]);
        }
        startFx(wrap, plan, alive);
      });
      return;
    }
    release();
    show(host, [wrap]);
    startFx(wrap, plan, alive);
  };

  let wanted = "";
  const stopWatch = watch(() => {
    const plan = heroPlan(readEnv());
    // Khoá không đổi (vd chỉ đổi lớp khác trên <html>): giữ nguyên cảnh và lượt đang chạy
    if (plan.key === wanted) return;
    wanted = plan.key;
    const alive = turn.next();
    const keep = new Set([plan.key, otherPlan().key]);
    for (const key of built.keys()) if (!keep.has(key)) built.delete(key);
    // Đổi Sáng / Tối: giữ bảng màu chữ của cảnh cũ tới nửa chừng của chuyển cảnh (CSS `[data-hero-hold]`)
    const section = sectionOf(host);
    const shownMode = host.getAttribute("data-mode");
    if (
      section &&
      host.hasAttribute("data-ready") &&
      shownMode &&
      shownMode !== (isDark() ? "toi" : "sang")
    )
      section.setAttribute("data-hero-hold", shownMode);
    void getWrap(plan).then((wrap) => {
      if (!alive()) return;
      if (!wrap) {
        section?.removeAttribute("data-hero-hold");
        wanted = ""; // lần sau thử lại
        return;
      }
      built.delete(plan.key);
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
  // Dựng sẵn cảnh của chế độ còn lại khi con trỏ / focus chạm nút gạt Sáng / Tối (máy cảm ứng đã có bản dựng lúc rảnh)
  const warm = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(".tt-root")) {
      void getWrap(otherPlan());
      void loadFx();
    }
  };
  document.addEventListener("pointerover", warm);
  document.addEventListener("focusin", warm);
  return () => {
    turn.cancel();
    stopWatch();
    visible?.disconnect();
    cancelWarm?.();
    stopFx();
    built.clear();
    document.removeEventListener("pointerover", warm);
    document.removeEventListener("focusin", warm);
    host.replaceChildren();
    host.removeAttribute("data-ready");
    host.removeAttribute("data-mode");
    sectionOf(host)?.removeAttribute("data-hero-hold");
  };
}

// ---------------------------------------------------------------------------------------------
// Câu đối ảnh bìa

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
      // SITE_FX: chữ chờ được viết (mask đóng); quá 1,5 s chưa có GSAP thì hiện sẵn, không viết lại
      const writing = gateOpen();
      if (writing) for (const svg of nodes) svg.setAttribute("data-write", "wait");
      show(host, nodes);
      if (!writing) return;
      void loadFxWithin(1500).then((fx) => {
        if (!alive() || !fx) {
          for (const svg of nodes) svg.removeAttribute("data-write");
          return;
        }
        const view = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting || !(entry.target instanceof SVGSVGElement)) continue;
            view.unobserve(entry.target);
            turnStops.push(fx.writeCouplet(entry.target));
          }
        });
        for (const svg of nodes) view.observe(svg);
        turnStops.push(() => view.disconnect());
      });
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
