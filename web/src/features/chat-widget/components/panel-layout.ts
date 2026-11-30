// Class vị trí / kích thước của khung chat, dùng chung cho khung chờ (tầng 0) và khung thật (tầng 1)
// để đổi từ khung chờ sang khung thật không dời bố cục (design chat-widget 4.7).
// < 640px: toàn màn hình, cao theo visualViewport (--chat-vh) để bàn phím ảo không che ô nhập.
// ≥ 640px: khung 380px, cao min(600px, 100dvh - 96px), đáy cách nút nổi 8px; nếu có BottomNav
// (640-767px) thì nâng thêm 3.5rem như nút nổi.

/** id của khung chat; nút nổi trỏ tới bằng aria-controls. */
export const PANEL_ID = "chat-panel";

export const PANEL_BASE_CLASS =
  "fixed z-50 flex flex-col overflow-hidden border bg-popover text-popover-foreground shadow-2xl outline-none " +
  "inset-x-0 top-[var(--chat-top,0px)] h-[var(--chat-vh,100dvh)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] " +
  "sm:inset-x-auto sm:top-auto sm:right-4 sm:z-40 sm:h-[min(600px,calc(100dvh-96px))] sm:w-[380px] sm:max-w-[calc(100vw-2rem)] " +
  "sm:rounded-2xl sm:p-0";

/** Đầu khung, khung linh vật, tên và nút icon: dùng chung khung chờ và khung thật để không lệch pixel. */
export const HEADER_CLASS = "flex items-center gap-3 bg-secondary px-3 py-2";
export const MASCOT_BOX_CLASS = "size-28 shrink-0 sm:size-24";
export const NAME_CLASS = "min-w-0 flex-1 truncate text-lg font-semibold text-secondary-foreground";
export const ICON_BUTTON_CLASS =
  "focus-ring inline-flex size-10 items-center justify-center rounded-full text-secondary-foreground hover:bg-background/60";

/** Đáy khung ≥ 640px: trên nút nổi (16px + 56px + 8px = 5rem) và trên BottomNav nếu đang hiện. */
export const panelBottomClass = (navRem: number) =>
  navRem > 0
    ? "sm:bottom-[calc(5rem+3.5rem+env(safe-area-inset-bottom))] md:bottom-[calc(5rem+env(safe-area-inset-bottom))]"
    : "sm:bottom-[calc(5rem+env(safe-area-inset-bottom))]";
