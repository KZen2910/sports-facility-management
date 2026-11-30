// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { message, staffMessage } from "../test-utils";
import { MessageBubble, PendingBubble, messageTime } from "./message-bubble";

// live-chat TC-206, TC-208..TC-212, TC-215: chỉ render chữ, giờ theo giờ VN, nhãn người gửi, SYSTEM, SUMMARY.

afterEach(cleanup);

const renderOne = (ui: React.ReactElement) => render(<ol>{ui}</ol>);
const NOW = new Date("2026-12-01T05:00:00.000Z");

describe("MessageBubble", () => {
  it("TC-206: mã HTML / Markdown / link hiện nguyên văn, không tạo phần tử", () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const payloads = [
      "<img src=x onerror=alert(1)>",
      "https://lua-dao.example",
      "<script>alert(1)</script>",
      "**đậm**",
      "&lt;b&gt;",
      "javascript:alert(1)",
      "dòng 1\ndòng 2",
    ];
    for (const text of payloads) {
      const { container, unmount } = renderOne(
        <MessageBubble
          message={message(1, { text })}
          side="staff"
          venueName="Ánh Dương"
          now={NOW}
        />,
      );
      const bubble = container.querySelector("p");
      expect(bubble?.textContent).toBe(text);
      expect(bubble?.className).toContain("whitespace-pre-wrap");
      expect(container.querySelector("img, a, script, strong, b")).toBeNull();
      unmount();
    }
    expect(alert).not.toHaveBeenCalled();
  });

  it("TC-208: giờ HH:mm cho tin hôm nay; tin ngày khác thêm dd/MM/yyyy; 23:30 UTC = 06:30 hôm sau", () => {
    expect(messageTime("2026-12-01T03:00:00.000Z", NOW)).toBe("10:00");
    expect(messageTime("2026-11-30T11:30:00.000Z", NOW)).toBe("30/11/2026 18:30");
    expect(messageTime("2026-11-30T23:30:00.000Z", NOW)).toBe("06:30");
    expect(messageTime("2026-11-30T23:30:00.000Z", new Date("2026-12-02T05:00:00.000Z"))).toBe(
      "01/12/2026 06:30",
    );
  });

  it("TC-209: khách thấy '<tên> – Nhân viên <cụm>', Quản lý thì '– Quản lý', tin khách không có nhãn", () => {
    const { rerender } = renderOne(
      <MessageBubble message={staffMessage(1)} side="customer" venueName="Ánh Dương" now={NOW} />,
    );
    expect(screen.getByText("Lan – Nhân viên Ánh Dương")).toBeTruthy();
    rerender(
      <ol>
        <MessageBubble
          message={staffMessage(1, { sender: { name: "Hà", role: "ADMIN" } })}
          side="customer"
          venueName="Ánh Dương"
          now={NOW}
        />
      </ol>,
    );
    expect(screen.getByText("Hà – Quản lý")).toBeTruthy();
    rerender(
      <ol>
        <MessageBubble message={message(2)} side="customer" venueName="Ánh Dương" now={NOW} />
      </ol>,
    );
    expect(screen.queryByText(/–/)).toBeNull();
  });

  it("TC-210: phía nhân viên thấy tên đầy đủ, nhãn 'Quản lý' nếu role ADMIN", () => {
    renderOne(
      <MessageBubble
        message={staffMessage(1, { sender: { id: 9, name: "Hà Quản Lý", role: "ADMIN" } })}
        side="staff"
        venueName="Ánh Dương"
        now={NOW}
      />,
    );
    expect(screen.getByText(/Hà Quản Lý/)).toBeTruthy();
    expect(screen.getByText("Quản lý")).toBeTruthy();
  });

  it("TC-211: tin SUMMARY có nhãn 'Đã hỏi Rái Cá', mỗi câu một dòng, dạng chữ", () => {
    const { container } = renderOne(
      <MessageBubble
        message={message(1, { kind: "SUMMARY", text: "Cách đặt sân\n<b>x</b>\nHuỷ đơn" })}
        side="staff"
        venueName="Ánh Dương"
        now={NOW}
      />,
    );
    expect(screen.getByText("Đã hỏi Rái Cá")).toBeTruthy();
    const lines = within(container.querySelector("ul") as HTMLElement).getAllByRole("listitem");
    expect(lines.map((li) => li.textContent)).toEqual(["Cách đặt sân", "<b>x</b>", "Huỷ đơn"]);
    expect(container.querySelector("b")).toBeNull();
  });

  it.each([
    ["CLOSED_BY_CUSTOMER", "staff", "Khách đã kết thúc trò chuyện"],
    ["CLOSED_BY_STAFF", "customer", "Nhân viên đã kết thúc trò chuyện"],
    ["CLOSED_INACTIVE", "customer", "Cuộc trò chuyện đã tự kết thúc do không có tin mới"],
    ["CUSTOMER_DEACTIVATED", "staff", "Tài khoản khách đã ngừng"],
    ["MA_LA", "staff", "Thông báo từ hệ thống"],
  ] as const)("TC-212: SYSTEM %s (%s)", (systemCode, side, expected) => {
    renderOne(
      <MessageBubble
        message={message(1, { kind: "SYSTEM", text: "", systemCode, sender: null })}
        side={side}
        venueName="Ánh Dương"
        now={NOW}
      />,
    );
    expect(screen.getByText(expected)).toBeTruthy();
  });

  it("TC-215: 'Đã xem' chỉ hiện khi seen", () => {
    const { rerender } = renderOne(
      <MessageBubble message={message(1)} side="customer" venueName="x" now={NOW} />,
    );
    expect(screen.queryByText("Đã xem")).toBeNull();
    rerender(
      <ol>
        <MessageBubble message={message(1)} side="customer" venueName="x" now={NOW} seen />
      </ol>,
    );
    expect(screen.getByText("Đã xem")).toBeTruthy();
  });
});

describe("PendingBubble", () => {
  const pending = { clientMsgId: "c1", text: "xin chào", createdAt: "x", failed: false };

  it("đang gửi: hiện 'Đang gửi…', không có nút Thử lại", () => {
    renderOne(<PendingBubble pending={pending} onRetry={vi.fn()} />);
    expect(screen.getByText("xin chào")).toBeTruthy();
    expect(screen.getByText("Đang gửi…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("TC-242: gửi lỗi hiện 'Chưa gửi được' + 'Thử lại' (gọi với đúng clientMsgId), nội dung còn nguyên", () => {
    const onRetry = vi.fn();
    renderOne(<PendingBubble pending={{ ...pending, failed: true }} onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("Chưa gửi được");
    expect(screen.getByText("xin chào")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledWith("c1");
  });
});
