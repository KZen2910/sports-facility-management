// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { board, sampleTasks } from "../fixtures";
import { TASK_STATUSES } from "../types";
import { BoardColumns, MOUSE_ACTIVATION, TOUCH_ACTIVATION } from "./board-columns";

// tasks TC-151 (cấu hình cảm biến) và TC-162 (bắt buộc, kéo bằng bàn phím trong jsdom: Space →
// ArrowRight → ArrowDown → Space; Esc huỷ), câu đọc màn hình tiếng Việt trong vùng aria-live.

const useSensor = vi.hoisted(() => vi.fn());
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  useSensor.mockImplementation(actual.useSensor);
  return { ...actual, useSensor };
});

// jsdom không có bố cục: dựng toạ độ theo DOM – cột i ở x = 300·i, thẻ thứ j ở y = 100 + 110·j.
type Box = { left: number; top: number; width: number; height: number };
const box = ({ left, top, width, height }: Box): DOMRect =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

function layout(this: Element): DOMRect {
  const section = this.closest("section[data-status]");
  if (!section) {
    // DragOverlay: nằm đúng chỗ thẻ gốc lúc nhấc (dnd-kit cộng thêm độ dời khi di chuyển)
    const inOverlay = this.closest("article") || this.querySelector("article");
    const source = inOverlay && document.querySelector("section article.opacity-40");
    if (source) return layout.call(source);
    return box({ left: 0, top: 0, width: 1280, height: 1200 });
  }
  const left = TASK_STATUSES.indexOf(section.getAttribute("data-status") as never) * 300;
  if (this.matches("article[data-task-id]")) {
    const siblings = Array.from(this.parentElement?.children ?? []).filter((e) =>
      e.matches("article"),
    );
    return box({ left, top: 100 + siblings.indexOf(this) * 110, width: 280, height: 100 });
  }
  if (this === section) return box({ left, top: 0, width: 280, height: 1100 });
  return box({ left, top: 50, width: 280, height: 1000 });
}

const onDrop = vi.fn();
const onDraggingChange = vi.fn();

function setup() {
  const data = board(sampleTasks());
  return render(
    <BoardColumns
      columns={data.columns}
      counts={data.counts}
      now={null}
      filtered={false}
      pendingIds={new Set()}
      doneHasMore={false}
      loadingMore={false}
      onShowMore={() => {}}
      onOpen={() => {}}
      onMenu={() => {}}
      onAdd={() => {}}
      onClearFilters={() => {}}
      onDraggingChange={onDraggingChange}
      onDrop={onDrop}
    />,
  );
}

const card = (id: number) => document.querySelector(`article[data-task-id="${id}"]`) as HTMLElement;
const liveText = () =>
  Array.from(document.querySelectorAll("[aria-live]"))
    .map((e) => e.textContent ?? "")
    .join(" | ");

async function press(code: string, key = code) {
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { code, key });
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  onDrop.mockReset();
  onDraggingChange.mockReset();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(layout);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TC-151 cảm biến", () => {
  it("Mouse distance 5, Touch delay 250 tolerance 5, Keyboard + sortableKeyboardCoordinates, không PointerSensor", async () => {
    const actual = await vi.importActual<typeof import("@dnd-kit/core")>("@dnd-kit/core");
    const sortable = await vi.importActual<typeof import("@dnd-kit/sortable")>("@dnd-kit/sortable");
    setup();
    const configs = useSensor.mock.calls.slice(0, 3);
    expect(configs.map(([sensor]) => sensor)).toEqual([
      actual.MouseSensor,
      actual.TouchSensor,
      actual.KeyboardSensor,
    ]);
    expect(useSensor.mock.calls.some(([sensor]) => sensor === actual.PointerSensor)).toBe(false);
    expect(configs[0][1]).toEqual({ activationConstraint: MOUSE_ACTIVATION });
    expect(MOUSE_ACTIVATION).toEqual({ distance: 5 });
    expect(TOUCH_ACTIVATION).toEqual({ delay: 250, tolerance: 5 });
    expect(configs[1][1]).toEqual({ activationConstraint: TOUCH_ACTIVATION });
    expect(configs[2][1]).toEqual({ coordinateGetter: sortable.sortableKeyboardCoordinates });
    expect(card(7).className).toContain("touch-manipulation");
  });
});

describe("TC-162 kéo bằng bàn phím", () => {
  it("Space → ArrowRight → ArrowDown → Space: sang Đang làm, đọc tiếng Việt", async () => {
    setup();
    expect(document.body.textContent).toContain(
      "Nhấn Space hoặc Enter để nhấc thẻ. Dùng phím mũi tên để di chuyển, Space hoặc Enter để thả, Esc để huỷ.",
    );
    card(7).focus();
    await press("Space", " ");
    await waitFor(() => expect(liveText()).toContain("Đã nhấc Thay lưới sân 2"));
    expect(onDraggingChange).toHaveBeenLastCalledWith(true);
    await press("ArrowRight");
    await waitFor(() => expect(liveText()).toContain("Thay lưới sân 2 đang ở cột Đang làm"));
    await press("ArrowDown");
    await press("Space", " ");
    await waitFor(() => expect(onDrop).toHaveBeenCalledTimes(1));
    const [task, status] = onDrop.mock.calls[0];
    expect(task.id).toBe(7);
    expect(status).toBe("IN_PROGRESS");
    await waitFor(() => expect(liveText()).toContain("Đã thả vào cột Đang làm"));
    expect(onDraggingChange).toHaveBeenLastCalledWith(false);
  });

  it("Esc sau khi nhấc → không thả, câu 'Đã huỷ kéo…'", async () => {
    setup();
    card(7).focus();
    await press("Space", " ");
    await press("ArrowRight");
    await press("Escape");
    await waitFor(() => expect(liveText()).toContain("Đã huỷ kéo, Thay lưới sân 2 về chỗ cũ"));
    expect(onDrop).not.toHaveBeenCalled();
    // Thẻ về cột cũ
    expect(card(7).closest("section")?.getAttribute("data-status")).toBe("ASSIGNED");
  });
});
