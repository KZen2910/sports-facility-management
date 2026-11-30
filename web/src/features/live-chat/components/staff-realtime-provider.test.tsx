// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, callsTo, mockApi, renderWithClient } from "../test-utils";
import { getChatState, resetChatState } from "../unread-store";
import { StaffRealtimeProvider, stripCount, titleWithCount } from "./staff-realtime-provider";

// live-chat TC-253..TC-255: huy hiệu số CUỘC chưa đọc, "(n)" ở đầu tiêu đề tab (không lặp), một luồng SSE
// cho mọi trang /staff, không âm thanh / thông báo của hệ điều hành.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});

const api = hoisted.apiFetch;
let unread = 2;

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  unread = 2;
  document.title = "Việc của tôi | Sports";
  api.mockReset();
  mockApi(api, {
    "GET /api/staff/inbox/unread": () => ({ data: { conversations: unread } }),
    "GET /api/staff/inbox/conversations": { data: [], meta: { page: 1, total: 0, totalPages: 0 } },
  });
});
afterEach(() => {
  cleanup();
  resetChatState();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("title helpers", () => {
  it("titleWithCount không lặp tiền tố; về 0 thì bỏ", () => {
    expect(titleWithCount("Hộp thư | Sports", 3)).toBe("(3) Hộp thư | Sports");
    expect(titleWithCount("(1) Hộp thư | Sports", 4)).toBe("(4) Hộp thư | Sports");
    expect(titleWithCount("(4) Hộp thư | Sports", 0)).toBe("Hộp thư | Sports");
    expect(stripCount("(12) a")).toBe("a");
    expect(stripCount("(không phải số) a")).toBe("(không phải số) a");
  });
});

describe("StaffRealtimeProvider", () => {
  it("TC-254: khởi tạo từ /api/staff/inbox/unread, MỘT EventSource cho mọi trang, hiển thị con", async () => {
    renderWithClient(
      <StaffRealtimeProvider>
        <p>nội dung trang</p>
      </StaffRealtimeProvider>,
    );
    expect(screen.getByText("nội dung trang")).toBeTruthy();
    await waitFor(() => expect(getChatState().staffUnread).toBe(2));
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.last.url).toBe("/api/chat/stream");
    // Không gọi API của khách
    expect(callsTo(api, "GET", /^\/api\/chat\//)).toHaveLength(0);
  });

  it("TC-253: tiêu đề tab thêm '(n) ', cập nhật khi số đổi, bỏ khi về 0, không lặp, giữ khi Next đổi tiêu đề", async () => {
    renderWithClient(<StaffRealtimeProvider>{null}</StaffRealtimeProvider>);
    await waitFor(() => expect(document.title).toBe("(2) Việc của tôi | Sports"));

    // Next đổi tiêu đề khi chuyển trang: tiền tố được dựng lại, không thành "(2) (2) …"
    act(() => {
      document.title = "Hộp thư | Sports";
    });
    await waitFor(() => expect(document.title).toBe("(2) Hộp thư | Sports"));

    unread = 3;
    act(() => {
      FakeEventSource.last.open();
      FakeEventSource.last.emit("message", {
        id: 5,
        conversationId: 1,
        kind: "TEXT",
        text: "alo",
        sender: { name: "Khách", role: "CUSTOMER" },
        clientMsgId: null,
        createdAt: "x",
        venueId: 1,
      });
    });
    await waitFor(() => expect(document.title).toBe("(3) Hộp thư | Sports"));
    expect(getChatState().staffUnread).toBe(3);

    unread = 0;
    act(() => {
      FakeEventSource.last.emit("read", { conversationId: 1, side: "staff", upToId: 5 });
    });
    await waitFor(() => expect(document.title).toBe("Hộp thư | Sports"));
  });

  it("sự kiện dồn dập chỉ tải lại số chưa đọc một lần (gộp 300 ms)", async () => {
    renderWithClient(<StaffRealtimeProvider>{null}</StaffRealtimeProvider>);
    await waitFor(() => expect(getChatState().staffUnread).toBe(2));
    const before = callsTo(api, "GET", /inbox\/unread$/).length;
    act(() => {
      for (let i = 0; i < 5; i += 1) {
        FakeEventSource.last.emit("conversation", {
          conversationId: i + 1,
          action: "created",
          status: "OPEN",
          closeReason: null,
        });
      }
    });
    await waitFor(() => expect(callsTo(api, "GET", /inbox\/unread$/).length).toBe(before + 1));
  });

  it("TC-255: không phát âm thanh, không xin quyền thông báo của hệ điều hành", async () => {
    const audio = vi.fn();
    const audioContext = vi.fn();
    const requestPermission = vi.fn();
    vi.stubGlobal("Audio", audio);
    vi.stubGlobal("AudioContext", audioContext);
    vi.stubGlobal("Notification", { requestPermission, permission: "default" });
    renderWithClient(<StaffRealtimeProvider>{null}</StaffRealtimeProvider>);
    await waitFor(() => expect(getChatState().staffUnread).toBe(2));
    act(() => {
      FakeEventSource.last.emit("message", {
        id: 6,
        conversationId: 1,
        kind: "TEXT",
        text: "alo",
        sender: { name: "Khách", role: "CUSTOMER" },
        clientMsgId: null,
        createdAt: "x",
        venueId: 1,
      });
    });
    expect(audio).not.toHaveBeenCalled();
    expect(audioContext).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("rời khỏi /staff: đóng luồng, xoá huy hiệu và trả lại tiêu đề", async () => {
    const view = renderWithClient(<StaffRealtimeProvider>{null}</StaffRealtimeProvider>);
    await waitFor(() => expect(document.title).toBe("(2) Việc của tôi | Sports"));
    view.unmount();
    expect(FakeEventSource.last.closed).toBe(true);
    expect(getChatState().staffUnread).toBe(0);
    expect(document.title).toBe("Việc của tôi | Sports");
  });
});
