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

/**
 * Chuyển cảnh Sáng / Tối ≤ 1 s (cảnh mới đã nạp xong mới gọi), đúng bản duyệt preview-v3 (apDungCheDo).
 * Cảnh mới hiện dần (0,7 s) ĐÈ LÊN cảnh cũ còn nguyên độ đục rồi mới gỡ cảnh cũ: không lúc nào cả hai cùng
 * trong suốt nên không thấy nền trống dù cảnh mới chưa vẽ kịp.
 * Sáng → Tối: bánh chưng "vào nồi" (bay lên, nhỏ dần, 0,45 s), lửa bùng (back.out), hoa đổi.
 * Tối → Sáng: bánh rơi lại (bounce.out). Lượt mới huỷ lượt cũ, nhảy tới cuối.
 */
export function swapScene(host: HTMLElement, previous: Element, next: Element): () => void {
  const key = "__tetSwap";
  const bag = host as unknown as Record<string, gsap.core.Timeline | undefined>;
  bag[key]?.progress(1).kill();
  const toDark = next.querySelector('[id^="hero-toi-"]') !== null;
  const all = (root: Element, selector: string) => Array.from(root.querySelectorAll(selector));
  const dumpling = all(toDark ? previous : next, '[id$="-banh"]');
  const flames = all(next, ".lua-nhom");
  const flowers = all(next, '[id$="-canh-hoa"]');
  const box = { transformBox: "fill-box" } as const;
  // Chữ Hero đổi màu theo cảnh mới khi cảnh đã hiện được nửa chừng (CSS `[data-hero-hold]` giữ màu cũ tới lúc này)
  const section = host.closest('[data-season-slot="hero"]');
  const release = () => section?.removeAttribute("data-hero-hold");
  const tl = gsap.timeline({
    defaults: { ease: "power2.out" },
    onComplete: () => {
      release();
      previous.remove();
      gsap.set([next, ...dumpling, ...flames, ...flowers], { clearProps: "all" });
      done(host, "scene");
    },
  });
  host.append(next);
  gsap.set(next, { opacity: 0 });
  tl.add(release, 0.35);
  if (toDark) {
    tl.fromTo(
      dumpling,
      { x: 0, y: 0, scale: 1, opacity: 1 },
      {
        x: 40,
        y: -60,
        scale: 0.6,
        opacity: 0,
        duration: 0.45,
        ease: "power2.in",
        ...box,
        transformOrigin: "50% 50%",
      },
      0,
    );
    tl.to(next, { opacity: 1, duration: 0.7, ease: "power1.inOut" }, 0.15);
    if (flames.length) {
      tl.from(
        flames,
        { scale: 0.3, duration: 0.5, ease: "back.out(2)", ...box, transformOrigin: "50% 100%" },
        0.4,
      );
    }
    if (flowers.length) {
      tl.fromTo(
        flowers,
        { scale: 0.97, ...box, transformOrigin: "0% 0%" },
        { scale: 1, duration: 0.8 },
        0.1,
      );
    }
  } else {
    tl.to(next, { opacity: 1, duration: 0.7, ease: "power1.inOut" }, 0);
    if (flowers.length) {
      tl.fromTo(
        flowers,
        { scale: 0.97, ...box, transformOrigin: "0% 0%" },
        { scale: 1, duration: 0.8 },
        0,
      );
    }
    if (dumpling.length) {
      tl.fromTo(
        dumpling,
        { y: -40, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, ease: "bounce.out" },
        0.3,
      );
    }
  }
  bag[key] = tl;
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
    if (lid) tl.to(lid, { rotationX: -160, transformOrigin: "50% 0%", duration: 0.5 }, 0);
    if (card) tl.to(card, { scale: 1, y: 0, duration: 1, ease: "back.out(1.4)" }, 0.3);
  }
  return {
    open,
    cancel: () => {
      drop.kill();
      autoOpen?.kill();
      gsap.killTweensOf([root, card, lid]);
      if (card) gsap.set(card, { clearProps: "transform" });
      gsap.set(root, { clearProps: "transform,opacity" });
    },
  };
}
