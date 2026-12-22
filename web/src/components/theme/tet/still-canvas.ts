/**
 * Nền tĩnh của Hero vẽ vào <canvas> từ ảnh SVG đã giải mã. Lý do không để <img> trong trang: Chromium tính <img>
 * (và background-image) là ứng viên LCP, còn Hero chèn sau `load` nên LCP bị đẩy trễ; <canvas> không phải ứng viên.
 * Vẽ lại khi hộp đổi cỡ (ResizeObserver), theo cùng phép đặt vị trí cũ của object-fit: cover + object-position.
 */
export type StillAlign = "left" | "right" | "mid" | "fill";

const MAX_DPR = 2;

/** Hộp đích (px CSS) → toạ độ vẽ ảnh: `fill` lấp đầy hộp; còn lại cover, neo theo đáy và theo `align`. Kích thước
 * ảnh 0 (Firefox với SVG chỉ có viewBox) thì lấp đầy hộp thay vì chia cho 0. */
export function stillRect(
  box: { w: number; h: number },
  img: { w: number; h: number },
  align: StillAlign,
): { x: number; y: number; w: number; h: number } {
  if (align === "fill" || !(img.w > 0) || !(img.h > 0)) return { x: 0, y: 0, w: box.w, h: box.h };
  const k = Math.max(box.w / img.w, box.h / img.h);
  const w = img.w * k;
  const h = img.h * k;
  const x = align === "left" ? 0 : align === "right" ? box.w - w : (box.w - w) / 2;
  return { x, y: box.h - h, w, h };
}

function paint(canvas: HTMLCanvasElement, img: HTMLImageElement, align: StillAlign): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w <= 0 || h <= 0) return;
  const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const r = stillRect({ w: bw, h: bh }, { w: img.naturalWidth, h: img.naturalHeight }, align);
  ctx.clearRect(0, 0, bw, bh);
  try {
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  } catch {
    /* ảnh chưa dùng được: giữ canvas trống (nền gradient của Hero vẫn có) */
  }
}

/**
 * Tạo canvas nền tĩnh; vẽ khi có hộp (kể cả khi hiện lại từ display:none), mỗi lần đổi cỡ và khi đổi DPR (kéo cửa sổ
 * sang màn hình khác, zoom). `dispose` ngắt các bộ theo dõi (gọi khi gỡ khung khỏi trang).
 */
export function createStillCanvas(
  img: HTMLImageElement,
  align: StillAlign,
): { canvas: HTMLCanvasElement; dispose: () => void } {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  let mql: MediaQueryList | null = null;
  let disposed = false;
  const onDpr = () => {
    watchDpr();
    paint(canvas, img, align);
  };
  // Đăng ký lúc vẽ lần đầu (khung chưa gắn vào trang thì không giữ gì)
  const watchDpr = () => {
    mql?.removeEventListener("change", onDpr);
    if (disposed || typeof window.matchMedia !== "function") return;
    mql = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mql.addEventListener("change", onDpr);
  };
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver === "function") {
    let watching = false;
    ro = new ResizeObserver(() => {
      if (disposed || !canvas.isConnected) return;
      if (!watching) {
        watching = true;
        watchDpr();
      }
      paint(canvas, img, align);
    });
    ro.observe(canvas);
  }
  return {
    canvas,
    dispose: () => {
      disposed = true;
      ro?.disconnect();
      mql?.removeEventListener("change", onDpr);
      mql = null;
    },
  };
}
