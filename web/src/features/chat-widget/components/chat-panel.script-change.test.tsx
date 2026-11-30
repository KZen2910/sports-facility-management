// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HISTORY_STORAGE_KEY } from "../config";
import { DESKTOP, stubMatchMedia } from "../chat-test-utils";

// chat-widget TC-108: đổi nội dung kịch bản (mock script.ts) thì tin bot cũ trong lịch sử hiện nội dung MỚI.

const NEW_TEXT = "NỘI DUNG MỚI CỦA CHÍNH SÁCH HUỶ";

const hoisted = vi.hoisted(() => ({ pathname: { value: "/venues" } }));
vi.mock("next/navigation", () => ({ usePathname: () => hoisted.pathname.value }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => ({ isPending: false, data: null }) }));
vi.mock("../answers/script", async (importActual) => {
  const actual = await importActual<typeof import("../answers/script")>();
  return {
    ...actual,
    INTENTS: actual.INTENTS.map((intent) =>
      intent.id === "cancel-policy" ? { ...intent, answer: NEW_TEXT } : intent,
    ),
  };
});

import { ChatWidget } from "./chat-widget";

vi.setConfig({ testTimeout: 30_000 });

beforeAll(async () => {
  await import("./chat-panel");
});
beforeEach(() => {
  sessionStorage.clear();
  stubMatchMedia({ [DESKTOP]: true });
  vi.stubGlobal("scrollTo", () => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TC-108: đổi nội dung script.ts", () => {
  it("tin bot cũ trong lịch sử hiện nội dung mới", async () => {
    sessionStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        owner: "guest",
        messages: [
          { id: 0, from: "bot", kind: "greeting", intentId: null },
          { id: 1, from: "user", text: "Chính sách huỷ đơn", intentId: "cancel-policy" },
          { id: 2, from: "bot", kind: "answer", intentId: "cancel-policy" },
        ],
      }),
    );
    render(<ChatWidget />);
    fireEvent.click(screen.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }));
    const list = await screen.findByRole("list", { name: "Tin nhắn" });
    expect(within(list).getByText(NEW_TEXT)).toBeTruthy();
    expect(within(list).queryByText(/ít nhất 24 giờ/)).toBeNull();
  });
});
