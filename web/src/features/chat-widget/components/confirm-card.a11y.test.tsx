// @vitest-environment jsdom
import { useState } from "react";
import axe from "axe-core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCard } from "../answers/ai-client";
import type { CardView } from "../answers/ai-types";
import { toCardView } from "../answers/card-state";
import { apiCard } from "../chat-test-utils";
import { ConfirmCard } from "./confirm-card";

// ai-assistant TC-132, TC-133: thẻ ở 5 trạng thái không vi phạm axe-core (tương phản màu jsdom không
// tính được, kiểm bằng Storybook), nút có chữ, vùng bấm >= 44px (min-h-11), trạng thái đọc qua
// aria-live (role=status), dùng được hoàn toàn bằng bàn phím.

const hoisted = vi.hoisted(() => ({ confirm: vi.fn(), dismiss: vi.fn() }));
vi.mock("../answers/ai-client", async (original) => ({
  ...(await original<typeof import("../answers/ai-client")>()),
  confirmCard: hoisted.confirm,
  dismissCard: hoisted.dismiss,
}));

beforeEach(() => {
  hoisted.confirm.mockReset();
  hoisted.dismiss.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

const view = (patch: Record<string, unknown> = {}): CardView =>
  toCardView(parseCard(apiCard(patch)) as NonNullable<ReturnType<typeof parseCard>>);

function Harness({ initial }: { initial: CardView }) {
  const [card, setCard] = useState(initial);
  return <ConfirmCard card={card} onChange={setCard} />;
}

const violations = async () => {
  const results = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`);
};

describe("ConfirmCard a11y (TC-132)", () => {
  it.each<[string, CardView]>([
    ["chờ xác nhận", view()],
    ["xong (đặt)", { ...view(), status: "DONE", bookingId: 5 }],
    ["hết hạn", { ...view(), status: "EXPIRED" }],
    ["đã bỏ qua", { ...view({ kind: "CANCEL", bookingId: 5 }), status: "DISMISSED" }],
    ["lỗi (đã đóng)", { ...view(), status: "CLOSED", closedCode: "BOOKING_CONFLICT" }],
  ])("0 vi phạm axe: %s", async (_name, card) => {
    render(<Harness initial={card} />);
    expect(await violations()).toEqual([]);
  });

  it("0 vi phạm axe khi đang gửi (aria-busy)", async () => {
    hoisted.confirm.mockReturnValue(new Promise(() => undefined));
    render(<Harness initial={view()} />);
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận đặt" }));
    expect(screen.getByRole("group").getAttribute("aria-busy")).toBe("true");
    expect(await violations()).toEqual([]);
  });

  it("nút có chữ rõ, vùng bấm >= 44px (min-h-11), trạng thái nằm trong vùng aria-live", () => {
    render(<Harness initial={view()} />);
    for (const name of ["Xác nhận đặt", "Bỏ qua"]) {
      const button = screen.getByRole("button", { name });
      expect(button.textContent?.trim()).toBe(name);
      expect(button.className).toContain("min-h-11");
    }
    expect(screen.getByRole("status")).toBeTruthy();
  });
});

describe("ConfirmCard bàn phím (TC-133)", () => {
  it("Tab tới nút, Enter xác nhận, xong focus chuyển về dòng trạng thái (không rơi ra body)", async () => {
    hoisted.confirm.mockResolvedValue({
      card: parseCard(apiCard({ status: "DONE", bookingId: 8 })),
    });
    render(<Harness initial={view()} />);
    const confirm = screen.getByRole("button", { name: "Xác nhận đặt" });
    // Thứ tự Tab: Xác nhận đặt → Bỏ qua (cùng nhóm, theo thứ tự DOM, không tabindex dương)
    const tabbables = [...document.querySelectorAll("button, a[href], [tabindex]")].filter(
      (el) => el.getAttribute("tabindex") !== "-1",
    );
    expect(tabbables.map((el) => el.textContent)).toEqual(["Xác nhận đặt", "Bỏ qua"]);
    expect(document.querySelector("[tabindex]:not([tabindex='-1'])")).toBeNull();
    confirm.focus();
    expect(document.activeElement).toBe(confirm);
    // Nút <button> tự kích hoạt bằng Enter / Space (trình duyệt gửi click)
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(screen.getByText("Đã đặt")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });

  it("đang gửi: nút khoá bằng aria-disabled nên vẫn giữ focus (không bị lừa bởi nút biến mất)", () => {
    hoisted.confirm.mockReturnValue(new Promise(() => undefined));
    render(<Harness initial={view()} />);
    const confirm = screen.getByRole("button", { name: "Xác nhận đặt" });
    confirm.focus();
    fireEvent.click(confirm);
    expect(document.activeElement).toBe(confirm);
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
  });
});
