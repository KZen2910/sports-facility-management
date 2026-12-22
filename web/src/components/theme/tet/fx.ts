import { gsap } from "gsap";

// Chunk GSAP lười (tet-theme design 4.6). CHỈ file trong `components/theme/tet/` được import `gsap`
// (ESLint no-restricted-imports + test). Mọi hàm trả về hàm huỷ; trạng thái mặc định của hình luôn là
// trạng thái cuối nên lỗi ở đây chỉ làm mất chuyển động. Xong mỗi hoạt cảnh gắn `data-tet-fx-done`.

const done = (el: Element, name: string) => el.setAttribute("data-tet-fx-done", name);

/**
 * Viết câu đối từng nét: mỗi `.seg` (pathLength=1) chạy stroke-dashoffset 1 → 0 theo `--t` (bắt đầu) và
 * `--d` (độ dài) có sẵn trong SVG, tổng 5,1-6,9 s. Gỡ `data-write` khi xong để mask mở hẳn.
 */
export function writeCouplet(svg: SVGSVGElement): () => void {
  const segs = Array.from(svg.querySelectorAll<SVGPathElement>(".seg"));
  const read = (el: Element, name: string) =>
    parseFloat(getComputedStyle(el).getPropertyValue(name) || "0") || 0;
  const tl = gsap.timeline({
    onComplete: () => {
      svg.removeAttribute("data-write");
      for (const seg of segs) seg.style.removeProperty("stroke-dashoffset");
      done(svg, "write");
    },
  });
  for (const seg of segs) {
    tl.fromTo(
      seg,
      { strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: read(seg, "--d") || 0.2, ease: "none" },
      read(seg, "--t"),
    );
  }
  return () => {
    tl.progress(1);
    tl.kill();
    svg.removeAttribute("data-write");
  };
}

const swaps = new WeakMap<HTMLElement, gsap.core.Timeline>();

/** @internal Timeline chuyển cảnh đang chạy của host (cho test; không dùng trong code chạy). */
export const swapTimeline = (host: HTMLElement): gsap.core.Timeline | undefined => swaps.get(host);

/**
 * Chi tiết GSAP của chuyển cảnh Sáng / Tối, chạy THÊM lên trên mờ chéo (mount.ts tự mờ chéo bằng WAAPI ngay lúc
 * bấm, không chờ chunk này): hai cảnh đều đã nằm sẵn trong DOM nên hàm này không thêm / gỡ cảnh nào.
 * Sáng → Tối: bánh chưng "vào nồi" (bay lên, nhỏ dần, 0,4 s), lửa bùng (back.out, tới 0,7 s), hoa đổi.
 * Tối → Sáng: bánh rơi lại (bounce.out, tới 0,65 s). Timeline ≤ 1 s. Hàm huỷ nhảy tới cuối (trả mọi thuộc tính
 * về mặc định, nên cảnh ẩn không giữ transform cũ).
 */
export function swapScene(host: HTMLElement, previous: Element, next: Element): () => void {
  swaps.get(host)?.progress(1).kill();
  const toDark = next.querySelector('[id^="hero-toi-"]') !== null;
  const all = (root: Element, selector: string) => Array.from(root.querySelectorAll(selector));
  const dumpling = all(toDark ? previous : next, '[id$="-banh"]');
  const flames = all(next, ".lua-nhom");
  const flowers = all(next, '[id$="-canh-hoa"]');
  const box = { transformBox: "fill-box" } as const;
  const tl = gsap.timeline({
    defaults: { ease: "power2.out" },
    onComplete: () => {
      gsap.set([...dumpling, ...flames, ...flowers], { clearProps: "all" });
    },
  });
  if (toDark) {
    tl.fromTo(
      dumpling,
      { x: 0, y: 0, scale: 1, opacity: 1 },
      {
        x: 40,
        y: -60,
        scale: 0.6,
        opacity: 0,
        duration: 0.4,
        ease: "power2.in",
        ...box,
        transformOrigin: "50% 50%",
      },
      0,
    );
    if (flames.length) {
      tl.from(
        flames,
        { scale: 0.3, duration: 0.45, ease: "back.out(2)", ...box, transformOrigin: "50% 100%" },
        0.25,
      );
    }
    if (flowers.length) {
      tl.fromTo(
        flowers,
        { scale: 0.97, ...box, transformOrigin: "0% 0%" },
        { scale: 1, duration: 0.65 },
        0.05,
      );
    }
  } else {
    if (flowers.length) {
      tl.fromTo(
        flowers,
        { scale: 0.97, ...box, transformOrigin: "0% 0%" },
        { scale: 1, duration: 0.65 },
        0,
      );
    }
    if (dumpling.length) {
      tl.fromTo(
        dumpling,
        { y: -40, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, ease: "bounce.out" },
        0.2,
      );
    }
  }
  swaps.set(host, tl);
  return () => {
    tl.progress(1);
    tl.kill();
  };
}

