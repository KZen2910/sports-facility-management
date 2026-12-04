// Cuộn tới phần tử đích (design 4.6). Đặt tạm scroll-margin lên đích để header dính và bong bóng không
// che, rồi scrollIntoView({block: "nearest"}) (xử lý cả khung cuộn lồng nhau). Trả hàm gỡ scroll-margin.

export type ScrollOptions = {
  reducedMotion: boolean;
  mobile: boolean;
  /** Chiều cao header dính (px). */
  headerHeight?: number;
};

const SETTLE_FRAMES = 3;
const MAX_WAIT_MS = 800;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Chờ cuộn xong: `scrollend` nếu có, không thì vị trí đứng yên 3 khung hình hoặc tối đa 800ms. */
async function waitScrollSettled(element: Element, signal: AbortSignal): Promise<void> {
  const startedAt = performance.now();
  let last = element.getBoundingClientRect();
  let still = 0;
  while (still < SETTLE_FRAMES && performance.now() - startedAt < MAX_WAIT_MS) {
    if (signal.aborted) return;
    await nextFrame();
    const rect = element.getBoundingClientRect();
    still = rect.top === last.top && rect.left === last.left ? still + 1 : 0;
    last = rect;
  }
}

export async function scrollToTarget(
  element: HTMLElement,
  options: ScrollOptions,
  signal: AbortSignal,
): Promise<() => void> {
  const previousTop = element.style.scrollMarginTop;
  const previousBottom = element.style.scrollMarginBottom;
  const top = (options.headerHeight ?? 0) + 16;
  const bottom = options.mobile ? Math.round(window.innerHeight * 0.4) : 16;
  element.style.scrollMarginTop = `${top}px`;
  element.style.scrollMarginBottom = `${bottom}px`;
  const restore = () => {
    element.style.scrollMarginTop = previousTop;
    element.style.scrollMarginBottom = previousBottom;
  };
  element.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: options.reducedMotion ? "instant" : "smooth",
  });
  if (options.reducedMotion) await nextFrame();
  else await waitScrollSettled(element, signal);
  return restore;
}
