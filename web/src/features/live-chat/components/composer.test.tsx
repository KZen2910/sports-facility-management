// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SendOutcome } from "../use-thread";
import { Composer, MAX_MESSAGE_LENGTH } from "./composer";

// live-chat TC-199..TC-203: ô nhập tin (rỗng, 1000 ký tự, dán dài, bộ gõ, 429 giữ nội dung).

afterEach(cleanup);

const ok: SendOutcome = { ok: true };
const box = () => screen.getByLabelText("Nhập tin nhắn") as HTMLTextAreaElement;
const sendButton = () => screen.getByRole("button", { name: "Gửi tin nhắn" }) as HTMLButtonElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });

describe("Composer", () => {
  it("TC-199: rỗng, chỉ khoảng trắng, tab, NBSP → khoá nút Gửi, Enter không gửi", () => {
    const onSend = vi.fn().mockResolvedValue(ok);
    render(<Composer label="Nhập tin nhắn" onSend={onSend} />);
    expect(sendButton().disabled).toBe(true);
    for (const value of ["   ", "\t", "  ", " \n "]) {
      type(value);
      expect(sendButton().disabled).toBe(true);
      fireEvent.keyDown(box(), { key: "Enter" });
    }
    expect(onSend).not.toHaveBeenCalled();
    type("xin chào");
    expect(sendButton().disabled).toBe(false);
  });

  it("Enter gửi nội dung đã bỏ khoảng trắng đầu / cuối rồi xoá ô nhập", async () => {
    const onSend = vi.fn().mockResolvedValue(ok);
    render(<Composer label="Nhập tin nhắn" onSend={onSend} />);
    type("  xin chào  ");
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("xin chào"));
    expect(box().value).toBe("");
  });

  it("TC-200: 999 ký tự không có thông báo; 1000 ký tự có maxLength và 'Tối đa 1.000 ký tự'", () => {
    render(<Composer label="Nhập tin nhắn" onSend={vi.fn().mockResolvedValue(ok)} />);
    expect(box().maxLength).toBe(MAX_MESSAGE_LENGTH);
    type("a".repeat(999));
    expect(screen.queryByText("Tối đa 1.000 ký tự")).toBeNull();
    type("a".repeat(1000));
    const notice = screen.getByText("Tối đa 1.000 ký tự");
    expect(box().getAttribute("aria-describedby")).toContain(notice.id);
    expect(sendButton().disabled).toBe(false);
  });

  it("TC-200: gửi được tin đúng 1000 ký tự", async () => {
    const onSend = vi.fn().mockResolvedValue(ok);
    render(<Composer label="Nhập tin nhắn" onSend={onSend} />);
    type("b".repeat(1000));
    fireEvent.click(sendButton());
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("b".repeat(1000)));
  });

  it("TC-201: dán 1500 ký tự → cắt còn 1000 và hiện thông báo", () => {
    render(<Composer label="Nhập tin nhắn" onSend={vi.fn().mockResolvedValue(ok)} />);
    type("c".repeat(1500));
    expect(box().value).toHaveLength(1000);
    expect(screen.getByText("Tối đa 1.000 ký tự")).toBeTruthy();
  });

  it("TC-202: Enter khi đang gõ dấu (isComposing) không gửi; Shift+Enter không gửi; Enter gửi", async () => {
    const onSend = vi.fn().mockResolvedValue(ok);
    render(<Composer label="Nhập tin nhắn" onSend={onSend} />);
    type("tiếng việt");
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
  });

  it("TC-203: bị từ chối (429) → nội dung quay lại ô nhập và hiện lý do", async () => {
    const onSend = vi.fn().mockResolvedValue({
      ok: false,
      kept: false,
      message: "Bạn gửi nhanh quá, vui lòng đợi một chút",
      closed: false,
    } satisfies SendOutcome);
    render(<Composer label="Nhập tin nhắn" onSend={onSend} />);
    type("tin của tôi");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Bạn gửi nhanh quá, vui lòng đợi một chút",
    );
    expect(box().value).toBe("tin của tôi");
  });

  it("lỗi mạng (tin ở lại 'Chưa gửi được'): không hiện lỗi trong ô nhập", async () => {
    const onSend = vi.fn().mockResolvedValue({ ok: false, kept: true, message: "x" });
    render(<Composer label="Nhập tin nhắn" onSend={onSend} />);
    type("abc");
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box().value).toBe("");
  });

  it("ngoài giờ trực: nhãn 'Để lại lời nhắn'; disabled khoá nút Gửi", () => {
    render(<Composer label="Để lại lời nhắn" onSend={vi.fn()} disabled />);
    const input = screen.getByLabelText("Để lại lời nhắn");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(sendButton().disabled).toBe(true);
  });

  it("gõ gọi onTyping; xoá hết thì không gọi", () => {
    const onTyping = vi.fn();
    render(<Composer label="Nhập tin nhắn" onSend={vi.fn()} onTyping={onTyping} />);
    type("a");
    expect(onTyping).toHaveBeenCalledTimes(1);
    type("");
    expect(onTyping).toHaveBeenCalledTimes(1);
  });
});
