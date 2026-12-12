// Hằng số chuyển động dùng chung của khung giao diện (ui-shell, BR-03). Giữ ở một chỗ để CSS / TS / test
// cùng một con số. Chỉ dùng opacity và transform: không đổi bố cục nên không gây CLS.

/** Thời lượng (ms). */
export const MOTION_MS = {
  menuOpen: 150,
  menuClose: 100,
  drawerOpen: 250,
  drawerClose: 200,
  ballRoll: 500,
  progressDelay: 300,
  progressFade: 200,
  progressTimeout: 15000,
  revealDuration: 400,
  revealStagger: 60,
  sidebarText: 200,
} as const;

/** Số bậc trễ tối đa khi hiện dần theo lô (thẻ thứ 7 trở đi dùng chung mức trễ cao nhất). */
export const REVEAL_MAX_STEPS = 5;

/**
 * Lớp chuyển động của mọi menu thả xuống (DropdownMenu, Select): mở 150ms, đóng 100ms, trượt 6px,
 * phóng 96% từ gốc là nút bấm (Radix đặt --radix-*-transform-origin). Giảm chuyển động: tắt hẳn.
 */
export const MENU_CONTENT_MOTION = [
  "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-96 data-open:duration-150",
  "data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-96 data-closed:duration-100",
  "data-[side=bottom]:slide-in-from-top-[6px] data-[side=top]:slide-in-from-bottom-[6px]",
  "data-[side=left]:slide-in-from-right-[6px] data-[side=right]:slide-in-from-left-[6px]",
  // Phải kèm data-open / data-closed: `data-open:animate-in` có độ ưu tiên cao hơn `motion-reduce:animate-none` trơn
  "motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none",
].join(" ");

/** Hình thức chung của khung menu thả xuống. */
export const MENU_CONTENT_SURFACE =
  "rounded-xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10";

/** Mục menu (chiều cao + khoảng cách icon): 44px trên điện thoại, 36px từ 1024px (cùng quy ước TOUCH_MIN trong lib/touch.ts). */
export const MENU_ITEM_SIZE = "min-h-11 gap-2 lg:min-h-9";
