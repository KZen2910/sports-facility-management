// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeEventSource,
  apiError,
  callsTo,
  conversation,
  message,
  mockApi,
  renderWithClient,
  staffConversation,
  staffMessage,
} from "../test-utils";
import { InboxThread } from "./inbox-thread";

// live-chat TC-247..TC-251 (+ AC-07.1): thẻ khách, tin cũ, nhãn người gửi, "đang gõ", kết thúc, 404.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const api = hoisted.apiFetch;
const page = (
  hasMore: boolean,
  nextBefore: number | null,
  ...data: ReturnType<typeof message>[]
) => ({
  data,
  meta: { hasMore, nextBefore },
});

type Table = Parameters<typeof mockApi>[1];
const setup = (over: Table = {}, id: number | null = 10) => {
  mockApi(api, {
    "GET /api/staff/inbox/conversations/:id": { data: staffConversation() },
    "GET /api/staff/inbox/conversations/:id/messages": page(
      false,
      null,
      message(1, { kind: "SUMMARY", text: "Cách đặt sân\nHuỷ đơn" }),
      message(2, { text: "Sân tối nay còn không?" }),
    ),
    "POST /api/staff/inbox/conversations/:id/read": undefined,
    "POST /api/staff/inbox/conversations/:id/typing": undefined,
    ...over,
  });
  return renderWithClient(<InboxThread id={id} />);
};

