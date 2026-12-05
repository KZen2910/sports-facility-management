// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { body, stubLayout } from "../test-utils";
import {
  findTarget,
  hasEmptyOrErrorState,
  isVisibleElement,
  openDialogs,
  resolveTarget,
} from "./resolve-target";
import { waitForTarget } from "./wait-for-target";

beforeEach(() => stubLayout());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("findTarget / resolveTarget", () => {
  it("lấy phần tử ĐẦU TIÊN đang hiển thị (2 bản theo cỡ màn hình)", () => {
    body(`
      <button data-tour="booking-confirm" data-test-hidden id="a">thẻ</button>
      <button data-tour="booking-confirm" id="b">thanh đáy</button>`);
    expect(findTarget("booking-confirm")?.id).toBe("b");
  });

  it("bỏ phần tử trong [inert] / [hidden]", () => {
    body(
      `<div inert><i data-tour="date-strip" id="x"></i></div><section hidden><i data-tour="date-strip"></i></section>`,
    );
    expect(findTarget("date-strip")).toBeNull();
    expect(isVisibleElement(document.getElementById("x")!)).toBe(false);
  });

  it("dùng alt khi phần tử chính đang ẩn (QT-3)", () => {
    body(`
      <div data-tour="kanban-filters" data-test-hidden></div>
      <button data-tour="kanban-filter-button" id="btn">Lọc</button>`);
    const result = resolveTarget({ target: "kanban-filters", alt: "kanban-filter-button" });
    expect(result?.element.id).toBe("btn");
    expect(result?.viaAlt).toBe(true);
  });

  it("chính có thì không dùng alt; không đích thì null", () => {
    body(`<div data-tour="kanban-filters" id="main"></div>`);
    expect(resolveTarget({ target: "kanban-filters", alt: "kanban-filter-button" })?.viaAlt).toBe(
      false,
    );
    expect(resolveTarget({ target: null })).toBeNull();
  });

  it("data-tour-state empty / error trong main → coi là không có (BR-10)", () => {
    body(`<main><div data-tour-state="empty"></div></main>`);
    expect(hasEmptyOrErrorState()).toBe(true);
    body(`<main><div data-tour-state="error"></div></main>`);
    expect(hasEmptyOrErrorState()).toBe(true);
    body(`<main><div></div></main>`);
    expect(hasEmptyOrErrorState()).toBe(false);
  });

  it("openDialogs bỏ qua lớp hướng dẫn", () => {
    body(`
      <div role="dialog" data-state="open" id="real"></div>
      <div data-tour-layer><div role="dialog" data-state="open"></div></div>
      <div role="dialog" data-state="closed"></div>`);
    expect(openDialogs().map((d) => d.id)).toEqual(["real"]);
  });
});

describe("waitForTarget (AC-05.1, AC-05.2)", () => {
  it("thấy ngay → found", async () => {
    body(`<div data-tour="date-strip"></div>`);
    const result = await waitForTarget(
      { target: "date-strip" },
      { signal: new AbortController().signal },
    );
    expect(result.kind).toBe("found");
  });

  it("đang tải: chờ MutationObserver rồi thấy", async () => {
    body(`<main><div role="status">skeleton</div></main>`);
    const promise = waitForTarget(
      { target: "date-strip" },
      { signal: new AbortController().signal },
    );
    setTimeout(() => {
      document.querySelector("main")!.innerHTML = `<div data-tour="date-strip"></div>`;
    }, 20);
    expect((await promise).kind).toBe("found");
  });

  it("hết 5 giây → missing (hẹn giờ giả)", async () => {
    vi.useFakeTimers();
    body(`<main></main>`);
    const promise = waitForTarget(
      { target: "date-strip" },
      { signal: new AbortController().signal },
    );
    await vi.advanceTimersByTimeAsync(4999);
    let settled = false;
    void promise.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect((await promise).kind).toBe("missing");
  });

  it("trang rỗng / lỗi → missing NGAY, không chờ 5 giây", async () => {
    body(`<main><p data-tour-state="empty">Chưa có</p></main>`);
    const started = Date.now();
    const result = await waitForTarget(
      { target: "my-task-group" },
      { signal: new AbortController().signal },
    );
    expect(result.kind).toBe("missing");
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("bước trong hộp thoại: chưa có hộp thoại → missing sau thời gian ân hạn (không chờ 5 giây)", async () => {
    body(`<main></main>`);
    const started = Date.now();
    const result = await waitForTarget(
      { target: "checkin-qr-image", inDialog: true },
      { signal: new AbortController().signal, graceMs: 30 },
    );
    expect(result.kind).toBe("missing");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("bước trong hộp thoại: hộp thoại đã mở, đích tới sau → vẫn chờ rồi thấy", async () => {
    body(`<div role="dialog" data-state="open" id="d"></div>`);
    const promise = waitForTarget(
      { target: "checkin-qr-image", inDialog: true },
      { signal: new AbortController().signal, graceMs: 20 },
    );
    setTimeout(() => {
      document.getElementById("d")!.innerHTML = `<img data-tour="checkin-qr-image" alt="">`;
    }, 80);
    expect((await promise).kind).toBe("found");
  });

  it("huỷ bằng AbortSignal → aborted, gỡ observer", async () => {
    body(`<main></main>`);
    const controller = new AbortController();
    const promise = waitForTarget({ target: "date-strip" }, { signal: controller.signal });
    controller.abort();
    expect((await promise).kind).toBe("aborted");
    expect(
      (await waitForTarget({ target: "date-strip" }, { signal: controller.signal })).kind,
    ).toBe("aborted");
  });
});
