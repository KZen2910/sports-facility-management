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
    ["animate", `<svg ${NS}><path><animate attributeName="d" to="M1 1"/></path></svg>`],
    ["set", `<svg ${NS}><path><set attributeName="href" to="x"/></path></svg>`],
    [
      "animateTransform",
      `<svg ${NS}><path><animateTransform attributeName="transform"/></path></svg>`,
    ],
    ["animateMotion", `<svg ${NS}><path><animateMotion path="M0 0"/></path></svg>`],
    ["a", `<svg ${NS}><a href="#x"><path/></a></svg>`],
    ["iframe", `<svg ${NS}><iframe/></svg>`],
    [
      "xlink:href ngoài",
      `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="https://x.test/a.svg#a"/></svg>`,
    ],
    [
      "href đổi tiền tố (kiểm theo localName)",
      `<svg ${NS} xmlns:q="http://www.w3.org/1999/xlink"><use q:href="//x.test/a.svg#a"/></svg>`,
    ],
    ["style có url( ngoài", `<svg ${NS}><path style="fill:url(https://x.test/a.svg#a)"/></svg>`],
    ["fill có url( ngoài", `<svg ${NS}><path fill="url(https://x.test/a)"/></svg>`],
    ["style @import", `<svg ${NS}><path style="@import 'x'"/></svg>`],
  ])("từ chối %s", (_name, xml) => {
    expect(isSafeSvg(parse(xml))).toBe(false);
  });
  it("nhận style chỉ có biến CSS và url(#...) nội bộ", () => {
    expect(
      isSafeSvg(
        parse(
          `<svg ${NS}><path style="--t:0.2s;--d:0.3s" fill="url(#g)"/><g style="fill:url(#g)"/></svg>`,
        ),
      ),
    ).toBe(true);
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
