import type { CoupletId } from "@/lib/tet-couplets";
import { gateOpen, loadFireworks, loadFx, loadFxWithin } from "./gsap-gate";
import { loadSvg, preload, type InlineFile } from "./inline-svg";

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

type HeroPlan = {
  scene: InlineFile;
  npcs: InlineFile[];
  fireworks: boolean;
  wide: boolean;
  wideScene: boolean;
};

function heroPlan(): HeroPlan {
  const dark = isDark();
  const wide = media("(min-width: 768px)").matches;
  const wideScene = media("(min-width: 600px)").matches;
  const lion = media("(min-width: 1024px)").matches;
  const dinhMui = root().getAttribute("data-season-zodiac") === "dinh-mui";
  const npcs: InlineFile[] = [];
  if (!wide) {
    if (dinhMui) npcs.push("de-chap-tay");
  } else if (dark) {
    if (dinhMui) npcs.push("de-canh-bep");
    if (lion) npcs.push("lan-mua");
  } else if (dinhMui) {
    npcs.push("de-om-mai");
  }
  return {
    scene: `hero-${dark ? "toi" : "sang"}-${wideScene ? "rong" : "hep"}`,
    npcs,
    fireworks: dark,
    wide,
    wideScene,
  };
}

/** Các file của chế độ còn lại, để tải sẵn khi con trỏ chạm nút gạt (không tải trước ở lần mở trang). */
function otherModeFiles(): InlineFile[] {
  const plan = heroPlan();
  const flip = (name: string) =>
    name.replace(/-(sang|toi)-/, (_m, mode: string) => `-${mode === "sang" ? "toi" : "sang"}-`);
  const dinhMui = root().getAttribute("data-season-zodiac") === "dinh-mui";
  const lion = media("(min-width: 1024px)").matches;
  const files: InlineFile[] = [flip(plan.scene) as InlineFile];
  if (plan.wide) {
    if (isDark()) {
      if (dinhMui) files.push("de-om-mai");
    } else {
      if (dinhMui) files.push("de-canh-bep");
      if (lion) files.push("lan-mua");
    }
  }
  return files;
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

export function mountHero(host: HTMLElement): () => void {
  const turn = latest();
  // Hiệu ứng đợt B: pháo hoa canvas (Tối), parallax (chỉ "/" >= 768px). Chỉ khi cổng mở (SITE_FX, không giảm chuyển động).
  let cleanups: Array<() => void> = [];
  const stopFx = () => {
    for (const fn of cleanups) fn();
    cleanups = [];
  };
  const startFx = (wrap: HTMLElement, plan: HeroPlan) => {
    if (!gateOpen()) return;
    if (plan.fireworks) {
      void loadFireworks().then((mod) => {
        if (!mod || !wrap.isConnected) return;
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
        if (!fx || !wrap.isConnected) return;
        const off = await fx.parallax(wrap);
        cleanups.push(off);
      });
    }
  };
  const stopWatch = watch(() => {
    const alive = turn.next();
    const plan = heroPlan();
    // Đổi Sáng / Tối: cảnh mới tới sau 0,3-0,4 s, trong lúc đó giữ bảng màu chữ của cảnh cũ để chữ không biến mất
    // (CSS `[data-hero-hold]` ở home-tet.css); nhả khi cảnh mới bắt đầu hiện.
    const section = host.closest<HTMLElement>('[data-season-slot="hero"]');
    const shown = host.getAttribute("data-mode");
    if (
      section &&
      host.hasAttribute("data-ready") &&
      shown &&
      shown !== (isDark() ? "toi" : "sang")
    )
      section.setAttribute("data-hero-hold", shown);
    void Promise.all([loadSvg(plan.scene), ...plan.npcs.map((file) => loadSvg(file))]).then(
      ([scene, ...npcs]) => {
        if (!alive()) return;
        if (!scene) {
          section?.removeAttribute("data-hero-hold");
          return;
        }
        // Cảnh nhân đôi (cùng nội dung) để neo hai nửa vào hai mép / hai phần trên - dưới mà không phóng to
        // (CSS home-tet.css cắt bằng clip-path). Bản đầu luôn hiện nên tham chiếu id nội bộ vẫn đúng.
        const second = scene.cloneNode(true) as SVGSVGElement;
        const desktop = media("(min-width: 1024px)").matches;
        // 1024-1440px: một cảnh cắt giữa; >= 1441px và < 1024px: hai nửa bám hai mép
        const centered = desktop && !media("(min-width: 1441px)").matches;
        if (plan.wideScene) {
          scene.setAttribute("preserveAspectRatio", `${centered ? "xMid" : "xMin"}YMax slice`);
          second.setAttribute("preserveAspectRatio", `${centered ? "xMid" : "xMax"}YMax slice`);
          tagged(scene, "tet-scene tet-scene-l");
          tagged(second, "tet-scene tet-scene-r");
        } else {
          scene.setAttribute("preserveAspectRatio", "xMidYMid meet");
          second.setAttribute("preserveAspectRatio", "xMidYMid meet");
          tagged(scene, "tet-scene tet-scene-t");
          tagged(second, "tet-scene tet-scene-b");
        }
        const wrap = document.createElement("div");
        wrap.className = "tet-hero";
        wrap.setAttribute("data-anchor", plan.wide && !desktop ? "left" : "center");
        const parts: Element[] = [scene, second];
        npcs.forEach((npc, i) => {
          if (!npc) return;
          npc.setAttribute("preserveAspectRatio", "xMidYMax meet");
          parts.push(tagged(npc, `tet-npc tet-npc-${plan.npcs[i]}`));
        });
        if (plan.fireworks) parts.push(...fireworksStatic());
        wrap.append(...parts);
        host.setAttribute("data-mode", isDark() ? "toi" : "sang");
        const previous = host.querySelector(".tet-hero");
        stopFx();
        const fxOn = gateOpen();
        if (previous && host.hasAttribute("data-ready") && fxOn) {
          // Đổi Sáng / Tối: mờ chéo 0,7 s khi GSAP sẵn sàng, chưa có thì đổi tức thì
          void loadFx().then((fx) => {
            if (!alive()) return;
            if (fx) cleanups.push(fx.swapScene(host, previous, wrap));
            else {
              section?.removeAttribute("data-hero-hold");
              show(host, [wrap]);
            }
            startFx(wrap, plan);
          });
          return;
        }
        section?.removeAttribute("data-hero-hold");
        show(host, [wrap]);
        startFx(wrap, plan);
      },
    );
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
  // Tải sẵn cảnh của chế độ còn lại khi con trỏ / focus chạm nút gạt Sáng / Tối
  const warm = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(".tt-root"))
      preload(otherModeFiles());
  };
  document.addEventListener("pointerover", warm);
  document.addEventListener("focusin", warm);
  return () => {
    turn.cancel();
    stopWatch();
    visible?.disconnect();
    stopFx();
    document.removeEventListener("pointerover", warm);
    document.removeEventListener("focusin", warm);
    host.replaceChildren();
    host.removeAttribute("data-ready");
  };
}

// ---------------------------------------------------------------------------------------------
// Câu đối ảnh bìa

export function mountCouplet(host: HTMLElement, options: InlineOptions): () => void {
  const turn = latest();
  const stops: Array<() => void> = [];
  const { left, right } = options;
  const stopWatch = watch(() => {
    if (!left || !right) return;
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
            if (!entry.isIntersecting) continue;
            view.unobserve(entry.target);
            stops.push(fx.writeCouplet(entry.target as SVGSVGElement));
          }
        });
        for (const svg of nodes) view.observe(svg);
        stops.push(() => view.disconnect());
      });
    });
  }, ["(min-width: 768px)"]);
  return () => {
    turn.cancel();
    stopWatch();
    for (const fn of stops) fn();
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
