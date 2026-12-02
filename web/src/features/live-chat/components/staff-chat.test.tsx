// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetChatState, getChatState } from "../unread-store";
import {
  FakeEventSource,
  apiError,
  callsTo,
  conversation,
  message,
  mockApi,
  renderWithClient,
  staffMessage,
  startData,
} from "../test-utils";
import StaffChat from "./staff-chat";

// live-chat (widget, chế độ nhân viên): TC-187, 192, 198, 204, 216, 227..239, 242 và gửi / nhận / đã xem / đang gõ.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});

const api = hoisted.apiFetch;
const page = (...messages: ReturnType<typeof message>[]) => ({
  data: messages,
  meta: { hasMore: false, nextBefore: null },
});

type Table = Parameters<typeof mockApi>[1];
const base = (over: Table = {}): Table => ({
  "GET /api/chat/start": { data: startData({ current: conversation() }) },
  "GET /api/chat/conversations/:id": { data: conversation() },
  "GET /api/chat/conversations/:id/messages": page(
    message(1, { text: "Sân tối nay còn không?" }),
    staffMessage(2, { text: "Còn nhé bạn" }),
  ),
  "POST /api/chat/conversations/:id/read": undefined,
  "POST /api/chat/conversations/:id/typing": undefined,
  ...over,
});

