import type { ReactNode } from "react";
import { EmptyIllustrationSvg, type EmptyIllustration } from "./empty-illustrations";

// Dùng chung cho mọi màn hình lấy dữ liệu (trạng thái rỗng, docs/plan.md 6.2).

/**
 * Khối trạng thái rỗng: hình minh hoạ, câu chính, hướng dẫn và nút hành động (đợt 4, mục 4.6).
 * `illustration`: `calendar` (đơn, lịch), `search` (không có kết quả lọc), `tasks` (danh sách việc),
 * `general` (mặc định). Không có khung viền; hình chỉ để trang trí (aria-hidden).
 */
export function EmptyState({
  illustration = "general",
  title,
  description,
  action,
  season,
  tet = false,
}: {
  /** Chủ đề Noel: thay hình bằng hình mùa Noel cùng khung (CSS ẩn SVG gốc trong mùa). */
  season?: "otter-gift" | "gift";
  /** Chủ đề Tết: thêm Dê 64px (hoặc cành mai) và dòng gợi ý chữ thật; ngoài mùa không hiện gì. */
  tet?: boolean;
  illustration?: EmptyIllustration;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    // data-tour-state: bài hướng dẫn biết trang đang rỗng thì không chờ đích (BR-10)
    <div
      data-tour-state="empty"
      className="flex flex-col items-center gap-3 px-4 py-10 text-center"
    >
      {tet && <span aria-hidden="true" data-season-deco="empty-tet" className="hidden" />}
      {season ? (
        <div
          data-season-slot={`empty-${season}`}
          className="flex h-24 w-32 items-center justify-center"
        >
          <EmptyIllustrationSvg name={illustration} />
        </div>
      ) : (
        <EmptyIllustrationSvg name={illustration} />
      )}
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {tet && (
        <p data-season-part="tet" className="max-w-sm text-sm text-muted-foreground">
          Chọn môn và giờ để tìm sân còn trống.
        </p>
      )}
      {action}
    </div>
  );
}
