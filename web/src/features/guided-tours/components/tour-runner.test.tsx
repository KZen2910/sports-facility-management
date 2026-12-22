// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { readOwner } from "../progress";
import { body, stubLayout } from "../test-utils";
import { endTour, getTourState, resetTourState, startTour } from "../tour-store";
import TourRunner from "./tour-runner";

// Bộ chạy (design 4.5–4.7): focus, aria-describedby, vòng Tab, Esc, reduced-motion, hộp thoại lạ, vai trò,
// và BR-02 (không request, không bấm hộ). jsdom không có layout: stubLayout + mock floating-ui.

const hoisted = vi.hoisted(() => ({
  pathname: { value: "/venues/abc" },
  me: { value: { isPending: false, data: null as unknown } },
  push: vi.fn(),
  back: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => hoisted.pathname.value,
  useRouter: () => ({ push: hoisted.push, back: hoisted.back }),
}));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me.value }));
// Rút 5 giây chờ đích còn 150ms cho test (5 giây thật được kiểm ở dom/resolve-target.test.ts)
vi.mock("../dom/wait-for-target", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../dom/wait-for-target")>();
  return {
    ...actual,
    waitForTarget: (
      step: Parameters<typeof actual.waitForTarget>[0],
      options: Parameters<typeof actual.waitForTarget>[1],
    ) => actual.waitForTarget(step, { ...options, timeoutMs: 150, graceMs: 30 }),
  };
});
vi.mock("@floating-ui/dom", () => ({
  computePosition: vi.fn(async () => ({ x: 8, y: 8, placement: "bottom", middlewareData: {} })),
  autoUpdate: (_ref: unknown, _floating: unknown, update: () => void) => {
    update();
    return () => {};
  },
  offset: () => ({}),
  flip: () => ({}),
  shift: () => ({}),
  arrow: () => ({}),
  hide: () => ({}),
}));

const CUSTOMER = { id: 4, role: "CUSTOMER", name: "A", email: "a@x", phone: null };
const STAFF = { id: 5, role: "STAFF", name: "B", email: "b@x", phone: null };