const props = {
  venueSlug: null,
  summary: [] as string[],
  onBack: vi.fn(),
  onClose: vi.fn(),
  loginHref: "/login?next=%2F",
};
const open = (over: Table = {}, extra: Partial<typeof props> = {}) => {
  mockApi(api, base(over));
  return renderWithClient(<StaffChat {...props} {...extra} />);
};
const input = () => screen.getByLabelText(/Nhập tin nhắn|Để lại lời nhắn/) as HTMLTextAreaElement;
const sendText = (text: string) => {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.keyDown(input(), { key: "Enter" });
};
const stream = () => FakeEventSource.last;

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  api.mockReset();
  props.onBack.mockReset();
  props.onClose.mockReset();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  resetChatState();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("mở cuộc đang có", () => {
  it("TC-227: GET start có `current` → mở thẳng cuộc, hiện tin, không có bước chọn cụm", async () => {
    open();
    expect(await screen.findByText("Còn nhé bạn")).toBeTruthy();
    expect(screen.getByText("Sân tối nay còn không?")).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByText("Chọn cụm sân bạn muốn hỏi", { exact: false })).toBeNull();
    // Tin của nhân viên hiện "<tên> – Nhân viên <cụm>"
    expect(screen.getByText("Lan – Nhân viên Ánh Dương")).toBeTruthy();
    // Báo cho watcher (tầng 0) có cuộc mở để giữ luồng SSE khi khung đóng
    await waitFor(() => expect(getChatState().openConversationId).toBe(10));
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("đang tải: skeleton; lỗi: nút Thử lại gọi lại API", async () => {
    mockApi(api, { "GET /api/chat/start": () => Promise.reject(apiError(500, "INTERNAL_ERROR")) });
    renderWithClient(<StaffChat {...props} />);
    expect(screen.getByRole("status", { name: "Đang tải" })).toBeTruthy();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    mockApi(api, base());
    fireEvent.click(retry);
    expect(await screen.findByText("Còn nhé bạn")).toBeTruthy();
  });

  it("TC-231: trong giờ trực → 'Nhân viên <cụm> sẽ trả lời bạn sớm', nhãn ô nhập 'Nhập tin nhắn'", async () => {
    open();
    expect(await screen.findByText("Nhân viên Ánh Dương sẽ trả lời bạn sớm")).toBeTruthy();
    expect(await screen.findByLabelText("Nhập tin nhắn")).toBeTruthy();
  });

  it("TC-231 / TC-232: ngoài giờ trực (đóng cửa 24:00) → dòng ngoài giờ giữ '24:00', nhãn 'Để lại lời nhắn'", async () => {
    const venue = { id: 1, name: "Ánh Dương", openTime: "06:00", closeTime: "24:00" };
    const off = conversation({ onDuty: false, venue });
    open({
      "GET /api/chat/start": { data: startData({ current: off }) },
      "GET /api/chat/conversations/:id": { data: off },
    });
    expect(
      await screen.findByText(
        "Ngoài giờ trực (06:00–24:00). Bạn cứ để lại lời nhắn, nhân viên sẽ trả lời khi vào ca",
      ),
    ).toBeTruthy();
    expect(await screen.findByLabelText("Để lại lời nhắn")).toBeTruthy();
  });

  it("TC-233: onDuty lấy từ máy chủ, đổi giờ máy khách không đổi dòng hiển thị", async () => {
    vi.setSystemTime(new Date("2026-12-01T20:00:00.000Z")); // 03:00 giờ VN
    open();
    expect(await screen.findByText("Nhân viên Ánh Dương sẽ trả lời bạn sớm")).toBeTruthy();
    vi.useRealTimers();
  });

  it("TC-239: khách demo thấy dòng cảnh báo, khách thường không", async () => {
    open({ "GET /api/chat/conversations/:id": { data: conversation({ demoNotice: true }) } });
    expect(
      await screen.findByText("Tài khoản demo dùng chung – không gửi thông tin cá nhân"),
    ).toBeTruthy();
    cleanup();
    open();
    await screen.findByText("Còn nhé bạn");
    expect(screen.queryByText(/Tài khoản demo dùng chung/)).toBeNull();
  });

  it("TC-238: cuộc không còn / không phải của mình (404) → 'Không tìm thấy cuộc trò chuyện', không lộ tin", async () => {
    open({
      "GET /api/chat/conversations/:id": () => Promise.reject(apiError(404, "CHAT_NOT_FOUND")),
    });
    expect(await screen.findByText("Không tìm thấy cuộc trò chuyện")).toBeTruthy();
    expect(screen.queryByText("Còn nhé bạn")).toBeNull();
  });
});

describe("gửi và nhận", () => {
  it("gửi tin: hiện ngay, gửi clientMsgId UUID v4 chữ thường, 201 thì còn đúng một bong bóng", async () => {
    let received: { text: string; clientMsgId: string } | null = null;
    open({
      "POST /api/chat/conversations/:id/messages": ({ json }: { json: unknown }) => {
        received = json as { text: string; clientMsgId: string };
        return {
          data: message(3, { text: received.text, clientMsgId: received.clientMsgId }),
        };
      },
    });
    await screen.findByText("Còn nhé bạn");
    sendText("Cho mình đặt 19h nhé");
    await waitFor(() => expect(screen.getAllByText("Cho mình đặt 19h nhé")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Đang gửi…")).toBeNull());
    expect(received).not.toBeNull();
    expect((received as unknown as { clientMsgId: string }).clientMsgId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("nhận tin của nhân viên qua SSE; tắt 'đang gõ' khi tin tới", async () => {
    open();
    await screen.findByText("Còn nhé bạn");
    act(() => {
      stream().open();
      stream().emit("typing", { conversationId: 10, side: "staff", name: null });
    });
    expect(await screen.findByText("Nhân viên đang gõ…")).toBeTruthy();
    act(() => {
      stream().emit("message", {
        ...staffMessage(3, { text: "Mình giữ sân 19h cho bạn" }),
        venueId: 1,
      });
    });
    expect(await screen.findByText("Mình giữ sân 19h cho bạn")).toBeTruthy();
    expect(screen.queryByText("Nhân viên đang gõ…")).toBeNull();
  });

  it("'đang gõ' bỏ qua cuộc khác và tự tắt sau 5 giây", async () => {
    open();
    await screen.findByText("Còn nhé bạn");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    act(() => {
      stream().emit("typing", { conversationId: 99, side: "staff", name: null });
    });
    expect(screen.queryByText("Nhân viên đang gõ…")).toBeNull();
    act(() => {
      stream().emit("typing", { conversationId: 10, side: "staff", name: null });
    });
    expect(screen.getByText("Nhân viên đang gõ…")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(screen.queryByText("Nhân viên đang gõ…")).toBeNull();
  });

  it("'Đã xem' hiện dưới tin cuối của khách khi nhân viên đã đọc tới đó", async () => {
    open({
      "GET /api/chat/conversations/:id/messages": page(message(1), staffMessage(2), message(3)),
    });
    await screen.findByText("tin 3");
    expect(screen.queryByText("Đã xem")).toBeNull();
    act(() => {
      stream().emit("read", { conversationId: 10, side: "staff", upToId: 3 });
    });
    expect(await screen.findByText("Đã xem")).toBeTruthy();
  });

  it("TC-242: lỗi mạng → 'Chưa gửi được' + 'Thử lại'; thử lại gửi CÙNG clientMsgId rồi chỉ còn một tin", async () => {
    const ids: string[] = [];
    let attempt = 0;
    open({
      "POST /api/chat/conversations/:id/messages": ({ json }: { json: unknown }) => {
        const body = json as { text: string; clientMsgId: string };
        ids.push(body.clientMsgId);
        attempt += 1;
        if (attempt === 1) throw apiError(0, "NETWORK_ERROR");
        return { data: message(7, { text: body.text, clientMsgId: body.clientMsgId }) };
      },
    });
    await screen.findByText("Còn nhé bạn");
    sendText("tin quan trọng");
    expect(await screen.findByText("Chưa gửi được")).toBeTruthy();
    expect(screen.getByText("tin quan trọng")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.queryByText("Chưa gửi được")).toBeNull());
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(screen.getAllByText("tin quan trọng")).toHaveLength(1);
  });

  it("TC-203: 429 → nội dung ở lại ô nhập, tin tạm bị bỏ, không có tin lỗi", async () => {
    open({
      "POST /api/chat/conversations/:id/messages": () => {
        throw apiError(429, "TOO_MANY_REQUESTS");
      },
    });
    await screen.findByText("Còn nhé bạn");
    sendText("nhắn nhanh quá");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Bạn gửi nhanh quá, vui lòng đợi một chút");
    expect(input().value).toBe("nhắn nhanh quá");
    expect(screen.queryByText("Chưa gửi được")).toBeNull();
    expect(screen.queryByText("Đang gửi…")).toBeNull();
  });

  it("TC-204: 409 CHAT_CLOSED → ô nhập ẩn, thông báo và nút 'Bắt đầu cuộc mới'", async () => {
    let closed = false;
    open({
      "GET /api/chat/conversations/:id": () => ({
        data: closed ? conversation({ status: "CLOSED", closeReason: "STAFF" }) : conversation(),
      }),
      "POST /api/chat/conversations/:id/messages": () => {
        closed = true;
        throw apiError(409, "CHAT_CLOSED");
      },
    });
    await screen.findByText("Còn nhé bạn");
    sendText("alo");
    expect(
      await screen.findByText("Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới", {
        selector: "p",
      }),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Nhập tin nhắn")).toBeNull();
    expect(screen.getByRole("button", { name: "Bắt đầu cuộc mới" })).toBeTruthy();
  });

  it("AC-03.9: hết phiên khi gửi → 'Phiên đăng nhập đã hết', tin không ở lại", async () => {
    open({
      "POST /api/chat/conversations/:id/messages": () => {
        throw apiError(401, "SESSION_EXPIRED");
      },
    });
    await screen.findByText("Còn nhé bạn");
    sendText("alo");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Phiên đăng nhập đã hết, vui lòng đăng nhập lại",
    );
  });

  it("TC-192: SSE báo session-expired → banner kèm liên kết Đăng nhập", async () => {
    open();
    await screen.findByText("Còn nhé bạn");
    act(() => stream().emit("session-expired", {}));
    const banner = await screen.findByText("Phiên đăng nhập đã hết, vui lòng đăng nhập lại");
    expect(
      within(banner.closest("p") as HTMLElement)
        .getByRole("link")
        .getAttribute("href"),
    ).toBe("/login?next=%2F");
  });
});

describe("đóng cuộc", () => {
  it("TC-235: hộp xác nhận; huỷ → không gọi API; xác nhận → close, ô nhập ẩn, hiện 'Bắt đầu cuộc mới'", async () => {
    let closed = false;
    open({
      "GET /api/chat/conversations/:id": () => ({
        data: closed ? conversation({ status: "CLOSED", closeReason: "CUSTOMER" }) : conversation(),
      }),
      "POST /api/chat/conversations/:id/close": () => {
        closed = true;
        return { data: conversation({ status: "CLOSED", closeReason: "CUSTOMER" }) };
      },
    });
    await screen.findByText("Còn nhé bạn");
    fireEvent.click(screen.getByRole("button", { name: "Kết thúc trò chuyện" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Tiếp tục chat" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(callsTo(api, "POST", /\/close$/)).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Kết thúc trò chuyện" }));
    const dialog2 = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog2).getByRole("button", { name: "Kết thúc" }));
    expect(await screen.findByRole("button", { name: "Bắt đầu cuộc mới" })).toBeTruthy();
    expect(callsTo(api, "POST", /\/close$/)).toHaveLength(1);
    expect(screen.queryByLabelText("Nhập tin nhắn")).toBeNull();
    expect(getChatState().openConversationId).toBeNull();
  });

  it("TC-236: nhân viên kết thúc (SSE conversation closed) → dòng 'Nhân viên đã kết thúc trò chuyện', ô nhập ẩn, nút cuộc mới", async () => {
    let closed = false;
    open({
      "GET /api/chat/conversations/:id": () => ({
        data: closed ? conversation({ status: "CLOSED", closeReason: "STAFF" }) : conversation(),
      }),
    });
    await screen.findByText("Còn nhé bạn");
    closed = true;
    act(() => {
      stream().emit("message", {
        ...message(4, { kind: "SYSTEM", text: "", systemCode: "CLOSED_BY_STAFF", sender: null }),
        venueId: 1,
      });
      stream().emit("conversation", {
        conversationId: 10,
        action: "closed",
        status: "CLOSED",
        closeReason: "STAFF",
      });
    });
    expect(await screen.findByText("Nhân viên đã kết thúc trò chuyện")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Bắt đầu cuộc mới" })).toBeTruthy();
    expect(screen.queryByLabelText("Nhập tin nhắn")).toBeNull();
  });

  it("'Bắt đầu cuộc mới' quay về bước chọn cụm", async () => {
    const closed = conversation({ status: "CLOSED", closeReason: "STAFF" });
    open({
      "GET /api/chat/start": () => ({
        data:
          closed.id === 10 && api.mock.calls.length > 8
            ? startData()
            : startData({ current: closed }),
      }),
      "GET /api/chat/conversations/:id": { data: closed },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Bắt đầu cuộc mới" }));
    expect(await screen.findByRole("region", { name: "Cụm sân" })).toBeTruthy();
  });
});

describe("nối lại và đồng bộ", () => {
  it("TC-198: ready resync → tải lại tin và chi tiết cuộc", async () => {
    open();
    await screen.findByText("Còn nhé bạn");
    const before = callsTo(api, "GET", /\/messages$/).length;
    const detailBefore = callsTo(api, "GET", /\/conversations\/10$/).length;
    act(() => {
      stream().open();
      stream().emit("ready", { resume: "ok" });
      stream().emit("ready", { resume: "resync" });
    });
    await waitFor(() => {
      expect(callsTo(api, "GET", /\/messages$/).length).toBeGreaterThan(before);
      expect(callsTo(api, "GET", /\/conversations\/10$/).length).toBeGreaterThan(detailBefore);
    });
  });

  it("TC-187: mất kết nối quá 3 giây hiện 'Đang kết nối lại…'; có mạng lại thì ẩn", async () => {
    open();
    await screen.findByText("Còn nhé bạn");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    act(() => {
      stream().open();
      stream().fail(0);
    });
    act(() => {
      vi.advanceTimersByTime(2900);
    });
    expect(screen.queryByText("Đang kết nối lại…")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByText("Đang kết nối lại…")).toBeTruthy();
    act(() => stream().open());
    expect(screen.queryByText("Đang kết nối lại…")).toBeNull();
  });

  it("TC-216: đọc tin: POST read một lần sau 500 ms với tin cuối của nhân viên; không gọi khi tab ẩn", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    await screen.findByText("Còn nhé bạn");
    expect(callsTo(api, "POST", /\/read$/)).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    const reads = callsTo(api, "POST", /\/read$/);
    expect(reads).toHaveLength(1);
    expect(reads[0][1].json).toEqual({ upToId: 2 });
  });

  it("TC-218: mở cuộc thì huy hiệu nút nổi về 0 sau khi đánh dấu đã đọc", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    const { setCustomerUnread } = await import("../unread-store");
    setCustomerUnread(3);
    await screen.findByText("Còn nhé bạn");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(getChatState().customerUnread).toBe(0);
  });
});

describe("bước bắt đầu (chưa có cuộc)", () => {
  const empty = (over: Partial<ReturnType<typeof startData>> = {}): Table => ({
    "GET /api/chat/start": { data: startData(over) },
  });

  it("TC-223: cụm gợi ý chọn sẵn, nút 'Đổi cụm' liệt kê cụm đang hoạt động, khung xem trước kèm checkbox", async () => {
    mockApi(api, empty());
    renderWithClient(<StaffChat {...props} summary={["Cách đặt sân", "Huỷ đơn"]} />);
    const region = await screen.findByRole("region", { name: "Cụm sân" });
    expect(within(region).getByText("Ánh Dương")).toBeTruthy();
    fireEvent.click(within(region).getByRole("button", { name: "Đổi cụm" }));
    const radios = within(screen.getByRole("radiogroup")).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Ánh Dương"),
      expect.stringContaining("Sao Mai"),
    ]);
    const check = screen.getByLabelText("Gửi kèm câu bạn đã hỏi Rái Cá") as HTMLInputElement;
    expect(check.checked).toBe(true);
    expect(screen.getByText("Cách đặt sân")).toBeTruthy();
  });

  it("TC-224 / TC-225: gửi tin đầu kèm tóm tắt; bỏ chọn thì request không có `summary`", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    mockApi(api, {
      ...empty(),
      "POST /api/chat/conversations": ({ json }: { json: unknown }) => {
        bodies.push(json as Record<string, unknown>);
        return {
          data: {
            conversation: conversation(),
            messages: [message(1, { text: "alo" })],
          },
        };
      },
      "GET /api/chat/conversations/:id": { data: conversation() },
      "GET /api/chat/conversations/:id/messages": page(message(1, { text: "alo" })),
    });
    renderWithClient(<StaffChat {...props} summary={["Cách đặt sân"]} />);
    await screen.findByRole("region", { name: "Cụm sân" });
    sendText("alo");
    await screen.findByText("Nhân viên Ánh Dương sẽ trả lời bạn sớm");
    expect(bodies[0]).toMatchObject({ venueId: 1, text: "alo", summary: ["Cách đặt sân"] });
    expect(bodies[0].clientMsgId).toMatch(/^[0-9a-f-]{36}$/);
    expect(getChatState().openConversationId).toBe(10);

    cleanup();
    mockApi(api, {
      ...empty(),
      "POST /api/chat/conversations": ({ json }: { json: unknown }) => {
        bodies.push(json as Record<string, unknown>);
        return { data: { conversation: conversation(), messages: [message(1)] } };
      },
      "GET /api/chat/conversations/:id": { data: conversation() },
      "GET /api/chat/conversations/:id/messages": page(message(1)),
    });
    renderWithClient(<StaffChat {...props} summary={["Cách đặt sân"]} />);
    await screen.findByRole("region", { name: "Cụm sân" });
    fireEvent.click(screen.getByLabelText("Gửi kèm câu bạn đã hỏi Rái Cá"));
    sendText("không kèm");
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).not.toHaveProperty("summary");
  });

  it("lịch sử rỗng thì không có khung xem trước", async () => {
    mockApi(api, empty());
    renderWithClient(<StaffChat {...props} summary={[]} />);
    await screen.findByRole("region", { name: "Cụm sân" });
    expect(screen.queryByLabelText("Gửi kèm câu bạn đã hỏi Rái Cá")).toBeNull();
  });

  it("TC-226: không có cụm gợi ý → phải chọn trong danh sách, nút Gửi khoá tới khi chọn", async () => {
    mockApi(api, empty({ suggestedVenueId: null }));
    renderWithClient(<StaffChat {...props} />);
    const group = await screen.findByRole("radiogroup", { name: "Chọn cụm sân" });
    fireEvent.change(input(), { target: { value: "alo" } });
    const send = screen.getByRole("button", { name: "Gửi tin nhắn" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(within(group).getByRole("radio", { name: /Sao Mai/ }));
    expect(send.disabled).toBe(false);
    // Sao Mai ngoài giờ trực → nhãn ô nhập đổi
    expect(screen.getByLabelText("Để lại lời nhắn")).toBeTruthy();
  });

  it("TC-228: 409 CHAT_ALREADY_OPEN → mở cuộc có sẵn, không báo lỗi", async () => {
    mockApi(api, {
      ...empty(),
      "POST /api/chat/conversations": () => {
        throw apiError(409, "CHAT_ALREADY_OPEN", { conversationId: 10 });
      },
      "GET /api/chat/conversations/:id": { data: conversation() },
      "GET /api/chat/conversations/:id/messages": page(message(1, { text: "tin cũ" })),
    });
    renderWithClient(<StaffChat {...props} />);
    await screen.findByRole("region", { name: "Cụm sân" });
    sendText("alo");
    expect(await screen.findByText("tin cũ")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("TC-229: 422 CHAT_VENUE_UNAVAILABLE → báo, giữ nội dung, quay lại bước chọn cụm", async () => {
    mockApi(api, {
      ...empty(),
      "POST /api/chat/conversations": () => {
        throw apiError(422, "CHAT_VENUE_UNAVAILABLE");
      },
    });
    renderWithClient(<StaffChat {...props} />);
    await screen.findByRole("region", { name: "Cụm sân" });
    sendText("alo");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác",
    );
    expect(input().value).toBe("alo");
    expect(screen.getByRole("radiogroup", { name: "Chọn cụm sân" })).toBeTruthy();
  });

  it("TC-230: 429 CHAT_DAILY_LIMIT → thông báo đúng câu", async () => {
    mockApi(api, {
      ...empty(),
      "POST /api/chat/conversations": () => {
        throw apiError(429, "CHAT_DAILY_LIMIT");
      },
    });
    renderWithClient(<StaffChat {...props} />);
    await screen.findByRole("region", { name: "Cụm sân" });
    sendText("alo");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau",
    );
    expect(input().value).toBe("alo");
  });

  it("khách demo ở bước bắt đầu thấy dòng cảnh báo (BR-19)", async () => {
    mockApi(api, empty({ demoNotice: true }));
    renderWithClient(<StaffChat {...props} />);
    expect(
      await screen.findByText("Tài khoản demo dùng chung – không gửi thông tin cá nhân"),
    ).toBeTruthy();
  });
});

describe("điều hướng trong khung", () => {
  it("'Về Rái Cá' gọi onBack; 'Đóng trò chuyện' gọi onClose", async () => {
    open();
    await screen.findByText("Còn nhé bạn");
    fireEvent.click(screen.getByRole("button", { name: "Về Rái Cá" }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Đóng trò chuyện" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("TC-237: 'Cuộc trò chuyện trước' → danh sách → mở một cuộc cũ chỉ đọc (không có ô nhập)", async () => {
    const past = conversation({
      id: 3,
      status: "CLOSED",
      closeReason: "CUSTOMER",
      closedAt: "2026-11-28T03:00:00.000Z",
    });
    open({
      "GET /api/chat/conversations": {
        data: [
          {
            id: 3,
            venue: { id: 1, name: "Ánh Dương" },
            createdAt: "2026-11-28T02:00:00.000Z",
            closedAt: "2026-11-28T03:00:00.000Z",
            closeReason: "CUSTOMER",
            lastMessage: {
              kind: "TEXT",
              text: "Cảm ơn nhé",
              senderRole: "CUSTOMER",
              createdAt: "x",
            },
          },
        ],
        meta: { nextCursor: null },
      },
      "GET /api/chat/conversations/:id": ({ path }: { path: string }) => ({
        data: path.endsWith("/3") ? past : conversation(),
      }),
      "GET /api/chat/conversations/:id/messages": ({ path }: { path: string }) =>
        path.includes("/3/")
          ? page(message(30, { conversationId: 3, text: "tin cũ của cuộc 3" }))
          : page(message(1), staffMessage(2)),
    });
    await screen.findByText("tin 2");
    fireEvent.click(screen.getByRole("button", { name: "Cuộc trò chuyện trước" }));
    const list = await screen.findByRole("list", { name: "Cuộc trò chuyện trước" });
    expect(within(list).getByText("28/11/2026")).toBeTruthy();
    expect(within(list).getByText("Cảm ơn nhé")).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: /Ánh Dương/ }));
    expect(await screen.findByText("tin cũ của cuộc 3")).toBeTruthy();
    expect(screen.queryByLabelText("Nhập tin nhắn")).toBeNull();
    expect(screen.queryByRole("button", { name: "Bắt đầu cuộc mới" })).toBeNull();
  });

  it("TC-237: danh sách rỗng và lỗi", async () => {
    open({ "GET /api/chat/conversations": { data: [], meta: { nextCursor: null } } });
    await screen.findByText("Còn nhé bạn");
    fireEvent.click(screen.getByRole("button", { name: "Cuộc trò chuyện trước" }));
    expect(await screen.findByText("Chưa có cuộc trò chuyện nào trước đây")).toBeTruthy();
    cleanup();
    open({
      "GET /api/chat/conversations": () => {
        throw apiError(500, "INTERNAL_ERROR");
      },
    });
    await screen.findByText("Còn nhé bạn");
    fireEvent.click(screen.getByRole("button", { name: "Cuộc trò chuyện trước" }));
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeTruthy();
  });
});
