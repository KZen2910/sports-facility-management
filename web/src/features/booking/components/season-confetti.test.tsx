// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRecurringView } from "../test-fixtures";
import type { Booking } from "../types";
import { BookingSuccess } from "./booking-success";
import { RecurringSuccess } from "./recurring-success";
import SeasonConfetti, { CONFETTI_DURATION_MS, CONFETTI_FALLBACK_MS } from "./season-confetti";

const html = document.documentElement;
let reduced = false;

const booking = (id = 101): Booking => ({
  id,
  courtId: 1,
  startAt: "2026-12-24T11:00:00.000Z",
  endAt: "2026-12-24T12:00:00.000Z",
  totalPrice: "300000",
  status: "CONFIRMED",
  court: { id: 1, name: "Sân 1", sport: { id: 1, name: "Bóng đá mini" } },
  venue: { id: 1, slug: "san-a", name: "Sân A", address: "1 Đường A" },
});

const keys = () => Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:"));
const confetti = () => document.querySelectorAll("[data-season-confetti]").length;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

beforeEach(() => {
  reduced = false;
  sessionStorage.clear();
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") ? reduced : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const fx = () => {
  html.setAttribute("data-season", "noel");
  html.setAttribute("data-season-scope", "site_fx");
};
const renderOnce = (id = 101, already = false) =>
  render(<BookingSuccess booking={booking(id)} already={already} onBookMore={() => undefined} />);

describe("confetti đặt sân thành công", () => {
  it("TC-391/392/390/455 không bắn và KHÔNG ghi khoá: ngoài mùa, mức site, giảm chuyển động, already", async () => {
    renderOnce(); // ngoài mùa
    await settle();
    cleanup();
    html.setAttribute("data-season", "noel");
    html.setAttribute("data-season-scope", "site");
    renderOnce();
    await settle();
    cleanup();
    fx();
    reduced = true;
    renderOnce();
    await settle();
    cleanup();
    reduced = false;
    renderOnce(101, true);
    render(
      <RecurringSuccess recurring={makeRecurringView()} already onBookMore={() => undefined} />,
    );
    await settle();
    expect(confetti()).toBe(0);
    expect(keys()).toEqual([]);
  });

  it("TC-386/455 đủ điều kiện (đủ ở lần mount sau): bắn 1 lần, ghi khoá theo đơn; mount lại không bắn", async () => {
    fx();
    renderOnce(101);
    await settle();
    expect(confetti()).toBe(1);
    expect(keys()).toEqual(["sfc-confetti:booking:101"]);
    cleanup();
    renderOnce(101); // F5 / quay lại (TC-389)
    await settle();
    expect(confetti()).toBe(0);
    renderOnce(102); // đơn khác
    await settle();
    expect(confetti()).toBe(1);
    expect(keys().sort()).toEqual(["sfc-confetti:booking:101", "sfc-confetti:booking:102"]);
  });

  it("TC-387/456 chuỗi định kỳ: 1 lần cho cả chuỗi, khoá series:<id>", async () => {
    fx();
    const recurring = makeRecurringView(8);
    render(<RecurringSuccess recurring={recurring} already={false} onBookMore={() => undefined} />);
    await settle();
    expect(confetti()).toBe(1);
    expect(keys()).toEqual([`sfc-confetti:series:${recurring.id}`]);
  });

  it("TC-388 StrictMode (mount hai lần) và re-render chỉ bắn một lần", async () => {
    fx();
    const view = render(
      <StrictMode>
        <BookingSuccess booking={booking(201)} already={false} onBookMore={() => undefined} />
      </StrictMode>,
    );
    view.rerender(
      <StrictMode>
        <BookingSuccess booking={booking(201)} already={false} onBookMore={() => undefined} />
      </StrictMode>,
    );
    await settle();
    expect(confetti()).toBe(1);
  });

  it("storage ném lỗi → không bắn", async () => {
    fx();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    renderOnce(301);
    await settle();
    expect(confetti()).toBe(0);
  });
});

describe("SeasonConfetti (TC-394)", () => {
  it("32 mảnh, aria-hidden, pointer-events none, còn ở 3 giây, gỡ sau ≤ 4 giây", () => {
    vi.useFakeTimers();
    const { container } = render(<SeasonConfetti />);
    const layer = container.querySelector("[data-season-confetti]") as HTMLElement;
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.className).toContain("pointer-events-none");
    expect(layer.children).toHaveLength(32);
    expect(CONFETTI_DURATION_MS).toBe(3500);
    expect(CONFETTI_FALLBACK_MS).toBe(4000);
    act(() => void vi.advanceTimersByTime(3000));
    expect(container.querySelector("[data-season-confetti]")).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(container.querySelector("[data-season-confetti]")).toBeNull();
    act(() => void vi.advanceTimersByTime(5000));
    expect(container.querySelector("[data-season-confetti]")).toBeNull();
    vi.useRealTimers();
  });

  it("gỡ khi mảnh cuối kết thúc animation", () => {
    const { container } = render(<SeasonConfetti />);
    const layer = container.querySelector("[data-season-confetti]") as HTMLElement;
    act(() => {
      layer.lastElementChild!.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(container.querySelector("[data-season-confetti]")).toBeNull();
  });
});
