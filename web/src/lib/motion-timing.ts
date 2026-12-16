// Hằng thời lượng thuần số (không chuỗi lớp Tailwind), tách khỏi motion.ts để mã chạy ở MỌI trang
// (instrumentation-client, thanh tải) không kéo theo các chuỗi MENU_* chỉ dùng ở dropdown.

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
  // venue-lightbox (khung xem ảnh cụm sân): mở / đóng / chuyển ảnh / phóng bằng nút hay chạm đúp
  lightboxOpen: 200,
  lightboxClose: 150,
  lightboxSlide: 250,
  lightboxZoom: 200,
} as const;

/** Số bậc trễ tối đa khi hiện dần theo lô (thẻ thứ 7 trở đi dùng chung mức trễ cao nhất). */
export const REVEAL_MAX_STEPS = 5;
