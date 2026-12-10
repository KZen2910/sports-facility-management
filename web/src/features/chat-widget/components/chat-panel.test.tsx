// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MORE_PROMPT, FALLBACK_TEXT } from "../answers/script";
import { INTENTS } from "../answers/script";
import { HISTORY_STORAGE_KEY } from "../config";
import { DESKTOP, REDUCED, USERS, requestsOutsideAi, stubMatchMedia } from "../chat-test-utils";
import { getTourState, resetTourState } from "@/features/guided-tours/tour-store";

// chat-widget: khung chat thật (tầng 1) dựng bằng ChatWidget + chunk thật. Mock: đường dẫn, useMe.

const hoisted = vi.hoisted(() => ({
  pathname: { value: "/venues" },
  me: { value: { isPending: false, data: null as unknown } },
}));
vi.mock("next/navigation", () => ({ usePathname: () => hoisted.pathname.value }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me.value }));

// Danh sách bài hướng dẫn (chunk lười của guided-tours) được thay bằng bản giả: test ở đây chỉ kiểm việc MỞ chế độ
vi.mock("@/features/guided-tours/components/tour-list", async () => {
  const { createElement } = await import("react");
  return { default: () => createElement("p", { "data-testid": "tour-list" }, "danh sách bài giả") };
});

// Chế độ nhân viên (tầng 1b) được thay bằng khung giả: test ở đây chỉ kiểm việc CHUYỂN chế độ
vi.mock("./staff-chat-loader", async () => {
  const { createElement } = await import("react");
  return {
    StaffChat: (props: {
      venueSlug: string | null;
      summary: string[];
      onBack: () => void;
      loginHref: string;
    }) =>
      createElement(
        "div",
        {
          "data-testid": "staff-chat",
          "data-slug": props.venueSlug ?? "",
          "data-summary": JSON.stringify(props.summary),
        },
        createElement("button", { type: "button", onClick: props.onBack }, "Về Rái Cá giả"),
      ),
  };
});

import { ChatWidget } from "./chat-widget";

// Các test chạy hẹn giờ giả theo từng bước nên chậm khi cả bộ test chạy song song
vi.setConfig({ testTimeout: 30_000 });

let media: ReturnType<typeof stubMatchMedia>;

// Nạp sẵn chunk khung chat để import() xong bằng microtask (không cần timer thật khi dùng fake timers)
beforeAll(async () => {
  await import("./chat-panel");
});

beforeEach(() => {
  sessionStorage.clear();
  hoisted.pathname.value = "/venues";
  hoisted.me.value = { isPending: false, data: null };
  media = stubMatchMedia({ [DESKTOP]: true });
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.stubGlobal("scrollTo", () => {});
  // jsdom không có WebGL: getContext trả null (không in lỗi "not implemented") → linh vật 2.5D
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const launcher = (hidden = false) =>
  screen.getByRole("button", { name: "Mở trò chuyện với Rái Cá", hidden });
const input = () => screen.getByLabelText("Nhập câu hỏi cho Rái Cá") as HTMLInputElement;
const menuNames = () =>
  within(screen.getByRole("list", { name: "Câu hỏi gợi ý" }))
    .getAllByRole("button")
    .map((b) => b.textContent);
const messages = () => within(screen.getByRole("list", { name: "Tin nhắn" }));
// Chia nhỏ từng 100ms, mỗi bước một act: React phải render xong (effect tạo hẹn giờ mới) giữa các bước
const tick = async (ms: number) => {
  for (let left = ms; left > 0; left -= 100) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(100, left));
    });
  }
  if (ms === 0) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
};

async function openChat(user: unknown = null) {
  hoisted.me.value = { isPending: false, data: user };
  const view = render(<ChatWidget />);
  fireEvent.click(launcher());
  if (vi.isFakeTimers()) {
    for (let i = 0; i < 20 && !screen.queryByLabelText("Nhập câu hỏi cho Rái Cá"); i += 1)
      await tick(0);
  } else {
    await screen.findByLabelText("Nhập câu hỏi cho Rái Cá");
  }
  return view;
}
// Chọn trong menu câu hỏi gợi ý (nút icon "Hướng dẫn sử dụng" ở đầu khung trùng tên với mục menu cùng tên)
const ask = (label: string) =>
  fireEvent.click(
    within(screen.getByRole("list", { name: "Câu hỏi gợi ý" })).getByRole("button", {
      name: label,
    }),
  );
