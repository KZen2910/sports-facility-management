// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_TEXT } from "../answers/script";
import {
  DESKTOP,
  REDUCED,
  USERS,
  apiCard,
  errorResponse,
  jsonResponse,
  requestsOutsideAi,
  stubMatchMedia,
} from "../chat-test-utils";
import { HISTORY_STORAGE_KEY } from "../config";

// ai-assistant: khung chat với trợ lý AI (FE-3, FE-5, FE-6). Dựng bằng ChatWidget + chunk thật; mock:
// đường dẫn, useMe, chế độ nhân viên; fetch giả theo đường dẫn /api/ai/*. TC-075, 088, 091, 128, 129,
// 021, 030, 130, 131.

const hoisted = vi.hoisted(() => ({
  pathname: { value: "/venues/san-abc" },
  me: { value: { isPending: false, data: null as unknown } },
}));
vi.mock("next/navigation", () => ({ usePathname: () => hoisted.pathname.value }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me.value }));
vi.mock("./staff-chat-loader", async () => {
  const { createElement } = await import("react");
  return {
    StaffChat: (props: { summary: string[]; onBack: () => void }) =>
      createElement("div", {
        "data-testid": "staff-chat",
        "data-summary": JSON.stringify(props.summary),
      }),
  };
});

import { ChatWidget } from "./chat-widget";

vi.setConfig({ testTimeout: 30_000 });

const quota = (remaining: number) => ({
  limit: 30,
  remaining,
  // luôn ở tương lai để test không hỏng khi qua ngày
  resetAt: new Date(Date.now() + 86_400_000).toISOString(),
});
const statusBody = (available: boolean, remaining = 25, reason: string | null = null) =>
  jsonResponse({
    data: { available, reason, quota: available ? quota(remaining) : null },
  });
const aiBody = (patch: Record<string, unknown> = {}, remaining = 24) =>
  jsonResponse({
    data: {
      kind: "ai",
      text: "Tối mai còn 3 sân pickleball trống.",
      links: [{ type: "venue", slug: "san-abc", label: "Xem sân ABC" }],
      action: null,
      card: null,
      ...patch,
    },
    meta: { quota: quota(remaining) },
  });

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn>;
const handlers: Record<string, Handler> = {};
const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body));
const callsTo = (suffix: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix));

beforeAll(async () => {
  await import("./chat-panel");
});

