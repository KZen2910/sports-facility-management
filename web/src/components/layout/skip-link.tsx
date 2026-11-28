/**
 * Link "Bỏ qua tới nội dung chính" (đợt 4, mục 4.7): phần tử Tab đầu tiên của mọi trang, ẩn cho tới
 * khi có focus, nhảy tới `<main id="main">` (main có tabIndex -1 để nhận focus).
 */
export const MAIN_CONTENT_ID = "main";

export function SkipLink() {
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className="focus-ring sr-only z-[100] rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Bỏ qua tới nội dung chính
    </a>
  );
}