/** Parallax cành hoa 18 px theo cuộn (chỉ `/` >= 768px): ScrollTrigger ở chunk riêng. */
export async function parallax(hero: HTMLElement): Promise<() => void> {
  const { ScrollTrigger } = await import("gsap/ScrollTrigger");
  gsap.registerPlugin(ScrollTrigger);
  const targets = hero.querySelectorAll(".tet-scene");
  const tween = gsap.fromTo(
    targets,
    { y: 0 },
    {
      y: 18,
      ease: "none",
      scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true },
    },
  );
  return () => {
    tween.scrollTrigger?.kill();
    tween.kill();
    gsap.set(targets, { clearProps: "transform" });
  };
}

export type LixiHandle = { open: () => void; cancel: () => void };

/**
 * Lì xì động: bao rơi 1 s (thông tin đơn vẫn đọc được ngay), chờ bấm hoặc 3 s, rồi nắp lật 0,5 s và thiệp
 * phóng về cỡ thật ≈ 1 s. Chỉ dùng transform / opacity nên CLS = 0. `dl` không bao giờ bị ẩn.
 */
export function playLixi(root: HTMLElement, onOpen: () => void, onDone: () => void): LixiHandle {
  const card = root.querySelector<HTMLElement>("dl");
  const lid = root.querySelector<HTMLElement>("[data-season-deco='tet-lixi-lid']");
  let opened = false;
  let autoOpen: gsap.core.Tween | null = null;
  let openTl: gsap.core.Timeline | null = null;
  const drop = gsap.fromTo(
    root,
    { y: -160, opacity: 0, rotate: -5 },
    {
      y: 0,
      opacity: 1,
      rotate: 0,
      duration: 1,
      ease: "bounce.out",
      onComplete: () => {
        autoOpen = gsap.delayedCall(3, open);
      },
    },
  );
  if (card) gsap.set(card, { scale: 0.88, transformOrigin: "50% 100%" });

  function open() {
    if (opened) return;
    opened = true;
    autoOpen?.kill();
    onOpen();
    const tl = gsap.timeline({
      onComplete: () => {
        if (card) gsap.set(card, { clearProps: "transform" });
        gsap.set(root, { clearProps: "transform,opacity" });
        done(root, "lixi");
        onDone();
      },
    });
    openTl = tl;
    if (lid) tl.to(lid, { rotationX: -160, transformOrigin: "50% 0%", duration: 0.5 }, 0);
    if (card) tl.to(card, { scale: 1, y: 0, duration: 1, ease: "back.out(1.4)" }, 0.3);
  }
  return {
    open,
    cancel: () => {
      drop.kill();
      autoOpen?.kill();
      openTl?.kill();
      gsap.killTweensOf([root, card, lid]);
      if (lid) gsap.set(lid, { clearProps: "transform" });
      if (card) gsap.set(card, { clearProps: "transform" });
      gsap.set(root, { clearProps: "transform,opacity" });
    },
  };
}
