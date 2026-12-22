// Hàm gỡ "gác" thuộc tính <html> do script <head> đặt (lib/season-init.ts); SeasonEffects gọi khi hydrate xong.
export {};
declare global {
  interface Window {
    __sfcSeasonGuard?: () => void;
  }
}