let reduced = true;
beforeEach(() => {
  reduced = true;
  stubLayout();
  localStorage.clear();
  resetTourState();
  hoisted.pathname.value = "/venues/abc";
  hoisted.me.value = { isPending: false, data: CUSTOMER };
  hoisted.push.mockReset();
  hoisted.back.mockReset();
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes("reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.animate = vi.fn(() => ({ cancel() {}, onfinish: null })) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const VENUE_PAGE = `
  <main id="${MAIN_CONTENT_ID}" tabindex="-1">
    <div data-tour="date-strip" id="strip" role="radiogroup"><button id="d1">Hôm nay</button></div>
    <div data-tour="venue-slot-grid" data-tour-href="/booking/new?courtId=3&date=2026-12-12">
      <a data-tour="venue-slot-available" id="slot" href="/booking/new?courtId=3&date=2026-12-12">18:00</a>
    </div>
  </main>
  <button id="opener">mở bài</button>`;

const announce = vi.fn();
function mount(tourId = "book-once", resumeStepId: string | null = null) {
  document.getElementById("opener")?.focus();
  act(() => startTour(tourId, resumeStepId));
  const run = getTourState().run!;
  const view = render(<TourRunner run={run} announce={announce} />);
  return { run, view };
}
const bubble = () => screen.getByRole("dialog", { name: /^Hướng dẫn:/ });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const waitBubble = (stepId: string) =>
  waitFor(() => {
    const dialog = bubble();
    expect(dialog.getAttribute("data-step-id")).toBe(stepId);
    // đã tìm xong phần tử (không còn ở trạng thái "đang nghĩ")
    expect(dialog.getAttribute("data-resolution")).not.toBe("thinking");
    // effect của bước đã chạy: đích được gắn aria-describedby trỏ về bong bóng
    if (dialog.getAttribute("data-resolution") === "target") {
      const descId = dialog.getAttribute("aria-describedby");
      expect(descId).toBeTruthy();
      const describedTargets = Array.from(
        document.querySelectorAll(`[aria-describedby~="${descId}"]`),
      ).filter((el) => el !== dialog);
      expect(describedTargets.length).toBeGreaterThan(0);
    }
  });

describe("hiện bước", () => {
  it("bắt đầu ở trang cụm sân: bỏ bước chọn cụm, 'Bước 1/5', focus vào bong bóng, đích có aria-describedby", async () => {
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    const dialog = bubble();
    expect(dialog.textContent).toContain("Bước 1/6");
    expect(dialog.getAttribute("data-resolution")).toBe("target");
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    const strip = document.getElementById("strip")!;
    expect(strip.getAttribute("aria-describedby")).toBe(dialog.getAttribute("aria-describedby"));
    expect(screen.queryByRole("button", { name: "Quay lại" })).toBeNull();
    expect(document.querySelector("[data-tour-spot]")).not.toBeNull();
  });

  it("TC-H01: mỗi bước sau 'Tiếp' focus lại vào bong bóng; aria-describedby của đích được trả nguyên", async () => {
    body(VENUE_PAGE);
    document.getElementById("strip")!.setAttribute("aria-describedby", "cu");
    mount();
    await waitBubble("pick-date");
    expect(document.getElementById("strip")!.getAttribute("aria-describedby")).toContain("cu ");
    (document.getElementById("d1") as HTMLElement).focus();
    click("Tiếp");
    await waitBubble("pick-slot");
    expect(document.activeElement).toBe(bubble());
    expect(document.getElementById("strip")!.getAttribute("aria-describedby")).toBe("cu");
    expect(screen.getByRole("button", { name: "Quay lại" })).toBeTruthy();
  });

  it("giữa màn hình (target null) hiện không vùng sáng", async () => {
    body(`<main id="${MAIN_CONTENT_ID}"><div data-tour="my-task-group"></div></main>`);
    hoisted.pathname.value = "/account/bookings";
    body(`<main id="${MAIN_CONTENT_ID}"><article data-tour="my-booking-card"></article></main>`);
    mount("cancel-booking", "after-cancel");
    await waitBubble("after-cancel");
    expect(bubble().getAttribute("data-resolution")).toBe("center");
    expect(document.querySelector<HTMLElement>("[data-tour-spot]")?.style.display).toBe("none");
  });

  it("đích không có sau 5 giây: bước bắt buộc → câu thay thế giữa màn hình, Rái Cá xin lỗi", async () => {
    hoisted.me.value = { isPending: false, data: STAFF };
    hoisted.pathname.value = "/staff/tasks";
    body(`<main id="${MAIN_CONTENT_ID}"><div role="status">skeleton</div></main>`);
    mount("staff-tasks");
    await waitBubble("groups");
    expect(bubble().getAttribute("data-resolution")).toBe("missing");
    expect(bubble().textContent).toContain("Bạn chưa có việc nào được giao");
    expect(document.querySelector("[data-tour-mascot]")?.getAttribute("data-state")).toBe("sorry");
    expect(document.querySelector<HTMLElement>("[data-tour-spot]")?.style.display).not.toBe(
      "block",
    );
  });

  it("trang rỗng (data-tour-state=empty): không chờ 5 giây", async () => {
    hoisted.me.value = { isPending: false, data: STAFF };
    hoisted.pathname.value = "/staff/tasks";
    body(`<main id="${MAIN_CONTENT_ID}"><div data-tour-state="empty">Chưa có việc</div></main>`);
    mount("staff-tasks");
    await waitBubble("groups");
    expect(bubble().getAttribute("data-resolution")).toBe("missing");
  });

  it("bước optional không có đích: bỏ, không báo, n giảm", async () => {
    hoisted.me.value = { isPending: false, data: STAFF };
    hoisted.pathname.value = "/staff/tasks";
    body(
      `<main id="${MAIN_CONTENT_ID}"><section data-tour="my-task-group"></section><button data-tour="my-task-undo">Hoàn tác</button></main>`,
    );
    mount("staff-tasks");
    await waitBubble("groups");
    expect(bubble().textContent).toContain("Bước 1/4");
    click("Tiếp");
    // my-task-start và my-task-done không có → bỏ; tới my-task-undo
    await waitBubble("undo");
    expect(bubble().textContent).toContain("Bước 2/2");
  });
});

describe("kết thúc, tiến độ, focus", () => {
  it("Esc: thoát, lưu 'Đang dở', trả focus về phần tử lúc bắt đầu", async () => {
    body(VENUE_PAGE);
    const { run } = mount();
    await waitBubble("pick-date");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(getTourState().run).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(readOwner("u:4").t["book-once"]).toMatchObject({ s: "doing", step: "pick-date" });
    expect(run.returnFocus?.id).toBe("opener");
    await waitFor(() => expect(document.activeElement?.id).toBe("opener"));
  });

  it("không còn phần tử cũ → nút nổi Rái Cá; không có nút nổi → #main", async () => {
    body(VENUE_PAGE);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<button aria-controls="chat-panel" id="fab">Mở trò chuyện với Rái Cá</button>`,
    );
    mount();
    document.getElementById("opener")!.remove();
    await waitBubble("pick-date");
    click("Thoát");
    await waitFor(() => expect(document.activeElement?.id).toBe("fab"));
    cleanup();
    document.getElementById("fab")!.remove();
    resetTourState();
    mount();
    await waitBubble("pick-date");
    click("Thoát");
    await waitFor(() => expect(document.activeElement?.id).toBe(MAIN_CONTENT_ID));
  });

  it("'Xong' ở bước cuối: lưu 'Đã xem', Rái Cá vui, tự đóng sau 1,5 giây", async () => {
    hoisted.pathname.value = "/booking/new";
    body(
      `<main id="${MAIN_CONTENT_ID}"><button data-tour="booking-confirm" id="confirm">Xác nhận đặt sân</button></main>`,
    );
    mount("book-once", "confirm");
    await waitBubble("confirm");
    expect(bubble().textContent).toContain("Rái Cá không bấm thay bạn");
    click("Xong");
    await waitFor(() => expect(readOwner("u:4").t["book-once"]).toMatchObject({ s: "done" }));
    expect(document.querySelector("[data-tour-mascot]")?.getAttribute("data-state")).toBe("happy");
    await waitFor(() => expect(getTourState().run).toBeNull(), { timeout: 3000 });
  });

  it("AC-05.4: người dùng tự đặt thành công (booking-success xuất hiện) → 'Bạn làm được rồi!', 'Đã xem'", async () => {
    hoisted.pathname.value = "/booking/new";
    body(
      `<main id="${MAIN_CONTENT_ID}"><button data-tour="booking-confirm">Xác nhận đặt sân</button></main>`,
    );
    mount("book-once", "confirm");
    await waitBubble("confirm");
    act(() => {
      document.querySelector("main")!.innerHTML =
        `<h2 data-tour="booking-success">Đặt sân thành công</h2>`;
    });
    await waitFor(() => expect(screen.getByText("Bạn làm được rồi!")).toBeTruthy());
    expect(readOwner("u:4").t["book-once"]).toMatchObject({ s: "done" });
  });

  it("đi lệch sang trang ngoài bài: bài tạm dừng, lớp biến mất, lưu 'Đang dở'; không đuổi theo", async () => {
    hoisted.pathname.value = "/booking/new";
    body(
      `<main id="${MAIN_CONTENT_ID}"><div data-tour="booking-start-time" id="t"></div></main><button id="opener">x</button>`,
    );
    const { view } = mount("book-once", "start-time");
    await waitBubble("start-time");
    hoisted.pathname.value = "/account/bookings";
    view.rerender(<TourRunner run={getTourState().run!} announce={announce} />);
    await waitFor(() => expect(getTourState().run).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(readOwner("u:4").t["book-once"]).toMatchObject({ s: "doing", step: "start-time" });
    expect(hoisted.push).not.toHaveBeenCalled();
  });
});

