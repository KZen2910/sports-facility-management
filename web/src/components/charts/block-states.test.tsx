// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockEmpty, BlockError } from "@/features/admin-dashboard/components/block-states";
import * as moved from "./block-states";

// admin-analytics FE-2: BlockError / BlockEmpty chuyển sang components/charts, chỗ cũ re-export
afterEach(cleanup);

describe("BlockError / BlockEmpty", () => {
  it("chỗ cũ re-export đúng component mới", () => {
    expect(BlockError).toBe(moved.BlockError);
    expect(BlockEmpty).toBe(moved.BlockEmpty);
  });

  it("lỗi: thông báo + mô tả mặc định + Thử lại; rỗng: câu hướng dẫn", () => {
    const retry = vi.fn();
    render(
      <>
        <BlockError title="Không tải được X" onRetry={retry} />
        <BlockEmpty message="Chưa có gì" />
      </>,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Kiểm tra kết nối mạng rồi bấm Thử lại.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalled();
    expect(screen.getByText("Chưa có gì")).toBeTruthy();
  });
});
