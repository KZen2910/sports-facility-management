// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { BALL_SPORTS } from "@/lib/ball-sport";
import { SportBall } from "./sport-ball";

afterEach(cleanup);

describe("SportBall", () => {
  it.each(BALL_SPORTS)("%s: SVG trang trí, aria-hidden, không nhận focus", (sport) => {
    const { container } = render(<SportBall sport={sport} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("focusable")).toBe("false");
    expect(svg?.getAttribute("data-sport")).toBe(sport);
    expect(svg?.querySelectorAll("title, text").length).toBe(0);
  });

  it("ba môn vẽ ba hình khác nhau (bóng đá có mảng ngũ giác, pickleball có lỗ, cầu lông có đế)", () => {
    const html = Object.fromEntries(
      BALL_SPORTS.map((sport) => [sport, renderToString(<SportBall sport={sport} />)]),
    );
    expect(html.football).toContain("data-patch");
    expect(html.pickleball).toContain("data-holes");
    expect(html.badminton).not.toContain("data-holes");
    expect(new Set(Object.values(html)).size).toBe(3);
  });
});
