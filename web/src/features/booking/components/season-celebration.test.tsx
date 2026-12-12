// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRecurringView } from "../test-fixtures";
import type { Booking } from "../types";
import { BookingSuccess } from "./booking-success";
import { RecurringSuccess } from "./recurring-success";

// noel-nang-cao TC-539..543: hoạt cảnh mở quà (data-gift-play) quyết định bằng cùng điều kiện với confetti.

// Đếm số lần chunk confetti được nạp (factory chạy đúng một lần, lúc `import()` đầu tiên)
const loaded = vi.hoisted(() => ({ count: 0 }));
vi.mock("./season-confetti", () => {
  loaded.count += 1;
  return { default: () => null, CONFETTI_DURATION_MS: 3500, CONFETTI_FALLBACK_MS: 4000 };
});

const html = document.documentElement;
let reduced = false;

const booking: Booking = {
  id: 201,
  courtId: 1,
  startAt: "2026-12-24T11:00:00.000Z",
  endAt: "2026-12-24T12:00:00.000Z",
  totalPrice: "300000",
  status: "CONFIRMED",
  court: { id: 1, name: "Sân 1", sport: { id: 1, name: "Bóng đá mini" } },
  venue: { id: 1, slug: "san-a", name: "Sân A", address: "1 Đường A" },
};

const keys = () => Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:"));
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const section = (c: HTMLElement) => c.querySelector("section")!;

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
});

const scope = (s: string) => {
  html.setAttribute("data-season", "noel");
  html.setAttribute("data-season-scope", s);
};
const view = (already = false) =>
  render(<BookingSuccess booking={booking} already={already} onBookMore={() => undefined} />);

describe("noel-nang-cao hoạt cảnh mở quà", () => {
  it("TC-540: mức site, giảm chuyển động, already → không play, không ghi khoá", async () => {
    scope("site");
    let r = view();
    await settle();
    expect(section(r.container).hasAttribute("data-gift-play")).toBe(false);
    cleanup();
    scope("site_fx");
    reduced = true;
    r = view();
    await settle();
    expect(section(r.container).hasAttribute("data-gift-play")).toBe(false);
    cleanup();
    reduced = false;
    r = view(true);
    await settle();
    expect(section(r.container).hasAttribute("data-gift-play")).toBe(false);
    expect(keys()).toHaveLength(0);
    expect(loaded.count, "chunk confetti không được nạp ở nhánh không chạy").toBe(0);
  });

  it("TC-539/543: SITE_FX, không giảm chuyển động → data-gift-play, hộp + nắp aria-hidden, vé gift-ticket", async () => {
    scope("site_fx");
    const { container } = view();
    await settle();
    expect(section(container).hasAttribute("data-gift-play")).toBe(true);
    for (const deco of ["gift-box", "gift-lid"]) {
      const el = container.querySelector(`[data-season-deco="${deco}"]`)!;
      expect(el.getAttribute("aria-hidden")).toBe("true");
      expect(el.textContent).toBe("");
    }
    expect(container.querySelector('dl[data-season-slot="gift-ticket"]')).toBeTruthy();
    expect(keys()).toHaveLength(1);
    expect(loaded.count).toBe(1);
  });

  it("TC-541: StrictMode mount hai lần vẫn play và chỉ một khoá", async () => {
    scope("site_fx");
    const { container } = render(
      <StrictMode>
        <BookingSuccess booking={booking} already={false} onBookMore={() => undefined} />
      </StrictMode>,
    );
    await settle();
    expect(section(container).hasAttribute("data-gift-play")).toBe(true);
    expect(keys()).toHaveLength(1);
  });

  it("TC-542: khoá đã có (tải lại) → không play lần nữa", async () => {
    scope("site_fx");
    view();
    await settle();
    cleanup();
    const { container } = view();
    await settle();
    expect(section(container).hasAttribute("data-gift-play")).toBe(false);
  });

  it("TC-543: đơn định kỳ cũng có hộp quà + vé", async () => {
    scope("site_fx");
    const { container } = render(
      <RecurringSuccess
        recurring={makeRecurringView()}
        already={false}
        onBookMore={() => undefined}
      />,
    );
    await settle();
    expect(section(container).hasAttribute("data-gift-play")).toBe(true);
    expect(container.querySelector('[data-season-deco="gift-box"]')).toBeTruthy();
    expect(container.querySelector('[data-season-slot="gift-ticket"]')).toBeTruthy();
  });
});
