// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("./season-snow", () => ({
  default: (props: { kind?: string; home?: boolean }) => (
    <div data-testid="fall" data-kind={props.kind} data-home={String(Boolean(props.home))} />
  ),
}));
vi.mock("./season-runtime", async (orig) => ({
  ...(await orig<typeof import("./season-runtime")>()),
  applySeason: vi.fn(),
}));
vi.mock("./use-theme", async (orig) => ({
  ...(await orig<typeof import("./use-theme")>()),
  reapplyStoredTheme: vi.fn(),
}));

import { SeasonEffects } from "./season-effects";

const html = document.documentElement;
let reduced = false;

function setTet(attrs: { scope: string; dark: boolean }) {
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  html.classList.toggle("dark", attrs.dark);
  html.setAttribute("data-season", "tet");
  html.setAttribute("data-season-scope", attrs.scope);
}

beforeEach(() => {
  state.pathname = "/";
  reduced = false;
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

describe("SeasonEffects - cánh hoa rơi của Tết (BR-09, TC-1586)", () => {
  it("Tối + SITE_FX + khu khách: có cánh hoa (home = true ở /)", async () => {
    setTet({ scope: "site_fx", dark: true });
    const { findByTestId } = render(<SeasonEffects />);
    const fall = await findByTestId("fall");
    expect(fall.getAttribute("data-kind")).toBe("petal");
    expect(fall.getAttribute("data-home")).toBe("true");
  });

  it("không có ở Sáng, mức SITE / TOGGLE, giảm chuyển động, /account/*, /admin, /staff", () => {
    const cases: [string, { scope: string; dark: boolean }, string, boolean][] = [
      ["sáng", { scope: "site_fx", dark: false }, "/", false],
      ["site", { scope: "site", dark: true }, "/", false],
      ["toggle", { scope: "toggle", dark: true }, "/", false],
      ["giảm chuyển động", { scope: "site_fx", dark: true }, "/", true],
      ["account", { scope: "site_fx", dark: true }, "/account/bookings", false],
      ["admin", { scope: "site_fx", dark: true }, "/admin", false],
      ["staff", { scope: "site_fx", dark: true }, "/staff", false],
    ];
    for (const [name, attrs, path, red] of cases) {
      state.pathname = path;
      reduced = red;
      setTet(attrs);
      const { container, unmount } = render(<SeasonEffects />);
      expect(container.querySelectorAll('[data-testid="fall"]').length, name).toBe(0);
      unmount();
    }
  });
});
