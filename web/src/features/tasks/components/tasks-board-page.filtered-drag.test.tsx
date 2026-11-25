// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { board, boardResponse, json, sampleTasks, task } from "../fixtures";
import { TASK_STATUSES } from "../types";
import { TasksBoardPage } from "./tasks-board-page";

// tasks TC-147 / TC-171 (QA bổ sung): kéo bằng bàn phím trên trang /admin/tasks khi ĐANG LỌC.
// Cùng cột → không gửi move, toast "Bỏ lọc để sắp xếp thứ tự trong cột"; khác cột → afterId null
// (lên đầu cột đích). Không lọc: cùng cột vẫn gửi move với afterId của thẻ ngay trên.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

vi.setConfig({ testTimeout: 30_000 });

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

// jsdom không có bố cục: cột i ở x = 300·i, thẻ thứ j ở y = 100 + 110·j (giống board-columns.test).
function layout(this: Element): DOMRect {
  const section = this.closest("section[data-status]");
  if (!section) {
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

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const fetchMock = vi.fn<typeof fetch>();
const moves: Array<{ url: string; body: unknown }> = [];

function serve() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.startsWith("/api/admin/venues"))
      return json(200, { data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } });
    if (url.startsWith("/api/admin/tasks/assignees")) return json(200, { data: [] });
    if (method === "POST" && url.endsWith("/move")) {
      moves.push({ url, body: JSON.parse(String(init?.body)) });
      return json(200, { data: task({ status: "IN_PROGRESS", version: 4 }) });
    }
    return json(200, boardResponse(board(sampleTasks())));
  });
}

function setup(query: string) {
  window.history.replaceState(null, "", `/admin/tasks${query}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TasksBoardPage />
    </QueryClientProvider>,
  );
}

const card = (id: number) => document.querySelector(`article[data-task-id="${id}"]`) as HTMLElement;

async function press(code: string, key = code) {
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { code, key });
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  [toast.success, toast.error, toast.info].forEach((f) => f.mockReset());
  moves.length = 0;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(layout);
  Element.prototype.scrollIntoView = vi.fn();
  serve();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("tasks TC-147, TC-171: kéo khi đang lọc (QA bổ sung)", () => {
  it("đang lọc + cùng cột → không gửi move, toast 'Bỏ lọc để sắp xếp thứ tự trong cột'", async () => {
    setup("?venueId=2");
    await screen.findByText("Thay lưới sân 2");
    card(7).focus();
    await press("Space", " ");
    await press("ArrowDown");
    await press("Space", " ");
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("Bỏ lọc để sắp xếp thứ tự trong cột"),
    );
    expect(moves).toHaveLength(0);
    await waitFor(() =>
      expect(card(7).closest("section")?.getAttribute("data-status")).toBe("ASSIGNED"),
    );
  });

  it("đang lọc + khác cột → move gửi afterId null (đầu cột đích)", async () => {
    setup("?venueId=2");
    await screen.findByText("Thay lưới sân 2");
    card(7).focus();
    await press("Space", " ");
    await press("ArrowRight");
    await press("ArrowDown");
    await press("Space", " ");
    await waitFor(() => expect(moves).toHaveLength(1));
    expect(moves[0]).toEqual({
      url: "/api/admin/tasks/7/move",
      body: { version: 3, status: "IN_PROGRESS", afterId: null },
    });
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("không lọc + cùng cột → gửi move afterId = thẻ ngay trên", async () => {
    setup("");
    await screen.findByText("Thay lưới sân 2");
    card(7).focus();
    await press("Space", " ");
    await press("ArrowDown");
    await press("Space", " ");
    await waitFor(() => expect(moves).toHaveLength(1));
    expect(moves[0].body).toEqual({ version: 3, status: "ASSIGNED", afterId: 8 });
  });
});