const send = (text: string) => {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.keyDown(input(), { key: "Enter" });
};
const cancelAnswer = INTENTS.find((i) => i.id === "cancel-policy")?.answer ?? "";

describe("mở khung, vai trò, focus (TC-015, 016, 019, 023, 036, 042, 166, 169, 170)", () => {
  it("máy tính: hộp thoại có tên, header, focus vào ô nhập, lời chào + menu khách, không h1", async () => {
    await openChat();
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Trò chuyện với Rái Cá");
    expect(within(dialog).getByText("Rái Cá")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Đóng trò chuyện" })).toBeTruthy();
    expect(document.activeElement).toBe(input());
    expect(
      messages().getByText("Chào bạn, mình là Rái Cá! Bạn cần mình giúp gì nào?"),
    ).toBeTruthy();
    expect(menuNames()).toEqual([
      "Cách đặt sân",
      "Đặt định kỳ",
      "Chính sách huỷ đơn",
      "Mã QR check-in",
      "Giờ mở cửa và giá",
      "Liên hệ",
      "Hướng dẫn sử dụng",
      "Gặp nhân viên",
    ]);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    const list = screen.getByRole("list", { name: "Tin nhắn" });
    expect(list.getAttribute("aria-live")).toBeNull();
    expect(list.getAttribute("role")).toBeNull();
    // nền trang không bị aria-hidden ở chế độ không modal (AC-01.2)
    expect(launcher().closest("[aria-hidden='true']")).toBeNull();
  });

  it("đăng nhập: chào bằng tên; NV 10 mục, QL 10 mục, mục riêng đứng trước", async () => {
    await openChat(USERS.customer);
    expect(messages().getByText(/^Chào Nguyễn Văn An, mình là Rái Cá!/)).toBeTruthy();
    expect(menuNames()).toHaveLength(8);
    cleanup();
    sessionStorage.clear();
    await openChat(USERS.staff);
    expect(menuNames().slice(0, 2)).toEqual(["Quét mã QR check-in", "Việc của tôi"]);
    expect(menuNames()).toHaveLength(10);
    cleanup();
    sessionStorage.clear();
    await openChat(USERS.admin);
    expect(menuNames().slice(0, 2)).toEqual(["Sửa bảng giá", "Giao việc trên Kanban"]);
    expect(menuNames()).toHaveLength(10);
  });

  it("TC-019: dưới 640px là modal: phần còn lại bị aria-hidden", async () => {
    media.set(DESKTOP, false);
    await openChat();
    expect(launcher(true).closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("BUG-CW-01: < 640px khoá cuộn trang sau (data-scroll-locked trên body); >= 640px không khoá", async () => {
    media.set(DESKTOP, false);
    await openChat();
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Đóng trò chuyện" }));
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);
    cleanup();
    media.set(DESKTOP, true);
    await openChat();
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);
  });

  it("TC-166: thứ tự Tab: Bắt đầu lại, Đóng, nút liên kết, menu, ô nhập, Gửi; không tabindex dương", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    await openChat();
    ask("Chính sách huỷ đơn");
    await tick(400 + 12000);
    const dialog = screen.getByRole("dialog");
    const focusables = [...dialog.querySelectorAll<HTMLElement>("button, a[href], input")].filter(
      (el) => !(el as HTMLButtonElement).disabled,
    );
    const names = focusables.map((el) => el.getAttribute("aria-label") ?? el.textContent ?? "");
    // guided-tours AC-01.1: "Hướng dẫn sử dụng" đứng trước "Bắt đầu lại" (slot actions)
    expect(names.slice(0, 5)).toEqual([
      "Hướng dẫn sử dụng",
      "Bắt đầu lại",
      "Đóng trò chuyện",
      expect.stringContaining("Xem chính sách huỷ đơn"),
      expect.stringContaining("Mở Đơn của tôi"),
    ]);
    expect(names[5]).toBe("Cách đặt sân");
    // nút Gửi bị khoá khi ô nhập rỗng nên không nằm trong thứ tự Tab
    expect(names.slice(-2)).toEqual(["Gặp nhân viên", ""]);
    expect(screen.getByRole("button", { name: "Gửi câu hỏi" })).toHaveProperty("disabled", true);
    expect(dialog.querySelector("[tabindex]:not([tabindex='-1']):not([tabindex='0'])")).toBeNull();
  });

  it("TC-032: useMe đang chờ thì hiện khung chờ, chưa có menu", async () => {
    hoisted.me.value = { isPending: true, data: null };
    render(<ChatWidget />);
    fireEvent.click(launcher());
    await act(async () => {});
    expect(screen.getByRole("status").textContent).toContain("Đang tải khung chat");
    expect(screen.queryByRole("list", { name: "Câu hỏi gợi ý" })).toBeNull();
  });

  it("TC-034: đăng xuất khi đang mở thì về menu khách", async () => {
    const view = await openChat(USERS.staff);
    expect(menuNames()).toHaveLength(10);
    hoisted.me.value = { isPending: false, data: null };
    view.rerender(<ChatWidget />);
    expect(menuNames()).toHaveLength(8);
    expect(screen.queryByRole("button", { name: "Việc của tôi" })).toBeNull();
  });
});

describe("đóng khung (TC-021, 022)", () => {
  it("Esc đóng, focus về nút nổi", async () => {
    await openChat();
    fireEvent.change(input(), { target: { value: "chữ dở" } });
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(launcher());
  });

  it("nút Đóng trò chuyện đóng, aria-expanded false", async () => {
    await openChat();
    fireEvent.click(screen.getByRole("button", { name: "Đóng trò chuyện" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(launcher().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(launcher());
  });

  it("TC-017: bấm ra ngoài khung (máy tính) không đóng", async () => {
    await openChat();
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("TC-028: đổi qua ngưỡng 640px khi đang mở: dựng lại Dialog, hội thoại giữ nguyên", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    await openChat();
    ask("Liên hệ");
    await tick(400 + 6000);
    const count = messages().getAllByRole("listitem").length;
    media.set(DESKTOP, false);
    await tick(10);
    expect(messages().getAllByRole("listitem")).toHaveLength(count);
    expect(launcher(true).closest("[aria-hidden='true']")).not.toBeNull();
  });
});

describe("hỏi và trả lời (TC-045, 053, 062, 084, 116, 125, 126, 167, 168)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  });

  it("menu: câu hỏi hiện ngay, nghĩ 400ms, chữ chạy dần ~40 ký tự/giây, link + prompt + menu sau khi xong, đọc đúng 1 lần", async () => {
    await openChat();
    const live = document.querySelector("[aria-live='polite']") as HTMLElement;
    let changes = 0;
    new MutationObserver((records) => {
      for (const r of records) changes += r.addedNodes.length;
    }).observe(live, { childList: true, subtree: true });
    // bỏ lời chào (đã được đọc lúc mở)
    await tick(0);
    changes = 0;

    ask("Chính sách huỷ đơn");
    expect(messages().getByText("Chính sách huỷ đơn")).toBeTruthy();
    expect(screen.getByTestId("thinking")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Câu hỏi gợi ý" })).toBeNull();

    await tick(399);
    expect(screen.queryByTestId("thinking")).not.toBeNull();
    await tick(2);
    expect(screen.queryByTestId("thinking")).toBeNull();
    const typing = document.querySelector("[data-typing='true']");
    expect(typing?.getAttribute("aria-hidden")).toBe("true");

    // 1 giây ≈ 40 ký tự
    await tick(1000);
    const shown = (typing?.querySelector("span")?.textContent ?? "").length;
    expect(shown).toBeGreaterThan(35);
    expect(shown).toBeLessThan(46);
    expect(changes).toBe(0);
    expect(screen.queryByRole("link", { name: /Xem chính sách huỷ đơn/ })).toBeNull();

    await tick((cancelAnswer.length / 40) * 1000);
    expect(changes).toBe(1);
    expect(live.textContent).toContain("ít nhất 24 giờ");
    expect(live.textContent).toContain("Có liên kết: Xem chính sách huỷ đơn, Mở Đơn của tôi.");
    expect(screen.getByRole("link", { name: /Xem chính sách huỷ đơn/ }).getAttribute("href")).toBe(
      "/chinh-sach-huy-don",
    );
    expect(screen.getByText(MORE_PROMPT)).toBeTruthy();
    expect(menuNames()).toHaveLength(8);
    expect(document.querySelector("[data-typing='true']")).toBeNull();
  });

  it("random = 1 thì nghĩ 800ms", async () => {
    vi.spyOn(Math, "random").mockReturnValue(1);
    await openChat();
    ask("Liên hệ");
    await tick(799);
    expect(screen.queryByTestId("thinking")).not.toBeNull();
    await tick(2);
    expect(screen.queryByTestId("thinking")).toBeNull();
  });

  it("bấm vào tin đang chạy thì hiện hết ngay", async () => {
    await openChat();
    ask("Cách đặt sân");
    await tick(500);
    fireEvent.click(document.querySelector("[data-typing='true']") as HTMLElement);
    expect(document.querySelector("[data-typing='true']")).toBeNull();
    expect(screen.getByRole("link", { name: /Tìm cụm sân/ })).toBeTruthy();
    expect(messages().getByText(/Đăng nhập \(nếu chưa\)/)).toBeTruthy();
  });

  it("TC-084 / TC-062: hỏi tiếp khi đang chạy: tin cũ hiện đủ, chỉ một câu trả lời mới", async () => {
    await openChat();
    ask("Liên hệ");
    await tick(500);
    send("giờ mở cửa");
    await tick(450 + 15000);
    const bots = messages()
      .getAllByRole("listitem")
      .filter((li) => li.getAttribute("data-from") === "bot");
    // lời chào + câu trả lời đầu (đã hiện đủ khi bị ngắt) + đúng một câu trả lời cho câu cuối
    expect(bots).toHaveLength(3);
    expect(bots[1].textContent).toContain("Địa chỉ và giờ mở cửa bạn xem");
    expect(bots[2].textContent).toContain("Giờ mở cửa và giá khác nhau");
    expect(document.querySelector("[data-typing='true']")).toBeNull();
  });

  it("T-2: câu dài hơn 200 ký tự (bỏ qua maxLength của ô) bị cắt còn 200 khi gửi", async () => {
    await openChat();
    send("a".repeat(300));
    const bubble = messages()
      .getAllByRole("listitem")
      .find((li) => li.getAttribute("data-from") === "user");
    expect(bubble?.textContent).toBe("a".repeat(200));
  });

  it("TC-068 / TC-081: gõ không dấu có khoảng trắng thừa ra đúng câu huỷ đơn", async () => {
    await openChat();
    send("   huy don truoc may tieng   ");
    expect(messages().getByText("huy don truoc may tieng")).toBeTruthy();
    await tick(450 + 15000);
    expect(messages().getByText(/ít nhất 24 giờ trước giờ chơi/)).toBeTruthy();
  });

  it("TC-072: không hiểu → câu xin lỗi + menu", async () => {
    await openChat();
    send("thời tiết mai thế nào");
    await tick(450 + 4000);
    expect(messages().getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(menuNames()).toHaveLength(8);
  });

  it("live-chat TC-222: Quản lý bấm Gặp nhân viên chỉ thấy chữ + nút Hộp thư, không có request mạng", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const open = vi.spyOn(XMLHttpRequest.prototype, "open");
    await openChat(USERS.admin);
    for (const entry of menuNames()) {
      ask(entry as string);
      await tick(450 + 15000);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(
      messages().getAllByText("Bạn đang dùng tài khoản nhân viên. Tin nhắn của khách nằm ở Hộp thư")
        .length,
    ).toBeGreaterThan(0);
    expect(
      messages()
        .getAllByRole("link", { name: "Mở Hộp thư" })
        .map((a) => a.getAttribute("href")),
    ).toContain("/staff/inbox");
  });

  it("TC-085..088: mã HTML / Markdown / link gõ vào hiện nguyên chữ, không tạo phần tử", async () => {
    await openChat();
    const payloads = [
      "<img src=x onerror=alert(1)>",
      "**đậm**",
      "<script>alert(1)</script>",
      '<a href="/admin">x</a>',
      "[huỷ](javascript:alert(1))",
      "https://evil.com",
      "/admin/tasks",
      "&lt;b&gt; &amp;",
    ];
    const alertSpy = vi.fn();
    vi.stubGlobal("alert", alertSpy);
    for (const text of payloads) {
      send(text);
      await tick(450 + 4000);
    }
    const list = screen.getByRole("list", { name: "Tin nhắn" });
    for (const text of payloads) expect(within(list).getByText(text)).toBeTruthy();
    expect(list.querySelector("img, script, iframe, strong, b, em")).toBeNull();
    // link chỉ đến từ trường links của kịch bản: không có link nào trong các câu "chưa hiểu"
    expect(list.querySelector("a")).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("TC-093: chữ /admin/pricing nằm trong nội dung không thành link", async () => {
    await openChat();
    send("/admin/pricing");
    await tick(450 + 4000);
    expect(screen.getByText("/admin/pricing").closest("a")).toBeNull();
  });
});

describe("reduced-motion (TC-123)", () => {
  it("chữ hiện ngay, không chạy dần", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    media.set(REDUCED, true);
    await openChat();
    ask("Chính sách huỷ đơn");
    await tick(5);
    expect(document.querySelector("[data-typing='true']")).toBeNull();
    expect(messages().getByText(/ít nhất 24 giờ trước giờ chơi/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Xem chính sách huỷ đơn/ })).toBeTruthy();
  });
});

describe("lịch sử (TC-096, 102, 107, Q6)", () => {
  const seed = (messagesList: unknown[], owner = "guest") =>
    sessionStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({ v: 1, owner, messages: messagesList }),
    );

  it("TC-096: khôi phục tin cũ, không chào lại, menu hiện", async () => {
    seed([
      { id: 0, from: "bot", kind: "greeting", intentId: null },
      { id: 1, from: "user", text: "Liên hệ", intentId: "contact" },
      { id: 2, from: "bot", kind: "answer", intentId: "contact" },
    ]);
    await openChat();
    expect(messages().getAllByText(/Chào bạn, mình là Rái Cá/)).toHaveLength(1);
    expect(messages().getByText("Liên hệ")).toBeTruthy();
    expect(messages().getByText(/Địa chỉ và giờ mở cửa/)).toBeTruthy();
    expect(menuNames()).toHaveLength(8);
    // tin cũ không đọc lên lại
    expect((document.querySelector("[aria-live='polite']") as HTMLElement).textContent).toBe("");
  });

  it("Q6: câu hỏi chưa có trả lời thì bot trả lời bù khi mở lại", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    seed([
      { id: 0, from: "bot", kind: "greeting", intentId: null },
      { id: 1, from: "user", text: "Chính sách huỷ đơn", intentId: "cancel-policy" },
    ]);
    await openChat();
    expect(screen.getByTestId("thinking")).toBeTruthy();
    await tick(450 + 15000);
    expect(messages().getByText(/ít nhất 24 giờ trước giờ chơi/)).toBeTruthy();
    expect(messages().getAllByText("Chính sách huỷ đơn")).toHaveLength(1);
  });

  it("lịch sử của người khác bị bỏ: chào lại", async () => {
    seed([{ id: 1, from: "user", text: "bí mật" }], "u:99");
    await openChat(USERS.customer);
    expect(screen.queryByText("bí mật")).toBeNull();
    expect(messages().getByText(/^Chào Nguyễn Văn An/)).toBeTruthy();
  });

  it("ghi lịch sử không chứa chữ trả lời, tên hay link", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    await openChat(USERS.customer);
    ask("Chính sách huỷ đơn");
    await tick(450 + 15000);
    const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY) ?? "";
    expect(JSON.parse(raw).owner).toBe("u:5");
    expect(raw).not.toMatch(/Nguyễn|24 giờ|href|\/chinh-sach/);
  });

  it("TC-102: Bắt đầu lại xoá lịch sử và chào lại", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    await openChat();
    ask("Liên hệ");
    await tick(450 + 6000);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu lại" }));
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
    expect(messages().getAllByRole("listitem")).toHaveLength(1);
    expect(messages().getByText(/Chào bạn, mình là Rái Cá/)).toBeTruthy();
  });

  it("TC-107: sessionStorage ném lỗi thì widget vẫn mở và chat được", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const boom = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.stubGlobal("sessionStorage", { getItem: boom, setItem: boom, removeItem: boom });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await openChat();
    ask("Liên hệ");
    await tick(450 + 6000);
    expect(messages().getByText(/Địa chỉ và giờ mở cửa/)).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });
});

describe("linh vật theo câu trả lời (TC-116)", () => {
  const mascot = () => document.querySelector("svg[data-state]")?.getAttribute("data-state");

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  });

  it("câu có nút liên kết: thinking, talking, point, rồi happy, rồi idle", async () => {
    await openChat();
    await tick(1600 + 100);
    expect(mascot()).toBe("idle");
    ask("Chính sách huỷ đơn");
    await tick(100);
    expect(mascot()).toBe("thinking");
    await tick(400);
    expect(mascot()).toBe("talking");
    await tick((cancelAnswer.length / 40) * 1000 + 200);
    expect(mascot()).toBe("point");
    await tick(1200);
    expect(mascot()).toBe("happy");
    await tick(1500 + 100);
    expect(mascot()).toBe("idle");
  });

  it("câu chưa hiểu: sorry, rồi về idle sau 2 giây", async () => {
    await openChat();
    send("thời tiết mai thế nào");
    await tick(450 + (FALLBACK_TEXT.length / 40) * 1000 + 200);
    expect(mascot()).toBe("sorry");
    await tick(2000 + 100);
    expect(mascot()).toBe("idle");
  });

  it('Gặp nhân viên (khách vãng lai, mời đăng nhập): không còn xin lỗi vì "sắp có"', async () => {
    await openChat();
    ask("Gặp nhân viên");
    const text = "Bạn cần đăng nhập để chat với nhân viên sân";
    await tick(450 + (text.length / 40) * 1000 + 200);
    expect(mascot()).not.toBe("sorry");
  });
});

