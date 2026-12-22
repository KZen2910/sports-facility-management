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

const heroesOf = (host: HTMLElement) => Array.from(host.querySelectorAll(":scope > .tet-hero"));

/**
 * Chuyển cảnh Sáng / Tối 0,75 s (cảnh mới đã dựng sẵn mới gọi; AC-03.1: từ lúc bấm ≤ 1 s), đúng bản duyệt preview-v3 (apDungCheDo).
 * Cảnh mới hiện dần (0,6 s) ĐÈ LÊN cảnh cũ còn nguyên độ đục rồi mới gỡ cảnh cũ: không lúc nào cả hai cùng
 * trong suốt nên không thấy nền trống dù cảnh mới chưa vẽ kịp.
 * Sáng → Tối: bánh chưng "vào nồi" (bay lên, nhỏ dần, 0,45 s), lửa bùng (back.out), hoa đổi.
 * Tối → Sáng: bánh rơi lại (bounce.out). Lượt mới huỷ lượt cũ, nhảy tới cuối.
 */
export function swapScene(host: HTMLElement, previous: Element, next: Element): () => void {
  swaps.get(host)?.progress(1).kill();
  // Bấm liên tiếp: lượt cũ đã nhảy tới cuối nhưng cảnh cũ nhất có thể còn sót; chỉ giữ `previous` (đang hiện)
  for (const stale of heroesOf(host)) if (stale !== previous && stale !== next) stale.remove();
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
      // Phòng cảnh nào khác còn sót (lượt trước bị huỷ giữa chừng): sau một lượt chỉ còn đúng cảnh mới
      for (const stale of heroesOf(host)) if (stale !== next) stale.remove();
      gsap.set([next, ...dumpling, ...flames, ...flowers], { clearProps: "all" });
      done(host, "scene");
    },
  });
  host.append(next);
  gsap.set(next, { opacity: 0 });
  tl.add(release, 0.3);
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
    tl.to(next, { opacity: 1, duration: 0.6, ease: "power1.inOut" }, 0.1);
    if (flames.length) {
      tl.from(
        flames,
        { scale: 0.3, duration: 0.45, ease: "back.out(2)", ...box, transformOrigin: "50% 100%" },
        0.3,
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
    tl.to(next, { opacity: 1, duration: 0.6, ease: "power1.inOut" }, 0);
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

/** Chủ dự án chọn 7 s (2026-12-22, trước là 3 s): chờ bấm "Mở lì xì" rồi mới tự mở. */
export const LIXI_AUTO_OPEN_SECONDS = 7;

export type LixiHandle = { open: () => void; cancel: () => void };

/**
 * Lì xì động (preview-v3 mục 9): bao (thân + nắp) rơi xuống 1 s với thiệp đơn đã nằm gọn trong bao (thu nhỏ,
 * sau mặt bao); chờ bấm hoặc 7 s, rồi nắp lật 0,5 s và thiệp trượt ra khỏi bao về cỡ thật ở đúng chỗ
 * trong dòng. Chỉ transform / opacity nên CLS = 0. `dl` nằm trong DOM suốt, không bao giờ bị ẩn; trạng thái
 * cuối do CSS đảm nhiệm nên khi xong chỉ cần xoá style nội tuyến.
 */
export function playLixi(root: HTMLElement, onOpen: () => void, onDone: () => void): LixiHandle {
  const stage = root.querySelector<HTMLElement>("[data-tet-stage]");
  const card = root.querySelector<HTMLElement>("[data-tet-card]");
  const bag = root.querySelector<HTMLElement>("[data-season-deco='tet-lixi-bag']");
  const lid = root.querySelector<HTMLElement>("[data-season-deco='tet-lixi-lid']");
  let opened = false;
  if (!stage || !card || !bag || !lid) {
    // Thiếu phần tử (không xảy ra trong cây thật): bỏ qua hoạt cảnh, thiệp ở trạng thái cuối
    return {
      open: () => {
        if (opened) return;
        opened = true;
        onOpen();
        onDone();
      },
      cancel: () => undefined,
    };
  }
  const parts = [stage, card, lid];
  let autoOpen: gsap.core.Tween | null = null;
  let openTl: gsap.core.Timeline | null = null;

  // Đo trước khi đặt transform: thiệp thu nhỏ vào giữa bao (sau mặt bao z-index 2)
  const c = card.getBoundingClientRect();
  const b = bag.getBoundingClientRect();
  const scale = Math.min(1, 186 / Math.max(c.width, 1), 214 / Math.max(c.height, 1));
  gsap.set(card, {
    x: b.left + b.width / 2 - (c.left + c.width / 2),
    y: b.top + b.height * 0.54 - (c.top + c.height / 2),
    scale,
    zIndex: 1,
    transformOrigin: "50% 50%",
  });
  gsap.set(lid, { rotationX: 0, zIndex: 3, transformPerspective: 700, transformOrigin: "50% 0%" });
  const drop = gsap.fromTo(
    stage,
    { y: -460, rotation: -7, opacity: 1, transformOrigin: "50% 50%" },
    { y: 0, rotation: 0, opacity: 1, duration: 1, ease: "bounce.out" },
  );
  autoOpen = gsap.delayedCall(LIXI_AUTO_OPEN_SECONDS, open);

  function open() {
    if (opened) return;
    opened = true;
    autoOpen?.kill();
    onOpen();
    const tl = gsap.timeline({
      onComplete: () => {
        // CSS (data-tet-phase="open") giữ đúng trạng thái cuối nên xoá style nội tuyến là đủ
        gsap.set(parts, { clearProps: "transform,zIndex,opacity" });
        done(root, "lixi");
        onDone();
      },
    });
    openTl = tl;
    tl.to(lid, { rotationX: 180, duration: 0.5, ease: "power2.in" }, 0)
      .set(lid, { zIndex: 0 })
      .set(card, { zIndex: 4 })
      .to(card, { x: 0, y: -70, scale: 1, duration: 0.55, ease: "power2.out" })
      .to(card, { y: 0, duration: 0.5, ease: "back.out(1.6)" });
  }
  return {
    open,
    cancel: () => {
      drop.kill();
      autoOpen?.kill();
      openTl?.kill();
      gsap.killTweensOf(parts);
      gsap.set(parts, { clearProps: "transform,zIndex,opacity" });
    },
  };
}
