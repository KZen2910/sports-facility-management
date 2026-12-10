// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatInput } from "./chat-input";

afterEach(cleanup);

const input = () => screen.getByLabelText("Nhập câu hỏi cho Rái Cá") as HTMLInputElement;

describe("ChatInput khi AI bật (TC-091, TC-130)", () => {
  it("không có `ai` → y như cũ (placeholder cũ, không dòng AI)", () => {
    render(<ChatInput onSend={vi.fn()} />);
    expect(input().placeholder).toBe("Nhập câu hỏi…");
    expect(screen.queryByText(/Trả lời bởi AI/)).toBeNull();
  });

  it("placeholder và dòng nhỏ 'Trả lời bởi AI, có thể sai', mô tả gắn aria-describedby, vẫn giới hạn 200 ký tự", () => {
    const onSend = vi.fn();
    render(<ChatInput onSend={onSend} ai={{ remaining: null }} />);
    expect(input().placeholder).toBe("Hỏi Rái Cá về sân, giờ trống, giá…");
    const note = screen.getByText(/Trả lời bởi AI, có thể sai. Kiểm tra thẻ trước khi xác nhận/);
    expect(input().getAttribute("aria-describedby")).toContain(note.id);
    expect(input().maxLength).toBe(200);
    fireEvent.change(input(), { target: { value: "a".repeat(200) } });
    expect(screen.getByText("Tối đa 200 ký tự")).toBeTruthy();
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("a".repeat(200));
  });

  it.each([
    [30, null],
    [4, null],
    [3, "Còn 3 lượt hỏi AI hôm nay"],
    [1, "Còn 1 lượt hỏi AI hôm nay"],
    [0, "Bạn đã hết lượt hỏi AI hôm nay"],
  ])("còn %i lượt → %j", (remaining, text) => {
    render(<ChatInput onSend={vi.fn()} ai={{ remaining }} />);
    if (text) expect(screen.getByText(text)).toBeTruthy();
    else expect(screen.queryByText(/lượt hỏi AI hôm nay/)).toBeNull();
  });

  it("hết lượt: ô nhập vẫn cho gõ và gửi (đi nguồn soạn sẵn)", () => {
    const onSend = vi.fn();
    render(<ChatInput onSend={onSend} ai={{ remaining: 0 }} />);
    expect(input().disabled).toBe(false);
    fireEvent.change(input(), { target: { value: "liên hệ" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("liên hệ");
  });
});
