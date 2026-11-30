// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatInput } from "./chat-input";

afterEach(cleanup);

const setup = () => {
  const onSend = vi.fn();
  render(<ChatInput onSend={onSend} />);
  const input = screen.getByLabelText("Nhập câu hỏi cho Rái Cá") as HTMLInputElement;
  const send = screen.getByRole("button", { name: "Gửi câu hỏi" }) as HTMLButtonElement;
  return { onSend, input, send };
};
const type = (input: HTMLInputElement, value: string) =>
  fireEvent.change(input, { target: { value } });

describe("ChatInput (chat-widget TC-078, TC-079, TC-082)", () => {
  it.each(["", "   ", "\t", " "])("TC-078: %j khoá nút Gửi, Enter không gửi", (value) => {
    const { onSend, input, send } = setup();
    type(input, value);
    expect(send.disabled).toBe(true);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("gửi bằng Enter và bằng nút, bỏ khoảng trắng hai đầu, xoá ô sau khi gửi", () => {
    const { onSend, input, send } = setup();
    type(input, "  huỷ đơn  ");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).toHaveBeenLastCalledWith("huỷ đơn");
    expect(input.value).toBe("");
    type(input, "đặt sân");
    fireEvent.click(send);
    expect(onSend).toHaveBeenLastCalledWith("đặt sân");
  });

  it("TC-079: maxLength 200; 199 ký tự chưa báo, 200 thì báo và aria-describedby", () => {
    const { onSend, input } = setup();
    expect(input.maxLength).toBe(200);
    type(input, "a".repeat(199));
    expect(screen.queryByText("Tối đa 200 ký tự")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBeNull();
    type(input, "a".repeat(200));
    const notice = screen.getByText("Tối đa 200 ký tự");
    expect(input.getAttribute("aria-describedby")).toBe(notice.id);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("a".repeat(200));
  });

  it("TC-082: đang gõ dấu (isComposing) Enter không gửi; xong thì gửi", () => {
    const { onSend, input } = setup();
    type(input, "huyr");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter", isComposing: false });
    expect(onSend).toHaveBeenCalledWith("huyr");
  });
});
