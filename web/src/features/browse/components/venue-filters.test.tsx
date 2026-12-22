// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VenueFilters } from "./venue-filters";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

// tet-nang-cao TC-1706 (đã đổi theo design "Lệch so với thiết kế khi code PR A"): bốn góc bộ lọc vẽ bằng
// một border-image trên `filters::before`, nên KHÔNG có phần tử DOM trang trí nào thêm vào bộ lọc.
describe("tet-nang-cao góc bộ lọc (TC-1706)", () => {
  it("khung lọc có móc `filters`; không có span tet-loc-goc trong DOM", () => {
    const { container } = render(<VenueFilters search={{ page: 1 }} sports={[]} />);
    expect(container.querySelectorAll('[data-season-slot="filters"]')).toHaveLength(1);
    expect(container.querySelector('[data-season-deco="tet-loc-goc"]')).toBeNull();
  });
});
