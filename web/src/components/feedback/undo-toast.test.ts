// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// admin-calendar-dnd TC-133 (hạn hiển thị theo serverTime) và TC-134 (khoá nút khi gửi, hết hạn thì
// không còn nút). Sonner được thay bằng giả: kiểm các tuỳ chọn truyền vào.

const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

import { resetUndoOffers, useUndoOffer } from "./undo-offers";
import {
  UNDO_LABEL,
  UNDO_TOAST_CLASS,
  UNDO_MAX_MS,
  UNDO_PENDING_LABEL,
  keepOpenOnToastClick,
  showUndoToast,
  undoDurationMs,
} from "./undo-toast";

type Options = {
  id?: string | number;
  duration?: number;
  className?: string;
  action?: { label: string; onClick: (event: { preventDefault: () => void }) => void };
};
const lastOptions = (): Options => {
  const calls = sonner.toast.success.mock.calls;
  return calls[calls.length - 1][1] as Options;
};
const click = (options: Options) => {
  const event = { preventDefault: vi.fn() };
  options.action?.onClick(event);
  return event;
};

beforeEach(() => {
  Object.values(sonner.toast).forEach((fn) => fn.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
});

describe("TC-133 thời gian hiển thị theo serverTime", () => {
  it("đồng hồ máy lệch +10 phút vẫn hiện ~15 giây (undoUntil − serverTime)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T10:10:00.000Z")); // máy nhanh hơn máy chủ 10 phút
    showUndoToast({
      message: "Đã dời đơn",
      undoUntil: "2026-12-09T10:00:15.000Z",
      serverTime: "2026-12-09T10:00:00.000Z",
      onUndo: vi.fn(),
    });
    vi.useRealTimers();
    expect(lastOptions().duration).toBe(15_000);
    expect(lastOptions().action?.label).toBe("Hoàn tác");
    expect(UNDO_LABEL).toBe("Hoàn tác");
  });

  it("undoDurationMs: hết hạn / sai định dạng → 0; quá dài bị chặn ở 30 giây", () => {
    expect(undoDurationMs("2026-12-09T10:00:00.000Z", "2026-12-09T10:00:00.000Z")).toBe(0);
    expect(undoDurationMs("2026-12-09T09:59:00.000Z", "2026-12-09T10:00:00.000Z")).toBe(0);
    expect(undoDurationMs("x", "2026-12-09T10:00:00.000Z")).toBe(0);
    expect(undoDurationMs("2026-12-09T11:00:00.000Z", "2026-12-09T10:00:00.000Z")).toBe(
      UNDO_MAX_MS,
    );
  });

  it("đã hết hạn sẵn: toast thường, không có nút", () => {
    showUndoToast({
      message: "Đã dời đơn",
      undoUntil: "2026-12-09T10:00:00.000Z",
      serverTime: "2026-12-09T10:00:05.000Z",
      onUndo: vi.fn(),
    });
    expect(sonner.toast.success).toHaveBeenCalledWith("Đã dời đơn");
  });
});

describe("TC-134 nút Hoàn tác", () => {
  const show = (onUndo: () => Promise<unknown>) =>
    showUndoToast({
      message: "Đã dời đơn",
      undoUntil: "2026-12-09T10:00:15.000Z",
      serverTime: "2026-12-09T10:00:00.000Z",
      onUndo,
    });

  it("bấm: giữ toast mở, đổi nút sang 'Đang hoàn tác…', không gọi API hai lần", async () => {
    let finish: () => void = () => {};
    const onUndo = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    show(onUndo);
    const first = lastOptions();
    const event = click(first);
    expect(event.preventDefault).toHaveBeenCalled(); // sonner không đóng toast
    await Promise.resolve();
    expect(onUndo).toHaveBeenCalledTimes(1);

    // Toast được cập nhật cùng id, nút đổi chữ và khoá
    const pending = lastOptions();
    expect(pending.id).toBe("toast-1");
    expect(pending.action?.label).toBe(UNDO_PENDING_LABEL);
    expect(sonner.toast.dismiss).not.toHaveBeenCalled();

    // Bấm lại (nút cũ hoặc nút đang gửi): chặn
    click(first);
    click(pending);
    await Promise.resolve();
    expect(onUndo).toHaveBeenCalledTimes(1);

    finish();
    await vi.waitFor(() => expect(sonner.toast.dismiss).toHaveBeenCalledWith("toast-1"));
  });

  it("onUndo lỗi vẫn ẩn toast, không ném lỗi ra ngoài", async () => {
    show(() => Promise.reject(new Error("boom")));
    click(lastOptions());
    await vi.waitFor(() => expect(sonner.toast.dismiss).toHaveBeenCalledWith("toast-1"));
  });
});

