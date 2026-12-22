// Pháo hoa canvas tự viết (tet-theme design 4.6, N8). Mỗi quả bắn từ DƯỚI lên rồi mới nở. Không vẽ khi
// không còn hạt, tab ẩn thì dừng, `devicePixelRatio` tối đa 2. Canvas do chỗ gọi tạo: aria-hidden, không bắt chuột.

export type Fireworks = {
  /** Bắn một quả đến (x, y) theo toạ độ CSS px của canvas, sau `delayMs`. `size` (mặc định 1) phóng to bông nổ. */
  launch: (x: number, y: number, color: string, delayMs?: number, size?: number) => void;
  /** Dừng ngay: huỷ quả chưa bắn, xoá hạt, xoá canvas. */
  stop: () => void;
  destroy: () => void;
  /** Số quả đã nổ (E2E / test). */
  readonly burst: number;
};

type Rocket = {
  x0: number;
  y0: number;
  x: number;
  y: number;
  color: string;
  start: number;
  size: number;
};
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  r: number;
};

const RISE_MS = 750;
const PARTICLES = 56;

export function createFireworks(canvas: HTMLCanvasElement): Fireworks {
  const ctx = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let ratio = 1;
  let raf = 0;
  let burst = 0;
  let last = 0;
  const timers = new Set<number>();
  let rockets: Rocket[] = [];
  let particles: Particle[] = [];

  const resize = () => {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
  };
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
  observer?.observe(canvas);
  resize();

  canvas.setAttribute("data-burst", "0");
  const clear = () => ctx?.clearRect(0, 0, canvas.width, canvas.height);

  const frame = (now: number) => {
    raf = 0;
    if (!ctx) return;
    const dt = Math.min(48, now - (last || now));
    last = now;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    rockets = rockets.filter((r) => {
      const t = (now - r.start) / RISE_MS;
      if (t >= 1) {
        burst += 1;
        canvas.setAttribute("data-burst", String(burst)); // hook cho E2E: đếm số quả đã nổ
        const count = Math.round(PARTICLES * r.size);
        for (let i = 0; i < count; i += 1) {
          const angle = (i / count) * Math.PI * 2;
          const speed = (0.05 + Math.random() * 0.1) * r.size;
          particles.push({
            x: r.x,
            y: r.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1,
            color: r.color,
            r: r.size > 1 ? 3 : 2.4,
          });
        }
        return false;
      }
      const eased = 1 - (1 - t) ** 2;
      const x = r.x0 + (r.x - r.x0) * eased;
      const y = r.y0 + (r.y - r.y0) * eased;
      ctx.fillStyle = r.color;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.fillRect(x - 0.75, y, 1.5, 14);
      return true;
    });
    particles = particles.filter((p) => {
      p.life -= dt / 1100;
      if (p.life <= 0) return false;
      p.vy += dt * 0.00008;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      return true;
    });
    ctx.globalAlpha = 1;
    if (rockets.length > 0 || particles.length > 0) {
      raf = requestAnimationFrame(frame);
    } else {
      last = 0;
      clear(); // hết hạt thì không vẽ nữa
    }
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const stop = () => {
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
    rockets = [];
    particles = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    clear();
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") stop(); // không bắn bù khi quay lại
  };
  document.addEventListener("visibilitychange", onVisibility);

  return {
    launch(x, y, color, delayMs = 0, size = 1) {
      const fire = () => {
        rockets.push({
          x0: x + (Math.random() - 0.5) * 40,
          y0: height,
          x,
          y,
          color,
          start: performance.now(),
          size,
        });
        kick();
      };
      if (delayMs <= 0) return fire();
      const id = window.setTimeout(() => {
        timers.delete(id);
        fire();
      }, delayMs);
      timers.add(id);
    },
    stop,
    destroy() {
      stop();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    },
    get burst() {
      return burst;
    },
  };
}

/** Hero Tối: 3 quả mở màn (0,25 / 0,85 / 1,5 s) rồi 3 quả cách nhau 4-6 s, sau đó dừng hẳn. */
export function playHeroShow(fw: Fireworks, width: number, height: number): void {
  const wide = width >= 768;
  const spots: Array<[number, number, string]> = wide
    ? [
        [0.2, 0.28, "#FFD36B"],
        [0.8, 0.22, "#FF8FA3"],
        [0.12, 0.4, "#FFE9A8"],
        [0.88, 0.36, "#FFD36B"],
        [0.26, 0.2, "#FF8FA3"],
        [0.74, 0.3, "#FFE9A8"],
      ]
    : [
        [0.18, 0.1, "#FFD36B"],
        [0.82, 0.08, "#FF8FA3"],
        [0.1, 0.18, "#FFE9A8"],
        [0.9, 0.16, "#FFD36B"],
        [0.3, 0.07, "#FF8FA3"],
        [0.7, 0.12, "#FFE9A8"],
      ];
  const delays = [250, 850, 1500];
  let t = delays[2];
  for (let i = 3; i < 6; i += 1) {
    t += 4000 + Math.random() * 2000;
    delays.push(Math.round(t));
  }
  spots.forEach(([fx, fy, color], i) => fw.launch(fx * width, fy * height, color, delays[i]));
}

/**
 * Màn thành công: 4 quả LỚN một đợt, bắn từ dưới lên rồi nở như Hero, rải khắp vùng nền đỏ (canvas phủ
 * cả khối thành công). Màn hẹp (< 768 px) giảm cỡ để bông không tràn khỏi canvas.
 */
export function playSuccessShow(fw: Fireworks, width: number, height: number): void {
  const colors = ["#FFD36B", "#FF8FA3", "#FFE9A8", "#FFD36B"];
  const size = width >= 768 ? 1.9 : 1.45;
  const spots: Array<[number, number]> = [
    [0.2, 0.3],
    [0.8, 0.24],
    [0.38, 0.12],
    [0.66, 0.4],
  ];
  spots.forEach(([fx, fy], i) => fw.launch(fx * width, fy * height, colors[i], i * 320, size));
}