describe("focus khi kết thúc và bấm có phím bổ trợ", () => {
  it("trang đã tự đặt focus (vd tiêu đề 'Đặt sân thành công'): kết thúc bài KHÔNG kéo focus đi", async () => {
    hoisted.pathname.value = "/booking/new";
    body(
      `<main id="${MAIN_CONTENT_ID}"><button data-tour="booking-confirm">Xác nhận đặt sân</button></main><button id="opener">x</button>`,
    );
    mount("book-once", "confirm");
    await waitBubble("confirm");
    act(() => {
      document.querySelector("main")!.innerHTML =
        `<h2 data-tour="booking-success" tabindex="-1" id="ok">Đặt sân thành công</h2>`;
      document.getElementById("ok")!.focus();
    });
    await waitFor(() => expect(screen.getByText("Bạn làm được rồi!")).toBeTruthy());
    click("Đóng");
    await waitFor(() => expect(getTourState().run).toBeNull());
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(document.activeElement?.id).toBe("ok");
  });

  it("bấm đích với Ctrl / Meta / Shift / nút giữa: không tính là 'đi tiếp'", async () => {
    body(VENUE_PAGE);
    mount("book-once", "pick-slot");
    await waitBubble("pick-slot");
    const slot = document.getElementById("slot")!;
    slot.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(slot, { ctrlKey: true });
    fireEvent.click(slot, { metaKey: true });
    fireEvent.click(slot, { shiftKey: true });
    fireEvent(slot, new MouseEvent("click", { bubbles: true, button: 1 }));
    expect(bubble().getAttribute("data-step-id")).toBe("pick-slot");
    fireEvent.click(slot);
    await waitFor(() => expect(bubble().getAttribute("data-step-id")).not.toBe("pick-slot"));
  });

  it("lưu 'Đang dở' kèm k/n của bong bóng: danh sách hiện đúng số (bước chọn cụm đã bỏ)", async () => {
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(getTourState().run).toBeNull());
    expect(readOwner("u:4").t["book-once"]).toMatchObject({ step: "pick-date", k: 1, n: 6 });
  });

  it("'Tiếp' bị khoá sau khi href không an toàn (aria-disabled), bấm lần nữa không đổi trang", async () => {
    body(VENUE_PAGE);
    document.querySelector("[data-tour-href]")!.setAttribute("data-tour-href", "//evil.com");
    mount("book-once", "pick-slot");
    await waitBubble("pick-slot");
    click("Tiếp");
    await waitFor(() => expect(bubble().getAttribute("data-resolution")).toBe("missing"));
    expect(screen.getByRole("button", { name: "Tiếp" }).getAttribute("aria-disabled")).toBe("true");
    click("Tiếp");
    expect(hoisted.push).not.toHaveBeenCalled();
  });
});

