import type { Metadata } from "next";
import { OG_IMAGE } from "@/lib/site";

// Ba trang pháp lý (bước 14, docs/plan.md 6.6). Một danh sách dùng chung cho footer, sitemap.ts và
// metadata, để thêm / đổi tên trang chỉ sửa một chỗ.

export type LegalPage = {
  href: "/chinh-sach-bao-mat" | "/dieu-khoan-su-dung" | "/chinh-sach-huy-don";
  title: string;
  description: string;
};

export const LEGAL_PAGES = {
  privacy: {
    href: "/chinh-sach-bao-mat",
    title: "Chính sách bảo mật",
    description:
      "Dữ liệu nào được thu thập khi đặt sân (họ tên, email, số điện thoại, lịch đặt), dùng để làm gì, lưu bao lâu và quyền của bạn.",
  },
  terms: {
    href: "/dieu-khoan-su-dung",
    title: "Điều khoản sử dụng",
    description:
      "Điều khoản khi dùng trang đặt sân thể thao bản demo: tài khoản, đặt sân, hành vi bị cấm và giới hạn trách nhiệm.",
  },
  cancellation: {
    href: "/chinh-sach-huy-don",
    title: "Chính sách huỷ đơn",
    description:
      "Khách huỷ đơn trước giờ chơi 24 giờ, huỷ chuỗi định kỳ, sân huỷ hộ kèm lý do. Bản demo không thu tiền online.",
  },
} as const satisfies Record<string, LegalPage>;

/** Thứ tự hiện ở footer và sitemap. */
export const LEGAL_PAGE_LIST: readonly LegalPage[] = [
  LEGAL_PAGES.privacy,
  LEGAL_PAGES.terms,
  LEGAL_PAGES.cancellation,
];

/** Ngày cập nhật nội dung gần nhất ("yyyy-MM-dd", ngày Việt Nam); đổi khi sửa nội dung trang. */
export const LEGAL_UPDATED_AT = "2026-11-30";

/** Metadata của một trang pháp lý: title, description, canonical, Open Graph (có ảnh chung). */
export function legalMetadata(page: LegalPage): Metadata {
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: page.href },
    openGraph: {
      type: "article",
      title: page.title,
      description: page.description,
      url: page.href,
      images: [OG_IMAGE],
    },
  };
}
