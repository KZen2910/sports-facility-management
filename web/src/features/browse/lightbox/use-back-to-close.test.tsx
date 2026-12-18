// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBackToClose } from "./use-back-to-close";

// TC-1456..1461 (venue-lightbox FE-7): Back đóng khung bằng một mục lịch sử cùng URL.

const onClose = vi.fn();
function Harness({ open }: { open: boolean }) {
  useBackToClose({ open, onClose });
  return null;
}

let push: ReturnType<typeof vi.spyOn>;
let back: ReturnType<typeof vi.spyOn>;
const popstate = () =>
  act(() => void window.dispatchEvent(new PopStateEvent("popstate", { state: null })));

beforeEach(() => {
  onClose.mockClear();
  push = vi.spyOn(window.history, "pushState"); // gọi thật: history.state phản ánh đúng mục vừa thêm
  back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  push.mockRestore();
  back.mockRestore();
  window.history.replaceState(null, "");
});

describe("useBackToClose", () => {
  it("TC-1456: mở → pushState đúng 1 lần, không truyền url, state.sfcLightbox có giá trị", () => {
    render(<Harness open />);
    expect(push).toHaveBeenCalledTimes(1);
    const args = push.mock.calls[0];
    expect(args).toHaveLength(2);
    expect(args[0]).toEqual({ sfcLightbox: expect.any(String) });
    expect((window.history.state as { sfcLightbox: string }).sfcLightbox).toBeTruthy();
  });

  it("đang đóng thì không pushState", () => {
    render(<Harness open={false} />);
    expect(push).not.toHaveBeenCalled();
  });

  it("TC-1457: Back (popstate state khác) → onClose, KHÔNG gọi history.back thêm", () => {
    const { rerender } = render(<Harness open />);
    window.history.replaceState(null, ""); // mục của khung đã bị Back bỏ
    popstate();
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Harness open={false} />);
    expect(back).not.toHaveBeenCalled();
  });

  it("TC-1458: đóng bằng Esc / Đóng / bấm nền → history.back đúng 1 lần; popstate sau đó bị bỏ qua", () => {
    const { rerender } = render(<Harness open />);
    rerender(<Harness open={false} />);
    expect(back).toHaveBeenCalledTimes(1);
    popstate();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("TC-1459: Esc rồi mở lại ngay khi back() chưa xong → pushState hoãn tới popstate; popstate cũ không đóng khung mới", () => {
    const { rerender } = render(<Harness open />);
    rerender(<Harness open={false} />);
    rerender(<Harness open />);
    expect(push).toHaveBeenCalledTimes(1); // chưa thêm lần hai
    popstate();
    expect(push).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
    // khung mới đóng bằng Back vẫn hoạt động
    window.history.replaceState(null, "");
    popstate();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("TC-1460: history.state bị nơi khác đổi rồi đóng bằng Esc → không back() (không lùi nhầm trang)", () => {
    const { rerender } = render(<Harness open />);
    window.history.replaceState({ other: 1 }, "");
    rerender(<Harness open={false} />);
    expect(back).not.toHaveBeenCalled();
  });

  it("TC-1461: sau Back, scrollY lệch > 1px → scrollTo về chỗ cũ; ≤ 1px → không gọi", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const scrollY = vi.spyOn(window, "scrollY", "get");
    scrollY.mockReturnValue(600);
    render(<Harness open />);
    window.history.replaceState(null, "");
    scrollY.mockReturnValue(0);
    popstate();
    expect(scrollTo).toHaveBeenCalledWith({ top: 600, behavior: "instant" });
    scrollTo.mockClear();

    cleanup();
    scrollY.mockReturnValue(600);
    render(<Harness open />);
    window.history.replaceState(null, "");
    scrollY.mockReturnValue(599.5);
    popstate();
    expect(scrollTo).not.toHaveBeenCalled();
    scrollY.mockRestore();
    scrollTo.mockRestore();
  });

  it("unmount khi đang mở (rời trang): xoá mục của mình nếu history.state còn đúng; gỡ listener", () => {
    const { unmount } = render(<Harness open />);
    unmount();
    expect(back).toHaveBeenCalledTimes(1);
    popstate();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("unmount khi history.state đã đổi (đã sang trang khác): không back()", () => {
    const { unmount } = render(<Harness open />);
    window.history.replaceState({ page: 2 }, "");
    unmount();
    expect(back).not.toHaveBeenCalled();
  });

  it("StrictMode (effect chạy 2 lần): mở xong vẫn đúng một mục, Back vẫn đóng", () => {
    render(
      <StrictMode>
        <Harness open />
      </StrictMode>,
    );
    popstate(); // popstate của back() lần dọn dẹp đầu tiên: bỏ qua, rồi đẩy lại mục
    expect((window.history.state as { sfcLightbox?: string } | null)?.sfcLightbox).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    window.history.replaceState(null, "");
    popstate();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