describe("thông báo cho trình đọc màn hình (TC-168)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  });

  it("hai câu liên tiếp: mỗi tin đọc đúng một lần, không đọc lại tin cũ", async () => {
    await openChat();
    const live = document.querySelector("[aria-live='polite']") as HTMLElement;
    const seen: string[] = [];
    new MutationObserver(() => {
      const text = live.textContent ?? "";
      if (text && seen[seen.length - 1] !== text) seen.push(text);
    }).observe(live, { childList: true, subtree: true, characterData: true });
    await tick(0);
    seen.length = 0;
    ask("Liên hệ");
    await tick(450 + 8000);
    ask("Chính sách huỷ đơn");
    await tick(450 + 15000);
    const contact = seen.filter((t) => t.includes("Địa chỉ và giờ mở cửa"));
    const cancel = seen.filter((t) => t.includes("ít nhất 24 giờ"));
    expect(contact).toHaveLength(1);
    expect(cancel).toHaveLength(1);
    expect(seen).toHaveLength(2);
    expect(cancel[0]).not.toContain("Địa chỉ và giờ mở cửa");
  });

  it("reduced-motion: câu trả lời được đọc đúng một lần", async () => {
    media.set(REDUCED, true);
    await openChat();
    const live = document.querySelector("[aria-live='polite']") as HTMLElement;
    let added = 0;
    new MutationObserver((records) => {
      for (const r of records) added += r.addedNodes.length;
    }).observe(live, { childList: true, subtree: true });
    await tick(0);
    added = 0;
    ask("Liên hệ");
    await tick(450 + 3000);
    expect(added).toBe(1);
    expect(live.textContent).toContain("Địa chỉ và giờ mở cửa");
  });
});

