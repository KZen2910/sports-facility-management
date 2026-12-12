// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  // Radix Select dùng các hàm này của phần tử; jsdom không có
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Select dùng chung (Q9)", () => {
  it("cùng hằng chuyển động và chiều cao mục với dropdown", () => {
    render(
      <Select open value="a">
        <SelectTrigger aria-label="Môn">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Bóng đá</SelectItem>
          <SelectItem value="b">Cầu lông</SelectItem>
        </SelectContent>
      </Select>,
    );
    const list = screen.getByRole("listbox");
    const content = list.closest('[data-slot="select-content"]');
    expect(content?.className).toContain("data-open:duration-150");
    expect(content?.className).toContain("motion-reduce:data-open:animate-none");
    const option = screen.getAllByRole("option")[0];
    expect(option?.className).toContain("min-h-11");
    expect(option?.className).toContain("lg:min-h-9");
  });
});
