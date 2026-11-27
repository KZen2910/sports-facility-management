// @vitest-environment jsdom
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { task } from "../fixtures";
import type { TaskView } from "../types";
import { SortableTaskCard } from "./task-card";
import { TaskActionsMenu } from "./task-actions-menu";

// tasks TC-158 (bắt buộc): nội dung thẻ, nhãn, định dạng giờ VN, văn bản thuần (không HTML).

const NOW = Date.parse("2026-11-24T08:30:00.000Z"); // 15:30 VN

function renderCard(t: TaskView) {
  return render(
    <DndContext>
      <SortableContext items={[t.id]}>
        <SortableTaskCard
          task={t}
          now={NOW}
          locked={false}
          onOpen={() => {}}
          menu={
            <TaskActionsMenu task={t} canMoveUp={false} canMoveDown={false} onAction={() => {}} />
          }
        />
      </SortableContext>
    </DndContext>,
  );
}

afterEach(cleanup);

describe("TC-158 TaskCard", () => {
  it("có người làm, gắn sân, hạn quá hạn (đỏ), article, nút ⋯ có aria-label", () => {
    renderCard(task({ dueAt: "2026-11-24T05:00:00.000Z" }));
    const card = screen.getByRole("article");
    expect(card.textContent).toContain("TB");
    expect(card.textContent).toContain("Trần Văn Bình");
    expect(card.textContent).toContain("Sân 2 – Sao Mai");
    expect(card.textContent).toContain("24/11/2026 12:00");
    expect(screen.getByText("Quá hạn").className).toContain("text-red-700");
    expect(screen.getByRole("button", { name: "Tác vụ cho việc Thay lưới sân 2" })).toBeTruthy();
    expect(card.getAttribute("style") ?? "").not.toContain("touch-action: none");
    expect(card.className).toContain("touch-manipulation");
  });

  it("sắp đến hạn (cam); Xong quá hạn → không nhãn", () => {
    renderCard(task({ dueAt: "2026-11-24T10:00:00.000Z" }));
    expect(screen.getByText("Sắp đến hạn").className).toContain("text-orange-800");
    cleanup();
    renderCard(task({ status: "DONE", dueAt: "2026-11-24T05:00:00.000Z" }));
    expect(screen.queryByText("Quá hạn")).toBeNull();
    expect(screen.queryByText("Sắp đến hạn")).toBeNull();
  });

  it("chưa giao; người làm ngừng; gắn đơn đã huỷ; sân ngừng; không hạn", () => {
    renderCard(task({ assignee: null, attachment: null }));
    expect(screen.getByText("Chưa giao")).toBeTruthy();
    cleanup();
    renderCard(
      task({
        assignee: { id: 9, name: "Lê Thị Cúc", isActive: false },
        attachment: {
          type: "BOOKING",
          booking: {
            id: 1024,
            startAt: "2026-11-25T11:00:00.000Z",
            endAt: "2026-11-25T12:30:00.000Z",
            cancelled: true,
          },
          court: { id: 3, name: "Sân 1", isActive: false },
          venue: { id: 2, name: "Sao Mai", isActive: true },
        },
      }),
    );
    expect(screen.getByText("Ngừng hoạt động")).toBeTruthy();
    expect(screen.getByText("Đơn #001024 · Sân 1 – Sao Mai · 18:00–19:30 25/11")).toBeTruthy();
    expect(screen.getByText("Đơn đã huỷ")).toBeTruthy();
    expect(screen.getByText("Sân ngừng hoạt động")).toBeTruthy();
    expect(screen.getByRole("article").textContent).not.toContain("Hạn");
  });

  it("tiêu đề HTML hiện nguyên văn, không sinh phần tử", () => {
    const { container } = renderCard(task({ title: "<img src=x onerror=alert(1)>" }));
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: "<img src=x onerror=alert(1)>" })).toBeTruthy();
  });
});