describe("đóng giữa chừng (TC-128)", () => {
  it("huỷ hẹn giờ, không cảnh báo React; mở lại thì trả lời bù", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await openChat();
    ask("Liên hệ");
    await tick(500);
    fireEvent.click(screen.getByRole("button", { name: "Đóng trò chuyện" }));
    await tick(20000);
    expect(errors).not.toHaveBeenCalled();
    fireEvent.click(launcher());
    await tick(0);
    await tick(450 + 8000);
    expect(messages().getByText(/Địa chỉ và giờ mở cửa/)).toBeTruthy();
  });
});

describe("Gặp nhân viên (live-chat TC-220, 221, 222, 240)", () => {
  const fetchSpy = vi.fn();
  const eventSource = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    fetchSpy.mockReset();
    eventSource.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("EventSource", eventSource);
    window.history.pushState({}, "", "/");
  });

  it("TC-220: khách chưa đăng nhập → mời đăng nhập + nút Đăng nhập, không có request mạng, không EventSource, không ghi storage chat nhân viên", async () => {
    window.history.pushState({}, "", "/venues");
    await openChat();
    ask("Gặp nhân viên");
    const text = "Bạn cần đăng nhập để chat với nhân viên sân";
    await tick(450 + (text.length / 40) * 1000 + 200);
    expect(messages().getByText(text)).toBeTruthy();
    const login = messages().getByRole("link", { name: "Đăng nhập" });
    expect(login.getAttribute("href")).toBe("/login?next=%2Fvenues");
    expect(requestsOutsideAi(fetchSpy)).toEqual([]);
    expect(eventSource).not.toHaveBeenCalled();
    expect(screen.queryByTestId("staff-chat")).toBeNull();
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).not.toMatch(/conversationId|clientMsgId/);
  });

  it("TC-221: nút Đăng nhập giữ đường dẫn hiện tại kèm query, đã mã hoá (không do widget tạo ra đường dẫn ngoại lai)", async () => {
    window.history.pushState({}, "", "/venues/abc?date=2026-12-01");
    await openChat();
    ask("Gặp nhân viên");
    await tick(450 + 3000);
    const href = messages().getByRole("link", { name: "Đăng nhập" }).getAttribute("href") ?? "";
    expect(href).toBe("/login?next=%2Fvenues%2Fabc%3Fdate%3D2026-12-01");
    expect(new URL(href, "http://localhost").searchParams.get("next")).toBe(
      "/venues/abc?date=2026-12-01",
    );
    expect(href).not.toContain("//evil");
  });

  it.each([
    ["nhân viên", USERS.staff],
    ["Quản lý", USERS.admin],
  ])(
    "TC-222: %s → 'Bạn đang dùng tài khoản nhân viên…' + nút Mở Hộp thư, không mạng",
    async (_n, user) => {
      await openChat(user);
      ask("Gặp nhân viên");
      const text = "Bạn đang dùng tài khoản nhân viên. Tin nhắn của khách nằm ở Hộp thư";
      await tick(450 + (text.length / 40) * 1000 + 200);
      expect(messages().getByText(text)).toBeTruthy();
      expect(messages().getByRole("link", { name: "Mở Hộp thư" }).getAttribute("href")).toBe(
        "/staff/inbox",
      );
      expect(messages().queryByRole("button", { name: "Gặp nhân viên" })).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(eventSource).not.toHaveBeenCalled();
    },
  );

  it("TC-240: khách → nút 'Gặp nhân viên' mở chế độ nhân viên (kèm cụm của trang và tóm tắt); 'Về Rái Cá' quay lại, lịch sử bot còn", async () => {
    hoisted.pathname.value = "/venues/nha-thi-dau-binh-minh";
    await openChat(USERS.customer);
    expect(screen.queryByTestId("staff-chat")).toBeNull();
    send("Cách đặt sân");
    await tick(450 + 15000);
    ask("Gặp nhân viên");
    await tick(450 + 15000);
    fireEvent.click(messages().getByRole("button", { name: "Gặp nhân viên" }));
    for (let i = 0; i < 20 && !screen.queryByTestId("staff-chat"); i += 1) await tick(0);
    const staff = screen.getByTestId("staff-chat");
    expect(staff.getAttribute("data-slug")).toBe("nha-thi-dau-binh-minh");
    expect(JSON.parse(staff.getAttribute("data-summary") ?? "[]")).toEqual([
      "Cách đặt sân",
      "Gặp nhân viên",
    ]);
    expect(screen.queryByLabelText("Nhập câu hỏi cho Rái Cá")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Về Rái Cá giả" }));
    expect(screen.queryByTestId("staff-chat")).toBeNull();
    expect(messages().getByText("Cách đặt sân")).toBeTruthy();
    expect(input()).toBeTruthy();
  });

  it("khách đang có tin chưa đọc: mở khung thì vào thẳng chế độ nhân viên (huy hiệu về 0 khi đọc)", async () => {
    const { setCustomerUnread, resetChatState } = await import("@/features/live-chat/unread-store");
    setCustomerUnread(2);
    hoisted.me.value = { isPending: false, data: USERS.customer };
    render(<ChatWidget />);
    fireEvent.click(screen.getByRole("button", { name: "Mở trò chuyện, 2 tin mới" }));
    for (let i = 0; i < 20 && !screen.queryByTestId("staff-chat"); i += 1) await tick(0);
    expect(screen.getByTestId("staff-chat")).toBeTruthy();
    resetChatState();
  });

  it("bot không gọi API nào kể cả sau khi hỏi nhiều mục (khách vãng lai)", async () => {
    await openChat();
    for (const entry of menuNames().slice(0, 3)) {
      ask(entry as string);
      await tick(450 + 15000);
    }
    expect(requestsOutsideAi(fetchSpy)).toEqual([]);
  });

  // guided-tours AC-01.1, AC-01.3, QT-4
  const untilTourList = async () => {
    for (let i = 0; i < 30 && !screen.queryByTestId("tour-list"); i += 1) await tick(0);
  };
  it("AC-01.1: nút icon 'Hướng dẫn sử dụng' ở đầu khung mở danh sách bài; 'Quay lại trò chuyện' về bot, lịch sử còn", async () => {
    await openChat();
    send("Cách đặt sân");
    await tick(450 + 15000);
    // nút icon ở đầu khung đứng trước mục menu cùng tên
    fireEvent.click(screen.getAllByRole("button", { name: "Hướng dẫn sử dụng" })[0]);
    await untilTourList();
    expect(screen.getByTestId("tour-list")).toBeTruthy();
    expect(screen.queryByLabelText("Nhập câu hỏi cho Rái Cá")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quay lại trò chuyện" }));
    expect(messages().getByText("Cách đặt sân")).toBeTruthy();
  });

  it("AC-01.3: mục menu 'Hướng dẫn sử dụng' → câu trả lời có nút mở danh sách", async () => {
    await openChat();
    ask("Hướng dẫn sử dụng");
    await tick(450 + 15000);
    fireEvent.click(screen.getByRole("button", { name: "Mở hướng dẫn sử dụng" }));
    await untilTourList();
    expect(screen.getByTestId("tour-list")).toBeTruthy();
    expect(requestsOutsideAi(fetchSpy)).toEqual([]);
  });

  it("AC-01.3, QT-4: câu 'Cách đặt sân' của Khách có nút 'Xem hướng dẫn từng bước' → chạy bài, vẫn 1 liên kết", async () => {
    resetTourState();
    await openChat(USERS.customer);
    ask("Cách đặt sân");
    await tick(450 + 15000);
    expect(messages().getAllByRole("link")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Xem hướng dẫn từng bước" }));
    expect(getTourState().run?.tourId).toBe("book-once");
    resetTourState();
  });

  it("nhân viên hỏi 'Cách đặt sân': không có nút bài Khách (BR-03)", async () => {
    await openChat(USERS.staff);
    ask("Cách đặt sân");
    await tick(450 + 15000);
    expect(screen.queryByRole("button", { name: "Xem hướng dẫn từng bước" })).toBeNull();
  });
});
