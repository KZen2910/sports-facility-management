// Phép chia trục cho biểu đồ tự vẽ (ADR-0033). Hàm thuần, không đọc DOM.

export type LinearScale = {
  (value: number): number;
  domain: readonly [number, number];
  range: readonly [number, number];
};

/** Ánh xạ tuyến tính domain → range. Domain suy biến (min = max) về giữa range, không NaN. */
export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const fn = (value: number): number => {
    if (d1 === d0) return (r0 + r1) / 2;
    return r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
  };
  return Object.assign(fn, { domain, range });
}

/** Bước "đẹp" (1, 2, 5 × 10^k) không nhỏ hơn `raw`. */
function niceStep(raw: number): number {
  const exponent = Math.floor(Math.log10(raw));
  const base = 10 ** exponent;
  const fraction = raw / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * base;
}

export type Ticks = { min: number; max: number; step: number; ticks: number[] };

/**
 * Các vạch trục "đẹp" bao trọn [min, max]. Miền LUÔN chứa 0 (cột bắt đầu từ đường 0, lợi nhuận âm
 * nằm dưới đường 0). Mọi giá trị bằng 0 vẫn ra trục hợp lệ 0..1. `integer` chỉ cho bước nguyên.
 */
export function niceTicks(
  min: number,
  max: number,
  count = 4,
  options: { integer?: boolean } = {},
): Ticks {
  let lo = Math.min(0, Number.isFinite(min) ? min : 0);
  let hi = Math.max(0, Number.isFinite(max) ? max : 0);
  if (hi === lo) hi = lo + 1;
  // integer: số đếm / tiền đồng: bước tối thiểu 1, không bao giờ có vạch lẻ như 0,5
  const raw = (hi - lo) / Math.max(1, count);
  const step = niceStep(options.integer ? Math.max(1, raw) : raw);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  const total = Math.round((hi - lo) / step);
  for (let i = 0; i <= total; i += 1) ticks.push(lo + i * step);
  return { min: lo, max: hi, step, ticks };
}