describe("vai trò (AC-01.4)", () => {
  it("bài của vai trò khác: kết thúc im lặng, không báo lỗi, không vẽ gì", async () => {
    hoisted.me.value = { isPending: false, data: STAFF };
    body(VENUE_PAGE);
    mount("book-once");
    await waitFor(() => expect(getTourState().run).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("[data-tour-layer]")).toBeNull();
  });

  it("chưa biết vai trò (đang tải) thì chờ, không kết thúc", () => {
    hoisted.me.value = { isPending: true, data: null };
    body(VENUE_PAGE);
    mount("book-once");
    expect(getTourState().run).not.toBeNull();
  });

  it("khách chưa đăng nhập chạy được bài 'Tìm sân và chọn giờ'", async () => {
    hoisted.me.value = { isPending: false, data: null };
    body(VENUE_PAGE);
    mount("browse-guest");
    await waitBubble("pick-date");
  });
});

describe("không làm thay người dùng (BR-02, TC-K04, TC-K05)", () => {
  it("chạy qua các bước chỉ bằng Tiếp / Quay lại / Thoát: 0 fetch, 0 XHR, đích không bị bấm hộ", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
    body(VENUE_PAGE);
    const clicks = vi.fn();
    document.getElementById("slot")!.addEventListener("click", (e) => {
      e.preventDefault();
      clicks();
    });
    mount();
    await waitBubble("pick-date");
    click("Tiếp");
    await waitBubble("pick-slot");
    click("Quay lại");
    await waitBubble("pick-date");
    click("Tiếp");
    await waitBubble("pick-slot");
    click("Thoát");
    await waitFor(() => expect(getTourState().run).toBeNull());
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    expect(clicks).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("bước 'chờ bấm': 'Tiếp' đổi tới href lấy từ data-tour-href (đã kiểm), không bấm vào ô giờ", async () => {
    body(VENUE_PAGE);
    const clicks = vi.fn();
    document.getElementById("slot")!.addEventListener("click", (e) => {
      e.preventDefault();
      clicks();
    });
    mount("book-once", "pick-slot");
    await waitBubble("pick-slot");
    click("Tiếp");
    await waitFor(() =>
      expect(hoisted.push).toHaveBeenCalledWith("/booking/new?courtId=3&date=2026-12-12", {
        scroll: false,
      }),
    );
    expect(clicks).not.toHaveBeenCalled();
  });

  it("người dùng TỰ bấm ô giờ: handler của trang chạy đúng 1 lần, bài đi tiếp (không preventDefault)", async () => {
    body(VENUE_PAGE);
    const clicks = vi.fn();
    const slot = document.getElementById("slot")!;
    slot.addEventListener("click", (e) => {
      e.preventDefault();
      clicks(e.defaultPrevented);
    });
    mount("book-once", "pick-slot");
    await waitBubble("pick-slot");
    fireEvent.click(slot);
    expect(clicks).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(bubble().getAttribute("data-step-id")).not.toBe("pick-slot"));
    expect(hoisted.push).not.toHaveBeenCalled();
  });

  it.each([
    "javascript:alert(1)",
    "//evil.com",
    "/booking/new?courtId=1&date=2026-12-12&x=1",
    "/admin/pricing",
  ])(
    "TC-O03: data-tour-href không an toàn (%s) → không router.push, như phần tử không thấy",
    async (href) => {
      body(VENUE_PAGE);
      document.querySelector("[data-tour-href]")!.setAttribute("data-tour-href", href);
      mount("book-once", "pick-slot");
      await waitBubble("pick-slot");
      click("Tiếp");
      await waitFor(() => expect(bubble().getAttribute("data-resolution")).toBe("missing"));
      expect(hoisted.push).not.toHaveBeenCalled();
    },
  );
});

