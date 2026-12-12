// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FADE_MS,
  GIVE_UP_MS,
  SHOW_DELAY_MS,
  done,
  getState,
  isSameTarget,
  reset,
  start,
  subscribe,
} from "./nav-progress";

beforeEach(() => {
  vi.useFakeTimers();
  reset();
});
afterEach(() => {
  reset();
  vi.useRealTimers();
});

const phase = () => getState().phase;

describe("hằng số (BR-03)", () => {
  it("300ms hiện, 200ms mờ, 15000ms tự ẩn", () => {
    expect([SHOW_DELAY_MS, FADE_MS, GIVE_UP_MS]).toEqual([300, 200, 15000]);
  });
});

describe("máy trạng thái thanh tải (TC-635, TC-638, TC-642)", () => {
  it("xong trước 300ms: về idle, chưa từng hiện", () => {
    const seen: string[] = [];
    subscribe(() => seen.push(phase()));
    start("/venues");
    expect(phase()).toBe("pending");
    vi.advanceTimersByTime(299);
    expect(phase()).toBe("pending");
    done();
    expect(phase()).toBe("idle");
    vi.advanceTimersByTime(1000);
    expect(seen).not.toContain("visible");
    expect(phase()).toBe("idle");
  });

  it("quá 300ms: visible; done → fading 200ms → idle", () => {
    start("/venues");
    vi.advanceTimersByTime(300);
    expect(phase()).toBe("visible");
    done();
    expect(phase()).toBe("fading");
    vi.advanceTimersByTime(199);
    expect(phase()).toBe("fading");
    vi.advanceTimersByTime(1);
    expect(phase()).toBe("idle");
  });

  it("15 giây không xong: tự về idle (không qua fading)", () => {
    const seen: string[] = [];
    subscribe(() => seen.push(phase()));
    start("/venues");
    vi.advanceTimersByTime(300);
    expect(phase()).toBe("visible");
    vi.advanceTimersByTime(GIVE_UP_MS);
    expect(phase()).toBe("idle");
    expect(seen).not.toContain("fading");
  });

  it("start() mới khi đang visible: giữ visible và đặt lại hạn 15 giây", () => {
    start("/a");
    vi.advanceTimersByTime(300 + 10000);
    expect(phase()).toBe("visible");
    start("/b");
    expect(phase()).toBe("visible");
    vi.advanceTimersByTime(10000);
    expect(phase()).toBe("visible"); // hạn cũ (15s) đã qua nhưng đã được đặt lại
    vi.advanceTimersByTime(5000);
    expect(phase()).toBe("idle");
  });

  it("done() khi idle / fading không làm gì", () => {
    done();
    expect(phase()).toBe("idle");
    start("/a");
    vi.advanceTimersByTime(300);
    done();
    done();
    expect(phase()).toBe("fading");
  });

  it("start() khi đang fading: bắt đầu lượt mới", () => {
    start("/a");
    vi.advanceTimersByTime(300);
    done();
    start("/b");
    expect(phase()).toBe("pending");
    vi.advanceTimersByTime(FADE_MS + 100); // timer mờ cũ đã bị huỷ, không kéo về idle
    expect(phase()).toBe("visible");
  });

  it("URL trùng trang hiện tại hoặc chỉ khác #hash bị bỏ qua", () => {
    window.history.replaceState(null, "", "/venues?sport=1");
    start("/venues?sport=1");
    start(`${window.location.origin}/venues?sport=1#top`);
    start("#section");
    expect(phase()).toBe("idle");
    start("/venues?sport=2");
    expect(phase()).toBe("pending");
  });
});

describe("isSameTarget", () => {
  it("so cả pathname + search, bỏ hash, khác origin thì khác", () => {
    const here = "http://localhost/venues?a=1";
    expect(isSameTarget("/venues?a=1#x", here)).toBe(true);
    expect(isSameTarget("/venues", here)).toBe(false);
    expect(isSameTarget("/venues/1", here)).toBe(false);
    expect(isSameTarget("https://other.example/venues?a=1", here)).toBe(false);
    expect(isSameTarget("http://[bad", here)).toBe(false);
  });
});

describe("Back / Forward (type traverse, AC-05.6)", () => {
  it("Next báo traverse sau khi window.location đã sang trang đích: vẫn bắt đầu lượt", () => {
    window.history.pushState({}, "", "/staff");
    done(); // đã ở /staff
    window.history.pushState({}, "", "/staff/tasks");
    done(); // đã sang /staff/tasks
    // Back: trình duyệt đổi location về /staff TRƯỚC khi Next gọi hook
    window.history.pushState({}, "", "/staff");
    start(`${window.location.origin}/staff`, "traverse");
    expect(phase()).toBe("pending");
  });

  it("traverse về đúng trang đang rời đi (chỉ khác hash) thì bỏ qua", () => {
    window.history.pushState({}, "", "/staff");
    done();
    window.history.pushState({}, "", "/staff#a");
    start(`${window.location.origin}/staff#a`, "traverse");
    expect(phase()).toBe("idle");
  });

  it("chưa biết trang đang rời đi: vẫn bắt đầu lượt (không bỏ nhầm)", () => {
    window.history.pushState({}, "", "/venues");
    start(`${window.location.origin}/venues`, "traverse");
    expect(phase()).toBe("pending");
  });
});
