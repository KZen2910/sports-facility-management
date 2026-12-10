// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCard } from "../answers/ai-client";
import type { AiMessage } from "../answers/ai-types";
import { describeAi } from "../answers/ai-source";
import { toCardView } from "../answers/card-state";
import { apiCard } from "../chat-test-utils";
import { MessageBubble } from "./message-bubble";

// ai-assistant TC-021, TC-030, TC-126 ở mức một tin: nút hành động, liên kết, chữ thuần, thẻ.

const blockNavigation = (event: Event) => event.preventDefault();
beforeEach(() => document.addEventListener("click", blockNavigation));
afterEach(() => {
  document.removeEventListener("click", blockNavigation);
  cleanup();
});

const liveRef = { current: { talk: 0, gaze: null } };
const renderAi = (
  ai: Partial<AiMessage>,
  props: Partial<Parameters<typeof MessageBubble>[0]> = {},
) =>
  render(
    <ol>
      <MessageBubble
        message={{ id: 1, from: "bot", kind: "ai", intentId: null }}
        reply={describeAi({ text: "Xin chào", links: [], action: null, card: null, ...ai })}
        typing={false}
        liveRef={liveRef}
        onTypingDone={() => undefined}
        onReveal={() => undefined}
        {...props}
      />
    </ol>,
  );

describe("MessageBubble với tin AI", () => {
  it("TC-021: action handoff → nút 'Gặp nhân viên' gọi onHandoff", () => {
    const onHandoff = vi.fn();
    renderAi({ action: "handoff" }, { onHandoff });
    fireEvent.click(screen.getByRole("button", { name: "Gặp nhân viên" }));
    expect(onHandoff).toHaveBeenCalledTimes(1);
  });

  it("TC-030: action login → liên kết 'Đăng nhập' dùng loginHref (next = trang hiện tại)", () => {
    renderAi({ action: "login" }, { loginHref: "/login?next=%2Fvenues%2Fabc" });
    expect(screen.getByRole("link", { name: "Đăng nhập" }).getAttribute("href")).toBe(
      "/login?next=%2Fvenues%2Fabc",
    );
  });

  it("TC-126: chữ có HTML / Markdown / URL hiện nguyên chuỗi, không thành phần tử hay liên kết", () => {
    const text = "<img src=x onerror=alert(1)> <b>x</b> **đậm** [a](http://evil) https://evil.com";
    const { container } = renderAi({ text });
    expect(screen.getByText(text)).toBeTruthy();
    expect(container.querySelector("img, b, strong, a")).toBeNull();
  });

  it("liên kết có kiểu dựng href nội bộ; đang chạy chữ thì chưa hiện liên kết / thẻ", () => {
    const card = toCardView(parseCard(apiCard()) as NonNullable<ReturnType<typeof parseCard>>);
    const ai: AiMessage = {
      text: "Có thẻ",
      links: [{ type: "venue", slug: "san-abc", label: "Xem sân ABC" }],
      action: null,
      card,
    };
    const { unmount } = renderAi(ai, { onCardChange: () => undefined });
    expect(screen.getByRole("link", { name: /Xem sân ABC/ }).getAttribute("href")).toBe(
      "/venues/san-abc",
    );
    expect(screen.getByRole("group", { name: "Đề xuất đặt sân" })).toBeTruthy();
    unmount();
    renderAi(ai, { typing: true, onCardChange: () => undefined });
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
  });
});
