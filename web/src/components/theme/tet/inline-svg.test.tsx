// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TetLiXi, TET_LI_XI_WISH } from "@/features/booking/components/tet-li-xi";
import { isSafeSvg } from "./inline-svg";

const parse = (xml: string): Element =>
  new DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
const NS = 'xmlns="http://www.w3.org/2000/svg"';

describe("TC-1624 bộ kiểm hợp lệ SVG chèn inline", () => {
  it("nhận SVG thuần hình", () => {
    expect(isSafeSvg(parse(`<svg ${NS}><g><path d="M0 0"/><use href="#a"/></g></svg>`))).toBe(true);
  });
  it.each([
    ["script", `<svg ${NS}><script>1</script></svg>`],
    ["style", `<svg ${NS}><style>a{}</style></svg>`],
    ["foreignObject", `<svg ${NS}><foreignObject/></svg>`],
    ["filter", `<svg ${NS}><filter/></svg>`],
    ["image", `<svg ${NS}><image/></svg>`],
    ["on*", `<svg ${NS}><path onclick="x()"/></svg>`],
    ["href ngoài", `<svg ${NS}><use href="https://x.test/a.svg#a"/></svg>`],
  ])("từ chối %s", (_name, xml) => {
    expect(isSafeSvg(parse(xml))).toBe(false);
  });
  it("từ chối phần tử gốc không phải svg", () => {
    expect(isSafeSvg(parse(`<div xmlns="http://www.w3.org/1999/xhtml"/>`))).toBe(false);
  });
});

describe("TC-1654 TetLiXi bọc thông tin đơn, một DOM", () => {
  it("giữ nguyên dl, câu chúc là chữ thật, phần phụ aria-hidden", () => {
    const { container } = render(
      <TetLiXi>
        <dl>
          <dt>Mã</dt>
          <dd>BK-1</dd>
        </dl>
      </TetLiXi>,
    );
    expect(container.querySelectorAll("dl")).toHaveLength(1);
    expect(container.querySelector("[data-tet-wish]")?.textContent).toBe(TET_LI_XI_WISH);
    expect(
      container.querySelector("[data-season-deco='tet-lixi-lid']")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });
});
