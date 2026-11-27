// Hàm thuần của Breadcrumbs (đợt 4, mục 4.2): mục cha trên điện thoại và JSON-LD BreadcrumbList.

/** Một cấp của đường dẫn. Mục cuối là trang hiện tại: `href` chỉ dùng cho JSON-LD, không thành link. */
export type Crumb = { label: string; href?: string };

/** Mục cha gần nhất có link (cấp ngay trước trang hiện tại); không có → null (không hiện "‹"). */
export function breadcrumbParent(items: readonly Crumb[]): (Crumb & { href: string }) | null {
  for (let i = items.length - 2; i >= 0; i -= 1) {
    const href = items[i].href;
    if (href) return { label: items[i].label, href };
  }
  return null;
}

/**
 * JSON-LD `BreadcrumbList` (schema.org). `siteUrl` không có "/" ở cuối; mục không có `href` bị bỏ
 * (Google yêu cầu `item` cho mọi cấp trừ cấp cuối, mục cuối luôn được giữ).
 */
export function breadcrumbJsonLd(
  items: readonly Crumb[],
  siteUrl: string,
): Record<string, unknown> {
  const list = items.filter((item, index) => item.href || index === items.length - 1);
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: list.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.label,
      ...(item.href && { item: `${siteUrl}${item.href}` }),
    })),
  };
}
