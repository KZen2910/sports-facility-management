import { serializeJsonLd } from "../seo";

// Dữ liệu có cấu trúc (AC-05.3, BR-11). Mọi "<" trong JSON được thay bằng < nên mô tả chứa
// "</script>" không đóng được thẻ script (design venue-browse 4.4).
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
