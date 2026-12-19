// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Loading from "./loading";

afterEach(cleanup);

describe("TC-1649 màn đang tải /account", () => {
  it("có phần tử trang trí tet-loading ẩn khỏi trình đọc, chữ trạng thái thật còn nguyên", () => {
    const { container, getByText } = render(<Loading />);
    const deco = container.querySelector("[data-season-deco='tet-loading']");
    expect(deco?.getAttribute("aria-hidden")).toBe("true");
    expect(deco?.childElementCount).toBe(0);
    expect(getByText("Đang tải hồ sơ")).toBeTruthy();
  });
});