// ux-power TC-120 (BR-12): tối đa 3 toast cùng lúc; Toaster ở layout gốc nên toast không mất khi
// chuyển trang trong khu vực. Kiểm tĩnh cấu hình (sonner thật tự xếp chồng, không cần dựng trình duyệt).
describe("TC-120 cấu hình Toaster", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

  it("visibleToasts={3} trong Toaster dùng chung", () => {
    expect(read("components/ui/sonner.tsx")).toMatch(/visibleToasts=\{3\}/);
  });

  it("Toaster nằm ở layout gốc (toast giữ khi chuyển trang)", () => {
    expect(read("app/layout.tsx")).toContain("<LazyToaster");
  });

  it("huỷ liên tiếp: mỗi toast có id riêng và hạn riêng (sonner xếp chồng, chỉ hiện 3)", () => {
    for (let i = 0; i < 4; i++) {
      sonner.toast.success.mockReturnValueOnce(`toast-${i}`);
      showUndoToast({
        message: `Đã huỷ đơn #00012${i}`,
        undoUntil: "2026-12-09T10:00:15.000Z",
        serverTime: "2026-12-09T10:00:00.000Z",
        onUndo: vi.fn(),
      });
    }
    const durations = sonner.toast.success.mock.calls.map(([, o]) => (o as Options).duration);
    expect(durations).toEqual([15_000, 15_000, 15_000, 15_000]);
  });
});

// ux-power: bấm toast "Hoàn tác" không được đóng bảng chi tiết (Radix coi toast là "bấm ra ngoài").
// L-4: chỉ toast hoàn tác (class undo-toast); toast thường vẫn đóng bảng như bấm ra ngoài.
describe("keepOpenOnToastClick", () => {
  it("chặn đóng khi mục tiêu nằm trong toast hoàn tác; toast thường / chỗ khác để Radix đóng", () => {
    const toaster = document.createElement("section");
    toaster.setAttribute("data-sonner-toaster", "");
    const undoToast = document.createElement("li");
    undoToast.setAttribute("data-sonner-toast", "");
    undoToast.className = UNDO_TOAST_CLASS;
    const inUndo = document.createElement("button");
    undoToast.appendChild(inUndo);
    const plainToast = document.createElement("li");
    plainToast.setAttribute("data-sonner-toast", "");
    const inPlain = document.createElement("span");
    plainToast.appendChild(inPlain);
    toaster.append(undoToast, plainToast);
    const elsewhere = document.createElement("div");
    document.body.append(toaster, elsewhere);
    for (const el of [inUndo, inPlain, elsewhere]) {
      el.addEventListener("pointerdown", keepOpenOnToastClick);
    }
    const fire = (el: HTMLElement) => {
      const event = new Event("pointerdown", { cancelable: true });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(fire(inUndo)).toBe(true);
    expect(fire(inPlain)).toBe(false);
    expect(fire(elsewhere)).toBe(false);
    toaster.remove();
    elsewhere.remove();
  });
});

// ux-power TB-2: có `bookingId` → lời mời hoàn tác trong bảng chi tiết, dùng chung hàm chạy và hạn.
describe("lời mời hoàn tác trong bảng (TB-2)", () => {
  const show = (onUndo: () => Promise<unknown> | void, bookingId = 7) =>
    showUndoToast({
      message: "Đã huỷ đơn #000007",
      undoUntil: "2026-12-09T10:00:15.000Z",
      serverTime: "2026-12-09T10:00:00.000Z",
      bookingId,
      onUndo,
    });
  const offerOf = (bookingId = 7) => {
    const { result } = renderHook(() => useUndoOffer(bookingId));
    return result;
  };

  beforeEach(() => resetUndoOffers());
  afterEach(() => vi.useRealTimers());

  it("toast mang class riêng để CSS chỉ bật pointer-events cho toast hoàn tác", () => {
    show(vi.fn());
    expect(lastOptions().className).toBe(UNDO_TOAST_CLASS);
  });

  it("đăng ký lời mời của đúng đơn; đơn khác không thấy", () => {
    show(vi.fn());
    expect(offerOf(7).current?.message).toBe("Đã huỷ đơn #000007");
    expect(offerOf(8).current).toBeNull();
  });

  it("không có bookingId → không có lời mời", () => {
    showUndoToast({
      message: "x",
      undoUntil: "2026-12-09T10:00:15.000Z",
      serverTime: "2026-12-09T10:00:00.000Z",
      onUndo: vi.fn(),
    });
    expect(offerOf(7).current).toBeNull();
  });

  it("bấm nút trong bảng chạy ĐÚNG MỘT lần onUndo (kể cả bấm thêm trên toast), rồi lời mời biến mất", async () => {
    let finish: () => void = () => undefined;
    const onUndo = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    show(onUndo);
    const result = offerOf(7);
    act(() => result.current?.run());
    expect(result.current?.busy).toBe(true);
    click(lastOptions()); // nút trên toast (đã đổi sang "Đang hoàn tác…") và nút gốc: bỏ qua
    act(() => result.current?.run());
    await act(async () => undefined);
    expect(onUndo).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(result.current).toBeNull();
    expect(sonner.toast.dismiss).toHaveBeenCalledWith("toast-1");
  });

  it("hết hạn (15 giây) thì lời mời biến mất cùng toast", () => {
    vi.useFakeTimers();
    show(vi.fn());
    const result = offerOf(7);
    expect(result.current).not.toBeNull();
    act(() => void vi.advanceTimersByTime(15_000));
    expect(result.current).toBeNull();
  });
});