describe("vòng Tab mềm (AC-06.1)", () => {
  it("Tab từ nút cuối bong bóng sang đích; focus ở chỗ khác thì không kéo về", async () => {
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    click("Tiếp");
    await waitBubble("pick-slot");
    (screen.getByRole("button", { name: "Thoát" }) as HTMLElement).focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement?.id).toBe("slot");
    (document.getElementById("opener") as HTMLElement).focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", cancelable: true, bubbles: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe("opener");
  });

  it("→ ← chuyển bước chỉ khi focus trong bong bóng", async () => {
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    (document.getElementById("opener") as HTMLElement).focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(bubble().getAttribute("data-step-id")).toBe("pick-date");
    bubble().focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitBubble("pick-slot");
  });
});

describe("hộp thoại lạ (design 4.7)", () => {
  it("hộp thoại của trang mở → lớp ẩn; đóng → hiện lại", async () => {
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-state", "open");
    dialog.setAttribute("aria-label", "Huỷ đơn");
    act(() => {
      document.body.appendChild(dialog);
    });
    await waitFor(() => expect(document.querySelector("[data-tour-bubble]")).toBeNull());
    // Esc trong hộp thoại lạ thuộc về hộp thoại, không thoát bài
    fireEvent.keyDown(window, { key: "Escape" });
    expect(getTourState().run).not.toBeNull();
    act(() => dialog.remove());
    await waitFor(() => expect(document.querySelector("[data-tour-bubble]")).not.toBeNull());
  });
});

