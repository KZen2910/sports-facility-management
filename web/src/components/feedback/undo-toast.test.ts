// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// admin-calendar-dnd TC-133 (hạn hiển thị theo serverTime) và TC-134 (khoá nút khi gửi, hết hạn thì
// không còn nút). Sonner được thay bằng giả: kiểm các tuỳ chọn truyền vào.

const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

import {
  UNDO_LABEL,
  UNDO_MAX_MS,
  UNDO_PENDING_LABEL,
  keepOpenOnToastClick,
  showUndoToast,
  undoDurationMs,
} from "./undo-toast";

type Options = {
  id?: string | number;
  duration?: number;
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
describe("keepOpenOnToastClick", () => {
  it("chặn đóng khi mục tiêu nằm trong vùng toast; mục tiêu khác thì để Radix đóng như thường", () => {
    const toaster = document.createElement("section");
    toaster.setAttribute("data-sonner-toaster", "");
    const inToast = document.createElement("button");
    toaster.appendChild(inToast);
    const elsewhere = document.createElement("div");
    document.body.append(toaster, elsewhere);
    for (const el of [inToast, elsewhere]) el.addEventListener("pointerdown", keepOpenOnToastClick);

    const fromToast = new Event("pointerdown", { cancelable: true });
    inToast.dispatchEvent(fromToast);
    expect(fromToast.defaultPrevented).toBe(true);

    const fromElsewhere = new Event("pointerdown", { cancelable: true });
    elsewhere.dispatchEvent(fromElsewhere);
    expect(fromElsewhere.defaultPrevented).toBe(false);
    toaster.remove();
    elsewhere.remove();
  });
});
