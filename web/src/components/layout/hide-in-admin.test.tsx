// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HideInAdmin } from "./hide-in-admin";

// wave2 điểm 9: chân trang của khách không hiện ở /admin/*, còn lại giữ nguyên.

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

afterEach(cleanup);

const ui = (
  <HideInAdmin>
    <footer>Chân trang</footer>
  </HideInAdmin>
);

describe("HideInAdmin", () => {
  it.each(["/admin", "/admin/tasks", "/admin/venues/12"])("%s: không có chân trang", (path) => {
    pathname.value = path;
    render(ui);
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });

  it.each(["/", "/venues", "/account/bookings", "/staff", "/chinh-sach-bao-mat"])(
    "%s: giữ chân trang",
    (path) => {
      pathname.value = path;
      render(ui);
      expect(screen.getByRole("contentinfo")).toBeTruthy();
    },
  );

  it("HTML server khớp HTML client (không lệch hydrate)", () => {
    pathname.value = "/admin";
    expect(renderToString(ui)).toBe("");
    pathname.value = "/venues";
    expect(renderToString(ui)).toContain("Chân trang");
  });
});