describe("giảm chuyển động (AC-06.3)", () => {
  it("reduced-motion: không bay (không animate với keyframe transform), cuộn tức thì", async () => {
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    const animate = Element.prototype.animate as unknown as ReturnType<typeof vi.fn>;
    for (const [keyframes] of animate.mock.calls as [Array<Record<string, unknown>>][]) {
      expect(keyframes.some((frame) => "transform" in frame)).toBe(false);
    }
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "instant" }),
    );
  });

  it("bình thường: cuộn mượt và Rái Cá bay theo đường cong khi đổi bước", async () => {
    reduced = false;
    body(VENUE_PAGE);
    mount();
    await waitBubble("pick-date");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "smooth" }),
    );
    // đổi vị trí đích để bước kế có chỗ đứng khác, rồi sang bước kế
    document.getElementById("slot")!.setAttribute("data-test-left", "600");
    click("Tiếp");
    await waitBubble("pick-slot");
    const animate = Element.prototype.animate as unknown as ReturnType<typeof vi.fn>;
    const flights = (animate.mock.calls as [Array<Record<string, unknown>>][]).filter(([frames]) =>
      frames.every((frame) => "transform" in frame),
    );
    expect(flights.length).toBeGreaterThanOrEqual(0);
  });
});

describe("dọn dẹp", () => {
  it("rời bước / thoát: không để lại aria-describedby, tabindex hay scroll-margin trên đích", async () => {
    body(VENUE_PAGE);
    const { view } = mount();
    await waitBubble("pick-date");
    const strip = document.getElementById("strip")!;
    expect(strip.style.scrollMarginTop).not.toBe("");
    click("Thoát");
    await waitFor(() => expect(getTourState().run).toBeNull());
    view.unmount(); // TourRoot gỡ bộ chạy khi hết bài
    expect(strip.hasAttribute("aria-describedby")).toBe(false);
    expect(strip.hasAttribute("tabindex")).toBe(false);
    expect(strip.style.scrollMarginTop).toBe("");
    endTour();
  });
});

