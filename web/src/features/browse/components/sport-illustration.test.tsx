import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SPORT_IMAGE_KEYS } from "../sport-image";
import { SportIllustration } from "./sport-illustration";

// BUG-03: minh hoạ vẽ thẳng bằng <svg> (không phải <img>), có tên đọc được, cùng nội dung file
// public/images/sports/*.svg (file dùng cho ảnh Open Graph).

const shapeCount = (markup: string) =>
  (markup.match(/<(rect|line|circle|ellipse|path|g)\b/g) ?? []).length;

describe("SportIllustration", () => {
  it.each(SPORT_IMAGE_KEYS)(
    "%s: svg role=img + aria-label, không có <img>, khớp file SVG",
    (key) => {
      const html = renderToStaticMarkup(
        <SportIllustration imageKey={key} label="Minh hoạ sân Cầu lông" />,
      );
      expect(html).toMatch(/^<svg[^>]*role="img"[^>]*aria-label="Minh hoạ sân Cầu lông"/);
      expect(html).toContain('viewBox="0 0 640 360"');
      expect(html).not.toContain("<img");
      const file = readFileSync(
        fileURLToPath(new URL(`../../../../public/images/sports/${key}.svg`, import.meta.url)),
        "utf8",
      );
      expect(shapeCount(html)).toBeGreaterThan(3);
      expect(shapeCount(html)).toBe(shapeCount(file));
    },
  );
});
