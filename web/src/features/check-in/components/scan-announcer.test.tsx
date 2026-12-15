// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScanAnnouncer } from "./scan-announcer";

// ui-polish-2 TC-1366 (AC-04.2): quét lại CÙNG một mã vẫn được đọc lại (đặt rỗng rồi gán ở frame sau)

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flush = () => act(() => void vi.advanceTimersByTime(50));

describe("ScanAnnouncer", () => {
  it("role=status sr-only; gán câu ở frame sau", () => {
    const { container, rerender } = render(<ScanAnnouncer announcement={null} />);
    const node = container.querySelector('[role="status"]') as HTMLElement;
    expect(node.className).toContain("sr-only");
    expect(node.textContent).toBe("");
    rerender(<ScanAnnouncer announcement={{ text: "Mã hợp lệ. Đơn #000123", nonce: 1 }} />);
    expect(node.textContent).toBe("");
    flush();
    expect(node.textContent).toBe("Mã hợp lệ. Đơn #000123");
  });

  it("TC-1366 cùng câu, nonce mới: xoá rồi đọc lại", () => {
    const { container, rerender } = render(
      <ScanAnnouncer announcement={{ text: "Mã đã dùng", nonce: 1 }} />,
    );
    const node = container.querySelector('[role="status"]') as HTMLElement;
    flush();
    expect(node.textContent).toBe("Mã đã dùng");
    rerender(<ScanAnnouncer announcement={{ text: "Mã đã dùng", nonce: 2 }} />);
    expect(node.textContent).toBe(""); // đã xoá, chờ frame sau
    flush();
    expect(node.textContent).toBe("Mã đã dùng");
  });

  it("announcement = null (quét tiếp) → xoá câu", () => {
    const { container, rerender } = render(
      <ScanAnnouncer announcement={{ text: "Mã hợp lệ", nonce: 1 }} />,
    );
    flush();
    rerender(<ScanAnnouncer announcement={null} />);
    flush();
    expect((container.querySelector('[role="status"]') as HTMLElement).textContent).toBe("");
  });
});
