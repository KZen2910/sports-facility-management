import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { venueJsonLd } from "../seo";
import { JsonLd } from "./json-ld";

// TC-114 (AC-05.3, BR-11): HTML render không có "<" thô trong nội dung script, chỉ đúng 1 </script>,
// JSON.parse lại ra đúng dữ liệu gốc.

describe("JsonLd", () => {
  it("mô tả chứa </script> không phá thẻ script", () => {
    const data = venueJsonLd(
      {
        slug: "san-a",
        name: "<b>QA</b>",
        address: "1 Đường Mẫu",
        description: "</script><script>alert(1)</script>",
        openTime: "06:00",
        closeTime: "24:00",
        fromPrice: null,
        coverImage: null,
      },
      "https://datsan.vn",
    );
    const html = renderToStaticMarkup(<JsonLd data={data} />);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    const inner = html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
    expect(inner).not.toContain("<");
    expect(JSON.parse(inner)).toEqual(data);
  });
});
