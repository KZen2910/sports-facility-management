// @vitest-environment jsdom
import axe from "axe-core";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { booking, emptyData, person, venue } from "./fixtures";
import { installDomStubs, okResponse, push, renderDialog } from "./test-utils";

// ux-power TC-174 (AC-01.6, BR-09): cấu trúc ARIA của combobox + listbox, vùng aria-live, tiêu đề ẩn,
// ô nhập có nhãn, 0 vi phạm axe-core (dự án chưa có vitest-axe nên gọi axe-core trực tiếp, cùng bộ luật).
// Tương phản màu (TC-175) jsdom không tính được: kiểm bằng Storybook addon-a11y (stories cùng thư mục).

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => {
  installDomStubs();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      okResponse(
        emptyData({
          bookings: { items: [booking()], hasMore: false },
          customers: { items: [person({ masked: true, phone: "09******67" })], hasMore: true },
          venues: { items: [venue({ isActive: false })], hasMore: false },
        }),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openWithResults() {
  renderDialog();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "an" } });
  await screen.findByRole("option", { name: /#000123/ });
}

describe("a11y của khung Tìm nhanh", () => {
  it("dialog có tên, mô tả; ô nhập là combobox gắn listbox; nhóm có nhãn; dòng là option", async () => {
    await openWithResults();
    const dialog = screen.getByRole("dialog", { name: "Tìm nhanh" });
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();

    const combobox = screen.getByRole("combobox", { name: "Tìm nhanh" });
    const listbox = screen.getByRole("listbox");
    expect(combobox.getAttribute("aria-expanded")).toBe("true");
    expect(combobox.getAttribute("aria-controls")).toBe(listbox.id);
    const active = combobox.getAttribute("aria-activedescendant");
    expect(active).toBeTruthy();
    expect(document.getElementById(active ?? "")?.getAttribute("role")).toBe("option");

    const groups = screen.getAllByRole("group");
    expect(groups.length).toBeGreaterThanOrEqual(3);
    for (const group of groups) {
      expect(group.getAttribute("aria-labelledby")).toBeTruthy();
    }
    expect(screen.getAllByRole("option").length).toBeGreaterThan(3);
  });

  it("vùng aria-live polite đọc số kết quả", async () => {
    await openWithResults();
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toMatch(/^\d+ kết quả$/);
  });

  it("nút chỉ có icon có aria-label và vùng bấm ≥ 44px trên điện thoại; hộp 375px là toàn màn hình", async () => {
    await openWithResults();
    const close = screen.getByRole("button", { name: "Đóng" });
    expect(close.className).toContain("size-11");
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("h-dvh");
    expect(dialog.className).toContain("w-screen");
    expect(dialog.className).toContain("sm:max-w-xl");
    for (const option of screen.getAllByRole("option")) {
      expect(option.className).toContain("min-h-11");
    }
  });

  it("0 vi phạm axe-core (trừ tương phản màu, jsdom không tính được)", async () => {
    await openWithResults();
    const results = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`),
    ).toEqual([]);
  });

  it("0 vi phạm axe-core khi ô trống (chỉ có Trang / Hành động)", async () => {
    renderDialog();
    const results = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`),
    ).toEqual([]);
  });
});
