// Lớp CSS và hằng của khung xem ảnh cụm sân (venue-lightbox design 4.3). Màu CHỈ dùng black / white cố
// định, không dùng biến theme hay biến mùa, nên khung giống nhau ở mọi tổ hợp giao diện (AC-05.2, BR-05).
// Thời lượng mở 200ms / đóng 150ms khớp MOTION_MS.lightboxOpen / lightboxClose (có test so số).

/** Nền đen 95% phủ kín, z 100 cao hơn mọi lớp của app (tuyết 30, chat 40..50, bong bóng hướng dẫn 60). */
export const LIGHTBOX_OVERLAY =
  "z-[100] bg-black/95 dark:bg-black/95 supports-backdrop-filter:backdrop-blur-none data-open:duration-200 data-closed:duration-150 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none";

/** Dialog toàn màn hình ở MỌI cỡ (FULLSCREEN_DIALOG_NARROW chỉ toàn màn hình dưới 640px nên không dùng được). */
export const LIGHTBOX_CONTENT =
  "inset-0 top-0 left-0 z-[100] flex h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-transparent p-0 text-white ring-0 sm:max-w-full data-open:duration-200 data-closed:duration-150 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none overscroll-contain touch-none select-none";

/** Ảnh lớn lấy bản theo bề ngang màn hình (Next không phóng to quá 1600px nguồn). */
export const LIGHTBOX_SIZES = "100vw";
export const LIGHTBOX_IMAGE_QUALITY = 75;

/** Nút tròn 44px (QB-4), nền đen mờ, vòng focus trắng cố định. */
export const LIGHTBOX_BUTTON =
  "pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/25 hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-white aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-black/60";
