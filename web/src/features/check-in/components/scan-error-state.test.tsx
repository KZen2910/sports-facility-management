// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SCAN_OUTCOME_VIEW, type ScanErrorKind, type ScanOutcome } from "../scan-outcome";
import { ScanErrorState } from "./scan-error-state";

// ui-polish-2 TC-1344 (AC-05.2): mỗi loại lỗi một dải; "Thử lại" chỉ ở temporary

afterEach(cleanup);

const KINDS: ScanErrorKind[] = [
  "used",
  "invalid",
  "wrong-venue",
  "not-today",
  "expired",
  "forbidden",
  "temporary",
];
const outcome = (kind: ScanErrorKind): ScanOutcome => ({ ...SCAN_OUTCOME_VIEW[kind], kind });

describe("ScanErrorState", () => {
  it.each(KINDS)("%s: role=alert, tiêu đề + câu chi tiết, Quét mã khác luôn có", (kind) => {
    const onScanAgain = vi.fn();
    render(
      <ScanErrorState
        outcome={outcome(kind)}
        message="Câu chi tiết"
        onRetry={vi.fn()}
        onScanAgain={onScanAgain}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(SCAN_OUTCOME_VIEW[kind].title);
    expect(alert.textContent).toContain("Câu chi tiết");
    expect(alert.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quét mã khác" }));
    expect(onScanAgain).toHaveBeenCalledTimes(1);
    expect(!!screen.queryByRole("button", { name: "Thử lại" })).toBe(kind === "temporary");
  });

  it("temporary: viền đứt, Thử lại gọi onRetry; loại khác không viền đứt", () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(
      <ScanErrorState
        outcome={outcome("temporary")}
        message="x"
        onRetry={onRetry}
        onScanAgain={vi.fn()}
      />,
    );
    expect(container.firstElementChild?.className).toContain("border-dashed");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(
      <ScanErrorState
        outcome={outcome("invalid")}
        message="x"
        onRetry={onRetry}
        onScanAgain={vi.fn()}
      />,
    );
    expect(container.firstElementChild?.className).not.toContain("border-dashed");
  });
});
