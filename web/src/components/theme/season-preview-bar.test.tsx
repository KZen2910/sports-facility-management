// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SEASON_PREVIEW_KEY } from "@/lib/season-init";
import { SeasonPreviewBar } from "./season-preview-bar";
import { startPreview } from "./season-runtime";

const html = document.documentElement;
beforeEach(() => {
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  sessionStorage.clear();
});
afterEach(cleanup);

describe("SeasonPreviewBar (TC-404)", () => {
  it("không render khi không xem trước", () => {
    const { container } = render(<SeasonPreviewBar />);
    expect(container.firstChild).toBeNull();
  });

  it("hiện thanh aria-live; 'Tắt xem trước' gỡ xem trước không tải lại trang", async () => {
    render(<SeasonPreviewBar />);
    await act(async () => startPreview("noel", "SITE_FX"));
    const bar = screen.getByRole("status");
    expect(bar.getAttribute("aria-live")).toBe("polite");
    expect(bar.textContent).toContain("Đang xem trước chủ đề Noel");
    await act(
      async () => void fireEvent.click(screen.getByRole("button", { name: "Tắt xem trước" })),
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(sessionStorage.getItem(SEASON_PREVIEW_KEY)).toBeNull();
  });
});