beforeEach(() => {
  sessionStorage.clear();
  hoisted.pathname.value = "/venues/san-abc";
  hoisted.me.value = { isPending: false, data: null };
  for (const key of Object.keys(handlers)) delete handlers[key];
  handlers["/api/ai/status"] = () => statusBody(true);
  fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    for (const [suffix, handler] of Object.entries(handlers)) {
      if (String(url).endsWith(suffix) || String(url).includes(suffix)) return handler(url, init);
    }
    throw new Error(`fetch không mong đợi: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  stubMatchMedia({ [DESKTOP]: true, [REDUCED]: true });
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.stubGlobal("scrollTo", () => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const input = () => screen.getByLabelText("Nhập câu hỏi cho Rái Cá") as HTMLInputElement;
const messages = () => within(screen.getByRole("list", { name: "Tin nhắn" }));
const menu = () => within(screen.getByRole("list", { name: "Câu hỏi gợi ý" }));
const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

async function openChat(user: unknown = null) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  hoisted.me.value = { isPending: false, data: user };
  render(<ChatWidget />);
  fireEvent.click(screen.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }));
  for (let i = 0; i < 20 && !screen.queryByLabelText("Nhập câu hỏi cho Rái Cá"); i += 1) {
    await flush();
  }
  await flush(); // status
}
const send = async (text: string) => {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.keyDown(input(), { key: "Enter" });
  await flush(1000);
};

describe("AI tắt / không áp dụng (TC-075, AC-06.1)", () => {
  it.each([
    ["OFF", "guest", null, "OFF"],
    ["BUDGET", "guest", null, "BUDGET"],
  ])("status %s: widget như bước 15–17, không gọi /ask", async (_name, _who, user, reason) => {
    handlers["/api/ai/status"] = () => statusBody(false, 0, reason);
    await openChat(user);
    expect(input().placeholder).toBe("Nhập câu hỏi…");
    expect(screen.queryByText(/Trả lời bởi AI/)).toBeNull();
    await send("câu gì đó không khớp");
    expect(messages().getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(callsTo("/api/ai/ask")).toHaveLength(0);
  });

  it("status lỗi (mạng / 500) → cũng như AI tắt, không văng lỗi", async () => {
    handlers["/api/ai/status"] = () => errorResponse(500, "INTERNAL_ERROR");
    await openChat();
    expect(input().placeholder).toBe("Nhập câu hỏi…");
    await send("câu gì đó không khớp");
    expect(messages().getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(callsTo("/api/ai/ask")).toHaveLength(0);
  });

  it("audience đổi, status mới available:false → dòng 'Trả lời bởi AI' biến mất, câu hỏi đi soạn sẵn", async () => {
    const view = await (async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      hoisted.me.value = { isPending: false, data: null };
      const r = render(<ChatWidget />);
      fireEvent.click(screen.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }));
      for (let i = 0; i < 20 && !screen.queryByLabelText("Nhập câu hỏi cho Rái Cá"); i += 1) {
        await flush();
      }
      await flush();
      return r;
    })();
    expect(screen.getByText(/Trả lời bởi AI/)).toBeTruthy();
    handlers["/api/ai/status"] = () => statusBody(false, 0, "BUDGET");
    hoisted.me.value = { isPending: false, data: USERS.customer };
    view.rerender(<ChatWidget />);
    await flush();
    expect(screen.queryByText(/Trả lời bởi AI/)).toBeNull();
    expect(input().placeholder).toBe("Nhập câu hỏi…");
    await send("câu gì đó không khớp");
    expect(messages().getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(callsTo("/api/ai/ask")).toHaveLength(0);
  });

  it.each([
    ["nhân viên", USERS.staff],
    ["Quản lý", USERS.admin],
  ])("%s (ROLE): không gọi cả /status lẫn /ask, không dấu hiệu AI", async (_name, user) => {
    await openChat(user);
    expect(input().placeholder).toBe("Nhập câu hỏi…");
    expect(screen.queryByText(/Trả lời bởi AI/)).toBeNull();
    await send("câu gì đó không khớp");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AI bật: ô nhập và hỏi đáp (TC-130, TC-131, TC-128, TC-129)", () => {
  it("TC-130: placeholder AI, dòng 'có thể sai', giới hạn 200 ký tự; bấm menu đi soạn sẵn, không gọi /ask", async () => {
    await openChat();
    expect(input().placeholder).toBe("Hỏi Rái Cá về sân, giờ trống, giá…");
    expect(
      screen.getByText(/Trả lời bởi AI, có thể sai. Kiểm tra thẻ trước khi xác nhận/),
    ).toBeTruthy();
    expect(input().maxLength).toBe(200);
    fireEvent.click(menu().getByRole("button", { name: "Chính sách huỷ đơn" }));
    await flush(1000);
    expect(messages().getByText(/ít nhất 24 giờ trước giờ chơi/)).toBeTruthy();
    expect(callsTo("/api/ai/ask")).toHaveLength(0);
    expect(callsTo("/api/ai/status")).toHaveLength(1);
  });

  it("TC-131: gõ chữ → /ask nhận ≤ 10 tin (tin cuối là user, tin assistant ≤ 1000); hiện chữ + liên kết", async () => {
    handlers["/api/ai/ask"] = () => aiBody();
    await openChat();
    await send("tối mai còn sân pickleball không");
    expect(callsTo("/api/ai/ask")).toHaveLength(1);
    const { messages: sent } = bodyOf(callsTo("/api/ai/ask")[0]);
    expect(sent.length).toBeLessThanOrEqual(10);
    expect(sent[sent.length - 1]).toEqual({
      role: "user",
      text: "tối mai còn sân pickleball không",
    });
    for (const m of sent.filter((x: { role: string }) => x.role === "assistant")) {
      expect(m.text.length).toBeLessThanOrEqual(1000);
    }
    expect(messages().getByText("Tối mai còn 3 sân pickleball trống.")).toBeTruthy();
    expect(
      messages()
        .getByRole("link", { name: /Xem sân ABC/ })
        .getAttribute("href"),
    ).toBe("/venues/san-abc");
    // câu hỏi tiếp theo gửi kèm cả lượt trước (tin AI gửi dưới dạng chữ)
    await send("còn khung 19:00 không");
    const second = bodyOf(callsTo("/api/ai/ask")[1]).messages as { role: string; text: string }[];
    expect(second.map((m) => m.role)).toEqual(["assistant", "user", "assistant", "user"]);
    expect(second[2].text).toBe("Tối mai còn 3 sân pickleball trống.");
  });

  it("TC-129: rỗng (lời chào + menu) → đang tải → có dữ liệu", async () => {
    let release!: (r: Response) => void;
    handlers["/api/ai/ask"] = () => new Promise<Response>((resolve) => (release = resolve));
    await openChat();
    // rỗng: lời chào + menu
    expect(messages().getByText(/Chào bạn, mình là Rái Cá/)).toBeTruthy();
    expect(menu().getAllByRole("button").length).toBeGreaterThan(0);
    // đang tải (TC-128): Rái Cá "đang nghĩ" tới khi có phản hồi, lâu hơn 400 ms
    await send("tối mai còn sân không");
    await flush(5000);
    expect(screen.getByTestId("thinking")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Câu hỏi gợi ý" })).toBeNull();
    // có dữ liệu
    release(aiBody());
    await flush(1000);
    expect(screen.queryByTestId("thinking")).toBeNull();
    expect(messages().getByText("Tối mai còn 3 sân pickleball trống.")).toBeTruthy();
  });

  it("TC-128: hỏi câu mới khi câu trước chưa có phản hồi → huỷ yêu cầu cũ, chỉ hiện một câu trả lời", async () => {
    const signals: AbortSignal[] = [];
    handlers["/api/ai/ask"] = (_url, init) => {
      signals.push(init.signal as AbortSignal);
      return signals.length === 1
        ? new Promise<Response>(() => undefined)
        : aiBody({ text: "Câu trả lời thứ hai", links: [] });
    };
    await openChat();
    await send("câu thứ nhất");
    await send("câu thứ hai");
    expect(signals[0].aborted).toBe(true);
    expect(messages().getByText("Câu trả lời thứ hai")).toBeTruthy();
    expect(messages().getAllByText(/Câu trả lời/)).toHaveLength(1);
  });

  it("TC-129 (lỗi): API lỗi → câu tiếng Việt + menu còn đó (đường thử lại); câu sau gọi AI lại", async () => {
    handlers["/api/ai/ask"] = () => errorResponse(503, "AI_UNAVAILABLE", { reason: "UPSTREAM" });
    await openChat();
    await send("tối mai còn sân không");
    expect(
      messages().getByText("Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé"),
    ).toBeTruthy();
    expect(menu().getAllByRole("button").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/503|AI_UNAVAILABLE|UPSTREAM/);
    handlers["/api/ai/ask"] = () => aiBody({ text: "Đã phục hồi", links: [] });
    await send("hỏi lại nhé");
    expect(messages().getByText("Đã phục hồi")).toBeTruthy();
    expect(callsTo("/api/ai/ask")).toHaveLength(2);
  });
});

describe("Lỗi của /ask (TC-088)", () => {
  it.each([
    [
      "429 AI_QUOTA_EXCEEDED",
      () => errorResponse(429, "AI_QUOTA_EXCEEDED", { resetAt: "2026-12-10T17:00:00.000Z" }),
      "Bạn đã dùng hết lượt hỏi Rái Cá AI hôm nay. Bạn vẫn có thể chọn câu hỏi bên dưới",
    ],
    [
      "429 TOO_MANY_REQUESTS",
      () => errorResponse(429, "TOO_MANY_REQUESTS"),
      "Bạn hỏi nhanh quá, đợi một chút rồi hỏi tiếp nhé",
    ],
    [
      "mất mạng",
      () => {
        throw new TypeError("Failed to fetch");
      },
      "Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé",
    ],
    [
      "phản hồi hỏng",
      () => jsonResponse({ data: { kind: "ai" } }),
      "Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé",
    ],
  ])("%s → đúng câu tiếng Việt + menu, không mã kỹ thuật", async (_name, handler, text) => {
    handlers["/api/ai/ask"] = handler;
    await openChat();
    await send("tối mai còn sân không");
    expect(messages().getByText(text)).toBeTruthy();
    expect(menu().getAllByRole("button").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/429|NETWORK|TOO_MANY|INVALID/);
  });

  it("quá 20 giây phía web → câu 'tạm nghỉ', yêu cầu bị huỷ", async () => {
    let aborted = false;
    handlers["/api/ai/ask"] = (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    await openChat();
    await send("tối mai còn sân không");
    await flush(20_000);
    expect(aborted).toBe(true);
    expect(
      messages().getByText("Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé"),
    ).toBeTruthy();
  });

  it("401 SESSION_EXPIRED → mời đăng nhập có nút Đăng nhập quay lại trang đang xem", async () => {
    handlers["/api/ai/ask"] = () => errorResponse(401, "SESSION_EXPIRED");
    await openChat(USERS.customer);
    await send("đơn của tôi");
    expect(messages().getByText("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại")).toBeTruthy();
    expect(messages().getByRole("link", { name: "Đăng nhập" }).getAttribute("href")).toMatch(
      /^\/login\?next=/,
    );
  });
});

describe("Số lượt còn lại (TC-091)", () => {
  it("chỉ nhắc khi còn ≤ 3 lượt; cập nhật sau mỗi câu; hết lượt vẫn gõ được và có menu", async () => {
    handlers["/api/ai/status"] = () => statusBody(true, 5);
    handlers["/api/ai/ask"] = () => aiBody({ links: [] }, 3);
    await openChat();
    expect(screen.queryByText(/lượt hỏi AI hôm nay/)).toBeNull();
    await send("câu một");
    expect(screen.getByText("Còn 3 lượt hỏi AI hôm nay")).toBeTruthy();
    handlers["/api/ai/ask"] = () => aiBody({ links: [] }, 0);
    await send("câu hai");
    expect(screen.getByText("Bạn đã hết lượt hỏi AI hôm nay")).toBeTruthy();
    // hết lượt đã biết: không gọi mạng nữa, hiện câu hết lượt + menu
    await send("câu ba");
    expect(callsTo("/api/ai/ask")).toHaveLength(2);
    expect(
      messages().getByText(
        "Bạn đã dùng hết lượt hỏi Rái Cá AI hôm nay. Bạn vẫn có thể chọn câu hỏi bên dưới",
      ),
    ).toBeTruthy();
    expect(menu().getAllByRole("button").length).toBeGreaterThan(0);
    expect(input().disabled).toBe(false);
  });

  it("status trả remaining 0 (available true) → nhắc hết lượt ngay khi mở khung", async () => {
    handlers["/api/ai/status"] = () => statusBody(true, 0);
    await openChat();
    expect(screen.getByText("Bạn đã hết lượt hỏi AI hôm nay")).toBeTruthy();
    await send("câu gì đó");
    expect(callsTo("/api/ai/ask")).toHaveLength(0);
  });
});

describe("Nút hành động và tóm tắt cho nhân viên (TC-021, TC-030)", () => {
  it("TC-021: action handoff → nút 'Gặp nhân viên'; tóm tắt chỉ ≤ 5 câu khách gõ, không có chữ AI / thẻ / đơn", async () => {
    handlers["/api/ai/ask"] = () =>
      aiBody({
        text: "Mình chuyển bạn sang nhân viên nhé. Mã đơn #000123 của bạn đang chờ.",
        links: [],
        action: "handoff",
      });
    await openChat(USERS.customer);
    for (const q of [
      "câu 1",
      "câu 2",
      "câu 3",
      "câu 4",
      "câu 5",
      "câu 6",
      "cho tôi gặp nhân viên",
    ]) {
      await send(q);
    }
    fireEvent.click(
      messages().getAllByRole("button", { name: "Gặp nhân viên" }).at(-1) as HTMLElement,
    );
    await flush();
    const summary = JSON.parse(
      screen.getByTestId("staff-chat").getAttribute("data-summary") ?? "[]",
    ) as string[];
    expect(summary).toEqual(["câu 3", "câu 4", "câu 5", "câu 6", "cho tôi gặp nhân viên"]);
    expect(summary.join(" ")).not.toMatch(/Mã đơn|chuyển bạn|#000123/);
  });

  it("TC-021 (a): vãng lai bấm 'Gặp nhân viên' vào luồng live-chat (khung nhân viên tự mời đăng nhập)", async () => {
    handlers["/api/ai/ask"] = () => aiBody({ links: [], action: "handoff" });
    await openChat();
    await send("cho tôi gặp nhân viên");
    fireEvent.click(messages().getByRole("button", { name: "Gặp nhân viên" }));
    await flush();
    expect(screen.getByTestId("staff-chat")).toBeTruthy();
  });

  it("TC-030: action login → nút Đăng nhập tới /login?next=<trang hiện tại>", async () => {
    window.history.pushState({}, "", "/venues/san-abc");
    handlers["/api/ai/ask"] = () =>
      aiBody({ text: "Bạn cần đăng nhập để xem đơn.", links: [], action: "login" });
    await openChat();
    await send("đơn của tôi");
    const link = messages().getByRole("link", { name: "Đăng nhập" });
    expect(link.getAttribute("href")).toBe("/login?next=%2Fvenues%2Fsan-abc");
  });
});

describe("Thẻ xác nhận trong khung chat (FE-5, FE-6)", () => {
  const card = (patch: Record<string, unknown> = {}) => apiCard(patch);

  it("hỏi → thẻ → Xác nhận đặt → 'Đã đặt' + Xem đơn; trạng thái thẻ lưu vào lịch sử", async () => {
    handlers["/api/ai/ask"] = () =>
      aiBody({
        text: "Mình đã chuẩn bị đề xuất, bạn bấm Xác nhận trên thẻ nhé.",
        links: [],
        card: card(),
      });
    handlers["/confirm"] = () =>
      jsonResponse({ data: { card: card({ status: "DONE", bookingId: 77 }), booking: {} } });
    await openChat(USERS.customer);
    await send("đặt sân 2 tối mai 18h");
    const group = screen.getByRole("group", { name: "Đề xuất đặt sân" });
    expect(within(group).getByText(/^120\.000\s₫$/)).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: "Xác nhận đặt" }));
    await flush();
    expect(within(group).getByText("Đã đặt")).toBeTruthy();
    expect(callsTo("/confirm")).toHaveLength(1);
    const saved = JSON.parse(sessionStorage.getItem(HISTORY_STORAGE_KEY) ?? "{}");
    const aiMessage = saved.messages.find((m: { kind: string }) => m.kind === "ai");
    expect(aiMessage.ai.card.status).toBe("DONE");
  });

  it("'Bắt đầu lại' gọi dismiss cho thẻ còn PENDING rồi xoá lịch sử", async () => {
    sessionStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({
        v: 2,
        owner: "u:5",
        messages: [
          { id: 0, from: "user", text: "đặt sân" },
          {
            id: 1,
            from: "bot",
            kind: "ai",
            intentId: null,
            ai: { text: "Bấm xác nhận nhé", links: [], action: null, card: card() },
          },
        ],
      }),
    );
    handlers["/dismiss"] = () => jsonResponse(null, 204);
    await openChat(USERS.customer);
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu lại" }));
    await flush();
    expect(callsTo("/dismiss")).toHaveLength(1);
    expect(String(callsTo("/dismiss")[0][0])).toBe(`/api/ai/proposals/${apiCard().id}/dismiss`);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
  });

  it("mở lại từ sessionStorage: thẻ quá hạn vẫn khoá, thẻ còn hạn bấm được", async () => {
    const seed = (id: number, expiresAt: string) => ({
      id,
      from: "bot",
      kind: "ai",
      intentId: null,
      ai: { text: `Đề xuất ${id}`, links: [], action: null, card: card({ expiresAt }) },
    });
    sessionStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({
        v: 2,
        owner: "u:5",
        messages: [
          { id: 0, from: "user", text: "đặt sân" },
          seed(1, new Date(Date.now() - 60_000).toISOString()),
          { id: 2, from: "user", text: "đặt nữa" },
          seed(3, new Date(Date.now() + 60_000).toISOString()),
        ],
      }),
    );
    await openChat(USERS.customer);
    expect(screen.getAllByRole("button", { name: "Xác nhận đặt" })).toHaveLength(1);
    expect(screen.getByText("Đề xuất đã hết hạn, bạn hỏi lại nhé")).toBeTruthy();
  });

  it("TC-126: chữ của bot chỉ render dạng text; link ngoài `links` không xuất hiện", async () => {
    const evil = "<script>alert(1)</script> <b>x</b> **đậm** [a](http://evil.com) https://evil.com";
    handlers["/api/ai/ask"] = () => aiBody({ text: evil, links: [] });
    await openChat();
    await send("hỏi gì đó");
    expect(messages().getByText(evil)).toBeTruthy();
    expect(document.querySelector("script, b")).toBeNull();
    expect(messages().queryAllByRole("link")).toHaveLength(0);
  });

  it("liên kết sai (slug lạ, đường dẫn ngoài allowlist) bị bỏ, hợp lệ còn", async () => {
    handlers["/api/ai/ask"] = () =>
      aiBody({
        links: [
          { type: "venue", slug: "../admin", label: "Sai" },
          { type: "path", href: "/admin", label: "Admin" },
          { type: "path", href: "/account/bookings", label: "Mở Đơn của tôi" },
        ],
      });
    await openChat(USERS.customer);
    await send("đơn của tôi");
    const links = messages().getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/account/bookings"]);
  });
});

describe("TC-076: không gọi mạng ngoài /api/ai/*", () => {
  it("khách vãng lai dùng menu: chỉ có lời gọi /api/ai/status", async () => {
    await openChat();
    fireEvent.click(menu().getByRole("button", { name: "Liên hệ" }));
    await flush(1000);
    expect(requestsOutsideAi(fetchMock)).toEqual([]);
  });
});