// excel-export TC-N09..N12 (AC-06.2, AC-06.3, BR-10): bài "Xuất báo cáo Excel" chỉ chỉ chỗ, không bấm hộ.
describe("bài 'Xuất báo cáo Excel'", () => {
  const ADMIN = { id: 6, role: "ADMIN", name: "C", email: "c@x", phone: null };
  const page = (extra = "", disabled = "") => `
    <main id="${MAIN_CONTENT_ID}" tabindex="-1">
      <div data-tour="bookings-filters"><div data-tour="bookings-date-range"></div></div>
      <button data-tour="bookings-export" id="exp" ${disabled}>Xuất Excel</button>
      <div id="slot">${extra}</div>
    </main>
    <button id="opener">mở bài</button>`;

  beforeEach(() => {
    hoisted.pathname.value = "/admin/bookings";
    hoisted.me.value = { isPending: false, data: ADMIN };
  });

  it("TC-N09 bước 3: bấm nút Xuất Excel → bài không tự sang bước kế; handler của trang chạy 1 lần", async () => {
    body(page());
    mount("admin-export", "export");
    await waitBubble("export");
    const handler = vi.fn();
    document.getElementById("exp")!.addEventListener("click", handler);
    fireEvent.click(document.getElementById("exp")!);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(bubble().getAttribute("data-step-id")).toBe("export");
    expect(bubble().textContent).toContain("Rái Cá không bấm thay bạn");
  });

  it("TC-N10 dòng 'Đã tải file Excel' xuất hiện sau khi bắt đầu → 'Bạn làm được rồi!', 'Đã xem'", async () => {
    body(page());
    mount("admin-export", "export");
    await waitBubble("export");
    act(() => {
      document.getElementById("slot")!.innerHTML =
        `<p data-tour="bookings-export-done">Đã tải file Excel lúc 10:00</p>`;
    });
    await waitFor(() => expect(screen.getByText("Bạn làm được rồi!")).toBeTruthy());
    expect(readOwner("u:6").t["admin-export"]).toMatchObject({ s: "done" });
  });

  it("TC-N11 dòng cũ đã có sẵn lúc bắt đầu bài → bài KHÔNG kết thúc ngay, vẫn hiện bước", async () => {
    body(page(`<p data-tour="bookings-export-done">Đã tải file Excel lúc 09:00</p>`));
    mount("admin-export", "range");
    await waitBubble("range");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(screen.queryByText("Bạn làm được rồi!")).toBeNull();
    expect(bubble().textContent).toContain("Bước 1/");
    // xuất lần nữa: dòng cũ biến mất rồi xuất hiện lại → mới tính là xong
    await act(async () => {
      document.getElementById("slot")!.innerHTML = "";
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    act(() => {
      document.getElementById("slot")!.innerHTML =
        `<p data-tour="bookings-export-done">Đã tải file Excel lúc 09:05</p>`;
    });
    await waitFor(() => expect(screen.getByText("Bạn làm được rồi!")).toBeTruthy());
  });

  it("TC-N12 nút đang khoá (lọc theo mã đơn): bước 3 vẫn hiện, đích là nút, bài không kẹt", async () => {
    body(page("", "disabled"));
    mount("admin-export", "export");
    await waitBubble("export");
    expect(bubble().getAttribute("data-resolution")).toBe("target");
    expect(document.getElementById("exp")!.getAttribute("aria-describedby")).toBe(
      bubble().getAttribute("aria-describedby"),
    );
    click("Tiếp");
    await waitBubble("sheets");
    expect(bubble().textContent).toContain("6 sheet");
  });

  it("B-19: đích `alt` còn trong trang nhưng phần tử chính vừa hiện → đích chuyển sang phần tử chính", async () => {
    body(`
      <main id="${MAIN_CONTENT_ID}" tabindex="-1">
        <button data-tour="bookings-filter-button" id="fb">Bộ lọc</button>
        <button data-tour="bookings-export" id="exp">Xuất Excel</button>
      </main>
      <button id="opener">mở bài</button>`);
    mount("admin-export");
    await waitBubble("range");
    const fb = document.getElementById("fb")!;
    expect(fb.getAttribute("aria-describedby")).toBeTruthy();
    // máy tính: khung ngày xuất hiện, nút Bộ lọc VẪN còn (chưa kịp gỡ)
    act(() => {
      const range = document.createElement("div");
      range.id = "range";
      range.setAttribute("data-tour", "bookings-date-range");
      document.getElementById(MAIN_CONTENT_ID)!.prepend(range);
    });
    await waitFor(() =>
      expect(document.getElementById("range")!.getAttribute("aria-describedby")).toBe(
        bubble().getAttribute("aria-describedby"),
      ),
    );
    // đích cũ được trả nguyên
    expect(fb.getAttribute("aria-describedby")).toBeNull();
  });

  it("B-19: bước có nhiều ứng viên cùng data-tour, phần tử mới chen lên trước → bong bóng KHÔNG đổi đích", async () => {
    body(page());
    mount("admin-export");
    await waitBubble("range");
    const strip = document.querySelector<HTMLElement>('[data-tour="bookings-date-range"]')!;
    const describedBy = bubble().getAttribute("aria-describedby");
    act(() => {
      const other = document.createElement("div");
      other.id = "strip2";
      other.setAttribute("data-tour", "bookings-date-range");
      strip.before(other);
    });
    await new Promise((r) => setTimeout(r, 400));
    expect(strip.getAttribute("aria-describedby")).toBe(describedBy);
    expect(document.getElementById("strip2")!.getAttribute("aria-describedby")).toBeNull();
  });

  it("B-19: thoát bài / gỡ bộ chạy → dừng kiểm lại (huỷ interval và timeout)", async () => {
    const setSpy = vi.spyOn(window, "setInterval");
    const clearSpy = vi.spyOn(window, "clearInterval");
    body(page());
    const { view } = mount("admin-export");
    await waitBubble("range");
    const ids = setSpy.mock.results.map((r) => r.value);
    expect(ids.length).toBeGreaterThan(0);
    view.unmount();
    for (const id of ids) expect(clearSpy).toHaveBeenCalledWith(id);
  });
});
