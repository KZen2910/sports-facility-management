// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_EXTRA_CSS_LINK_PREFIX,
  SEASON_PREVIEW_KEY,
} from "@/lib/season-keys";
import type { LunarSeasonConfig, SeasonConfig } from "@/lib/seasonal-theme";

// Đổi mức / bật tắt chủ đề ở /admin/settings áp ngay, không tải lại (ADR-0039): thuộc tính <html>, CSS,
// phần trang trí mount / unmount, và báo sang tab khác cùng trình duyệt.

const mount = vi.hoisted(() => ({ mountInline: vi.fn(), unmount: vi.fn() }));
vi.mock("./tet/mount", () => ({ mountInline: mount.mountInline }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("./season-snow", () => ({ default: () => <div data-testid="snow" /> }));
vi.mock("./use-theme", async (orig) => ({
  ...(await orig<typeof import("./use-theme")>()),
  reapplyStoredTheme: vi.fn(),
}));

import { SeasonEffects } from "./season-effects";
import { SeasonInline } from "./season-inline";
import {
  applySavedConfig,
  listenSavedConfig,
  resetSeasonChannelForTest,
  onSavedElsewhere,
  SEASON_SYNC_CHANNEL,
} from "./season-runtime";

const html = document.documentElement;
type TetOverrides = Partial<Pick<LunarSeasonConfig, "mode" | "scope" | "priority">>;
const tet = (over: TetOverrides = {}): LunarSeasonConfig => ({
  id: "tet",
  mode: "ON",
  scope: "SITE_FX",
  priority: 0,
  calendar: "LUNAR",
  ...over,
});

/** BroadcastChannel giả: gửi đồng bộ tới mọi kênh CÙNG TÊN khác (không gửi lại cho chính nó). */
class FakeChannel {
  static all = new Set<FakeChannel>();
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  constructor(readonly name: string) {
    FakeChannel.all.add(this);
  }
  postMessage(data: unknown) {
    for (const other of FakeChannel.all) {
      if (other !== this && other.name === this.name) {
        other.onmessage?.({ data } as MessageEvent<unknown>);
      }
    }
  }
  close() {
    FakeChannel.all.delete(this);
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2027-06-15T05:00:00Z")); // ngoài mùa
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season") || a.name === "data-tet-fx") html.removeAttribute(a.name);
  document.head.querySelectorAll('link[id^="sfc-season-css"]').forEach((l) => l.remove());
  document.body.innerHTML = `<script type="application/json" id="${SEASON_CONFIG_ELEMENT_ID}">[]</script>`;
  sessionStorage.clear();
  resetSeasonChannelForTest();
  FakeChannel.all.clear();
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  mount.mountInline.mockReset();
  mount.unmount.mockReset();
  mount.mountInline.mockReturnValue(mount.unmount);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("áp ngay sau khi lưu (tab đang mở)", () => {
  it("TOGGLE → SITE_FX → SITE → tắt: thuộc tính, CSS và phần trang trí đổi theo, không tải lại", async () => {
    render(<SeasonInline kind="hero" />);
    await act(async () => void vi.runAllTimers());
    expect(mount.mountInline).not.toHaveBeenCalled();

    // Bật Tết ở mức Cả trang + hiệu ứng
    act(() => applySavedConfig(tet({ scope: "SITE_FX" })));
    expect(html.getAttribute("data-season")).toBe("tet");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(document.getElementById(SEASON_CSS_LINK_ID)?.getAttribute("href")).toMatch(
      /^\/themes\/tet\.css/,
    );
    expect(document.getElementById(`${SEASON_EXTRA_CSS_LINK_PREFIX}tet-plus`)).not.toBeNull();
    await act(async () => void vi.runAllTimers());
    await vi.waitFor(() => expect(mount.mountInline).toHaveBeenCalledTimes(1));

    // Hạ xuống Cả trang: vẫn là chủ đề Tết, chỉ đổi mức; gắn mốc E2E của GSAP rồi gỡ
    html.setAttribute("data-tet-fx", "ready");
    act(() => applySavedConfig(tet({ scope: "SITE" })));
    expect(html.getAttribute("data-season-scope")).toBe("site");
    expect(html.hasAttribute("data-tet-fx")).toBe(false);
    expect(mount.unmount).not.toHaveBeenCalled();

    // Về chỉ có nút gạt: phần trang trí gỡ ngay
    await act(async () => applySavedConfig(tet({ scope: "TOGGLE" })));
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
    expect(mount.unmount).toHaveBeenCalledTimes(1);

    // Tắt hẳn: gỡ thuộc tính
    act(() => applySavedConfig(tet({ mode: "OFF", scope: "TOGGLE" })));
    expect(html.hasAttribute("data-season")).toBe(false);
    expect(html.hasAttribute("data-season-scope")).toBe(false);
  });

  it("bản lưu từ màn hình cài đặt (có name, defaults, version) chỉ giữ trường cấu hình trong JSON nhúng", () => {
    const withExtras = {
      ...tet({ scope: "SITE" }),
      name: "Tết",
      defaults: tet(),
      version: 3,
      updatedAt: "2027-06-15T05:00:00.000Z",
      updatedBy: { id: 1, name: "Quản lý" },
    } as unknown as SeasonConfig;
    applySavedConfig(withExtras);
    const embedded = JSON.parse(
      document.getElementById(SEASON_CONFIG_ELEMENT_ID)?.textContent ?? "[]",
    ) as Record<string, unknown>[];
    expect(embedded.find((c) => c.id === "tet")).toEqual({
      id: "tet",
      mode: "ON",
      scope: "SITE",
      priority: 0,
      calendar: "LUNAR",
    });
  });

  it("cấu hình hỏng thì bỏ qua, không đổi gì", () => {
    applySavedConfig({ id: "lạ", mode: "ON", scope: "SITE" } as unknown as SeasonConfig);
    expect(html.hasAttribute("data-season")).toBe(false);
  });
});

describe("báo sang tab khác của cùng trình duyệt", () => {
  it("applySavedConfig phát cấu hình lên kênh " + SEASON_SYNC_CHANNEL, () => {
    const other = new FakeChannel(SEASON_SYNC_CHANNEL);
    const received: unknown[] = [];
    other.onmessage = (event) => received.push(event.data);
    applySavedConfig(tet({ scope: "SITE" }));
    expect(received).toEqual([tet({ scope: "SITE" })]);
  });

  it("SeasonEffects nghe kênh: tab khác lưu → tab này áp ngay; tin sai dạng bị bỏ; unmount thì đóng kênh", () => {
    const { unmount } = render(<SeasonEffects />);
    const sender = new FakeChannel(SEASON_SYNC_CHANNEL);
    act(() => sender.postMessage(tet({ scope: "SITE" })));
    expect(html.getAttribute("data-season")).toBe("tet");
    expect(html.getAttribute("data-season-scope")).toBe("site");

    act(() => sender.postMessage({ id: "tet", mode: "ON", scope: "NGOAI_DANH_MUC", priority: 0 }));
    act(() => sender.postMessage("rác"));
    expect(html.getAttribute("data-season-scope")).toBe("site");

    act(() => sender.postMessage(tet({ mode: "OFF" })));
    expect(html.hasAttribute("data-season")).toBe(false);

    const before = FakeChannel.all.size;
    unmount();
    expect(FakeChannel.all.size).toBe(before - 1);
  });

  it("trình duyệt không có BroadcastChannel: vẫn áp cho tab này, không ném", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(() => applySavedConfig(tet({ scope: "SITE" }))).not.toThrow();
    expect(html.getAttribute("data-season-scope")).toBe("site");
    expect(() => render(<SeasonEffects />)).not.toThrow();
  });

  it("kênh ném lỗi khi phát: tab này vẫn được áp", () => {
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor() {
          throw new Error("blocked");
        }
      },
    );
    expect(() => applySavedConfig(tet({ scope: "SITE" }))).not.toThrow();
    expect(html.getAttribute("data-season")).toBe("tet");
  });

  it("kênh ném lỗi khi nghe: SeasonEffects (root layout) vẫn render, không làm hỏng trang", () => {
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor() {
          throw new Error("blocked");
        }
      },
    );
    expect(listenSavedConfig()()).toBeUndefined();
    expect(() => render(<SeasonEffects />)).not.toThrow();
  });

  it("một kênh duy nhất cho phát và nghe; hủy nghe thì đóng kênh", () => {
    const stop = listenSavedConfig();
    expect(FakeChannel.all.size).toBe(1);
    applySavedConfig(tet({ scope: "SITE" }));
    expect(FakeChannel.all.size).toBe(1);
    stop();
    expect(FakeChannel.all.size).toBe(0);
  });

  it("BR-05: đang xem trước thì tin OFF từ tab khác chỉ cập nhật JSON nhúng, xem trước vẫn thắng", () => {
    sessionStorage.setItem(SEASON_PREVIEW_KEY, JSON.stringify({ id: "tet", scope: "SITE_FX" }));
    const stop = listenSavedConfig();
    const sender = new FakeChannel(SEASON_SYNC_CHANNEL);
    act(() => sender.postMessage(tet({ mode: "OFF" })));
    expect(html.getAttribute("data-season")).toBe("tet");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.hasAttribute("data-season-preview")).toBe(true);
    const embedded = JSON.parse(
      document.getElementById(SEASON_CONFIG_ELEMENT_ID)?.textContent ?? "[]",
    ) as { id: string; mode: string }[];
    expect(embedded.find((c) => c.id === "tet")?.mode).toBe("OFF");
    stop();
  });

  it("onSavedElsewhere được gọi khi tab khác lưu, không gọi khi chính tab này lưu", () => {
    const stop = listenSavedConfig();
    const seen = vi.fn();
    const off = onSavedElsewhere(seen);
    applySavedConfig(tet({ scope: "SITE" }));
    expect(seen).not.toHaveBeenCalled();
    const sender = new FakeChannel(SEASON_SYNC_CHANNEL);
    act(() => sender.postMessage(tet({ scope: "TOGGLE" })));
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    stop();
  });
});
