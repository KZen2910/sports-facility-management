import { vi } from "vitest";

// Tiện ích test: jsdom không có layout nên getClientRects() luôn rỗng (phần tử coi như ẩn). Giả lập: mọi
// phần tử không có thuộc tính `data-test-hidden` đều "có hộp".

export function stubLayout(): void {
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    if (this.closest("[data-test-hidden]")) return [] as unknown as DOMRectList;
    return [{ x: 0, y: 0, width: 10, height: 10 }] as unknown as DOMRectList;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const left = Number(this.getAttribute("data-test-left") ?? 0);
    const top = Number(this.getAttribute("data-test-top") ?? 0);
    return {
      x: left,
      y: top,
      left,
      top,
      right: left + 100,
      bottom: top + 40,
      width: 100,
      height: 40,
      toJSON: () => ({}),
    } as DOMRect;
  });
}

export function body(html: string): void {
  document.body.innerHTML = html;
}