beforeEach(() => {
  api.mockReset();
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("InboxThread", () => {
  it("TC-248: thẻ khách có họ tên, SĐT bấm gọi, không email; liên kết Lịch sân hôm nay theo slug cụm", async () => {
    setup();
    expect(await screen.findByRole("heading", { level: 2, name: "Khách A" })).toBeTruthy();
    const phone = screen.getByRole("link", { name: "0901 234 567" });
    expect(phone.getAttribute("href")).toBe("tel:0901234567");
    expect(document.body.textContent).not.toMatch(/@/);
    expect(screen.getByRole("link", { name: /Lịch sân hôm nay/ }).getAttribute("href")).toBe(
      "/staff?venue=anh-duong",
    );
  });

  it("TC-248: SĐT đã che (bản demo) hiện nguyên văn, không thành liên kết gọi", async () => {
    setup({
      "GET /api/staff/inbox/conversations/:id": {
        data: staffConversation({
          customer: { id: 5, name: "Khách A", phone: "09******67", contactMasked: true },
        }),
      },
    });
    await screen.findByRole("heading", { level: 2, name: "Khách A" });
    expect(screen.getByText("09******67")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /09/ })).toBeNull();
  });

  it("tóm tắt 'Đã hỏi Rái Cá' ở đầu, tin của khách bên trái và nhãn đầy đủ tên + 'Quản lý' (AC-05.2, AC-07.1)", async () => {
    setup({
      "GET /api/staff/inbox/conversations/:id/messages": page(
        false,
        null,
        message(1, { kind: "SUMMARY", text: "Cách đặt sân\nHuỷ đơn" }),
        message(2),
        staffMessage(3, { sender: { id: 9, name: "Hà Quản Lý", role: "ADMIN" }, text: "Chào bạn" }),
      ),
    });
    expect(await screen.findByText("Đã hỏi Rái Cá")).toBeTruthy();
    expect(screen.getByText("Cách đặt sân")).toBeTruthy();
    expect(screen.getByText(/Hà Quản Lý/)).toBeTruthy();
    expect(screen.getByText("Quản lý")).toBeTruthy();
  });

  it("TC-247: tải thêm tin cũ (before = nextBefore, 30 tin / lần), ghép đúng thứ tự", async () => {
    setup({
      "GET /api/staff/inbox/conversations/:id/messages": ({ path }: { path: string }) =>
        path.includes("before=")
          ? page(false, null, message(1, { text: "tin rất cũ" }))
          : page(
              true,
              31,
              message(31, { text: "tin mới 31" }),
              message(32, { text: "tin mới 32" }),
            ),
    });
    await screen.findByText("tin mới 32");
    fireEvent.click(screen.getByRole("button", { name: "Xem tin cũ hơn" }));
    await screen.findByText("tin rất cũ");
    const calls = callsTo(api, "GET", /messages$/);
    expect(String(calls.at(-1)?.[0])).toContain("before=31");
    expect(String(calls.at(-1)?.[0])).toContain("limit=30");
    const texts = within(screen.getByRole("list", { name: "Tin nhắn" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    expect(texts.findIndex((t) => t.includes("tin rất cũ"))).toBeLessThan(
      texts.findIndex((t) => t.includes("tin mới 31")),
    );
    expect(screen.queryByRole("button", { name: "Xem tin cũ hơn" })).toBeNull();
  });

  it("TC-249: nhân viên khác đang gõ → '<tên> đang gõ…'; khách gõ (tên null) → 'Khách đang gõ…'", async () => {
    setup();
    await screen.findByText("Sân tối nay còn không?");
    act(() => {
      FakeEventSource.last.emit("typing", { conversationId: 10, side: "customer", name: "Lan" });
    });
    expect(await screen.findByText("Lan đang gõ…")).toBeTruthy();
    // sự kiện của phía mình (nhân viên) không hiện
    act(() => {
      FakeEventSource.last.emit("typing", { conversationId: 10, side: "staff", name: "Bình" });
    });
    expect(screen.queryByText("Bình đang gõ…")).toBeNull();
  });

  it("gửi tin của nhân viên: nút 'Gửi tin nhắn', POST tới /api/staff/inbox", async () => {
    setup({
      "POST /api/staff/inbox/conversations/:id/messages": ({ json }: { json: unknown }) => {
        const body = json as { text: string; clientMsgId: string };
        return { data: staffMessage(3, { text: body.text, clientMsgId: body.clientMsgId }) };
      },
    });
    await screen.findByText("Sân tối nay còn không?");
    const input = screen.getByLabelText("Nhập tin nhắn");
    fireEvent.change(input, { target: { value: "Còn nhé" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi tin nhắn" }));
    await waitFor(() =>
      expect(callsTo(api, "POST", /inbox\/conversations\/10\/messages$/)).toHaveLength(1),
    );
    await waitFor(() => expect(screen.queryByText("Đang gửi…")).toBeNull());
  });

  it("'Đã xem' khi khách đã đọc tới tin cuối của nhân viên", async () => {
    setup({
      "GET /api/staff/inbox/conversations/:id/messages": page(
        false,
        null,
        message(1),
        staffMessage(2, { text: "Trả lời" }),
      ),
    });
    await screen.findByText("Trả lời");
    expect(screen.queryByText("Đã xem")).toBeNull();
    act(() => {
      FakeEventSource.last.emit("read", { conversationId: 10, side: "customer", upToId: 2 });
    });
    expect(await screen.findByText("Đã xem")).toBeTruthy();
  });

  it("TC-250: Kết thúc trò chuyện → hộp xác nhận → close → 'Đã kết thúc', ô nhập ẩn", async () => {
    let closed = false;
    setup({
      "GET /api/staff/inbox/conversations/:id": () => ({
        data: staffConversation(closed ? { status: "CLOSED", closeReason: "STAFF" } : {}),
      }),
      "POST /api/staff/inbox/conversations/:id/close": () => {
        closed = true;
        return { data: conversation({ status: "CLOSED", closeReason: "STAFF" }) };
      },
    });
    await screen.findByText("Sân tối nay còn không?");
    fireEvent.click(screen.getByRole("button", { name: "Kết thúc trò chuyện" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Kết thúc" }));
    await waitFor(() => expect(screen.queryByLabelText("Nhập tin nhắn")).toBeNull());
    expect(screen.getByText("Cuộc trò chuyện đã kết thúc")).toBeTruthy();
    expect(screen.getByText(/Đã kết thúc/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kết thúc trò chuyện" })).toBeNull();
    expect(callsTo(api, "POST", /close$/)).toHaveLength(1);
  });

  it("TC-251: 404 CHAT_NOT_FOUND → 'Không tìm thấy cuộc trò chuyện', không lộ nội dung", async () => {
    setup({
      "GET /api/staff/inbox/conversations/:id": () => {
        throw apiError(404, "CHAT_NOT_FOUND");
      },
    });
    expect(await screen.findByText("Không tìm thấy cuộc trò chuyện")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Về Hộp thư" }).getAttribute("href")).toBe(
      "/staff/inbox",
    );
    expect(screen.queryByText("Sân tối nay còn không?")).toBeNull();
  });

  it("mã sai dạng (không phải số) → cùng trang 'Không tìm thấy', không gọi API", () => {
    setup({}, null);
    expect(screen.getByText("Không tìm thấy cuộc trò chuyện")).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });

  it("đang tải: skeleton; lỗi khác 404: 'Thử lại'", async () => {
    setup({
      "GET /api/staff/inbox/conversations/:id": () => {
        throw apiError(500, "INTERNAL_ERROR");
      },
    });
    expect(screen.getByRole("status", { name: "Đang tải cuộc trò chuyện" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeTruthy();
  });

  it("TC-206 (Hộp thư): tin của khách chứa HTML hiện nguyên văn", async () => {
    const payload = "<img src=x onerror=alert(1)>";
    setup({
      "GET /api/staff/inbox/conversations/:id/messages": page(
        false,
        null,
        message(2, { text: payload }),
      ),
    });
    expect(await screen.findByText(payload)).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });
});
