// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRIMARY_TOUR } from "@/features/guided-tours/primary-tours";
import { getTourState, resetTourState } from "@/features/guided-tours/tour-store";
import { booking, emptyData, person, venue } from "./fixtures";
import { pushRecent } from "./recent";
import { installDomStubs, jsonResponse, okResponse, push, renderDialog } from "./test-utils";

// ux-power TC-166, TC-169..173 (AC-01.x, AC-02.x, BR-05, BR-07, BR-10): khung Tìm nhanh.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

let fetchMock: ReturnType<typeof vi.fn>;
const input = () => screen.getByRole("combobox");
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const live = () => screen.getByRole("status");
const optionNames = () => screen.getAllByRole("option").map((o) => o.textContent ?? "");

beforeEach(() => {
  installDomStubs();
  push.mockReset();
  localStorage.clear();
  resetTourState();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

describe("ô trống (TC-166)", () => {
  it("Quản lý thấy Trang và Hành động quản trị; chưa có 'Gần đây' thì không có nhóm đó", () => {
    renderDialog("ADMIN");
    expect(screen.getByRole("dialog", { name: "Tìm nhanh" })).toBeTruthy();
    expect(screen.getByText("Trang")).toBeTruthy();
    expect(screen.getByText("Hành động")).toBeTruthy();
    expect(screen.queryByText("Gần đây")).toBeNull();
    expect(screen.getByRole("option", { name: /Bảng giá/ })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Nhân viên không thấy trang /admin/*", () => {
    renderDialog("STAFF");
    expect(screen.getByRole("option", { name: /Lịch sân hôm nay/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Bảng giá/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /Khách hàng/ })).toBeNull();
  });

  it("hiện 'Gần đây' của đúng người dùng, đứng trên cùng", () => {
    pushRecent(7, {
      type: "booking",
      id: "123",
      label: "Đơn #000123",
      href: "/admin/bookings?bookingId=123",
    });
    pushRecent(8, {
      type: "booking",
      id: "9",
      label: "Đơn #000009",
      href: "/admin/bookings?bookingId=9",
    });
    renderDialog("ADMIN", 7);
    expect(optionNames()[0]).toContain("Đơn #000123");
    expect(screen.queryByText(/000009/)).toBeNull();
  });

  it("ô nhập có nhãn (combobox có tên) và có nút Đóng aria-label", () => {
    const { onOpenChange } = renderDialog();
    expect(screen.getByRole("combobox", { name: "Tìm nhanh" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("kết quả (TC-169, TC-170)", () => {
  it("thứ tự nhóm, tối đa 5 dòng + 'Xem tất cả kết quả' trỏ /admin/customers?q=", async () => {
    const customers = Array.from({ length: 5 }, (_, i) =>
      person({ id: 40 + i, name: `Khách ${i}` }),
    );
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          bookings: { items: [booking()], hasMore: false },
          customers: { items: customers, hasMore: true },
          staff: {
            items: [person({ id: 90, name: "Nhân viên Một", matchedBy: "name" })],
            hasMore: false,
          },
          venues: { items: [venue()], hasMore: false },
        }),
      ),
    );
    renderDialog();
    type("an");
    await screen.findByText("Khách 0");
    const headings = Array.from(document.querySelectorAll("[cmdk-group-heading]")).map(
      (h) => h.textContent,
    );
    expect(headings).toEqual(
      ["Đơn", "Khách hàng", "Nhân viên", "Cụm sân", "Trang", "Hành động"].filter((h) =>
        headings.includes(h),
      ),
    );
    expect(headings.slice(0, 4)).toEqual(["Đơn", "Khách hàng", "Nhân viên", "Cụm sân"]);
    const customerRows = screen
      .getAllByRole("option")
      .filter((o) => /^Khách \d/.test(o.textContent ?? ""));
    expect(customerRows).toHaveLength(5);
    const seeAll = screen.getByRole("option", { name: "Xem tất cả kết quả" });
    expect(seeAll.getAttribute("data-href")).toBe("/admin/customers?q=an");
  });

  it("TC-170: dòng đơn hiện mã, khách, sân – cụm, thứ ngày, giờ VN, trạng thái", async () => {
    fetchMock.mockResolvedValue(
      okResponse(emptyData({ bookings: { items: [booking()], hasMore: false } })),
    );
    renderDialog();
    type("#000123");
    const row = await screen.findByRole("option", { name: /#000123/ });
    expect(row.textContent).toContain("#000123 · Nguyễn Văn An");
    expect(row.textContent).toContain("Sân 1 – CLB Pickleball Sao Mai");
    expect(row.textContent).toContain("Thứ Bảy 12/12/2026 18:00 – 19:30");
    expect(row.textContent).toContain("Đã xác nhận");
    expect(row.getAttribute("data-href")).toBe("/admin/bookings?bookingId=123");
  });

  it("Nhân viên: dòng đơn có SĐT (đã che nếu demo) và nhóm khách / nhân viên ẩn", async () => {
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          bookings: {
            items: [booking({ matchedBy: "phone", customerPhone: "09******67" })],
            hasMore: false,
          },
          customers: null,
          staff: null,
        }),
      ),
    );
    renderDialog("STAFF");
    type("0901");
    const row = await screen.findByRole("option", { name: /#000123/ });
    expect(row.textContent).toContain("09******67");
    expect(row.getAttribute("data-href")).toBe("/staff?venue=sao-mai&bookingId=123");
    expect(screen.queryByText("Khách hàng")).toBeNull();
    expect(screen.queryByText("Nhân viên")).toBeNull();
  });
});

// Lỗi 5xx / mạng được thử lại 1 lần (retryDelay 400 ms) sau debounce, nên mặc định 1000 ms của
// findBy* sát nút khi máy chạy cả bộ test nặng. Cho chờ dài hơn để không chập chờn.
const RETRY_WAIT = { timeout: 3000 };

describe("4 trạng thái (TC-171)", () => {
  it("đang tìm: skeleton + vùng aria-live 'Đang tìm…'", async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderDialog();
    type("an");
    expect(live().textContent).toBe("Đang tìm…");
    expect(live().getAttribute("aria-live")).toBe("polite");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(document.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3);
    // Trang / Hành động vẫn dùng được trong lúc chờ
    expect(screen.getByText("Trang")).toBeTruthy();
  });

  it("có dữ liệu: 'N kết quả' (đơn + khách + trang…)", async () => {
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          customers: { items: [person(), person({ id: 46, name: "Bình" })], hasMore: false },
        }),
      ),
    );
    renderDialog();
    type("binh");
    await waitFor(() => expect(live().textContent).toMatch(/^\d+ kết quả$/));
    expect(live().textContent).toBe("2 kết quả");
  });

  it("rỗng: 'Không tìm thấy kết quả cho “xyz”' + gợi ý", async () => {
    fetchMock.mockResolvedValue(okResponse(emptyData()));
    renderDialog();
    type("xyz");
    expect(await screen.findByText("Không tìm thấy kết quả cho “xyz”")).toBeTruthy();
    expect(screen.getByText(/Thử gõ mã đơn/)).toBeTruthy();
    expect(live().textContent).toBe("Không tìm thấy kết quả");
  });

  it("lỗi 500: 'Không tải được kết quả' + Thử lại (gọi lại), không hiện mã HTTP; Trang vẫn hiện", async () => {
    // Lỗi 5xx được thử lại 1 lần tự động, nên 2 lần đầu đều 500
    fetchMock
      .mockResolvedValueOnce(jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "x" } }))
      .mockResolvedValueOnce(jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "x" } }))
      .mockResolvedValueOnce(
        okResponse(emptyData({ customers: { items: [person()], hasMore: false } })),
      );
    renderDialog();
    type("an");
    expect(
      (await screen.findAllByText("Không tải được kết quả", undefined, RETRY_WAIT)).length,
    ).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/500|INTERNAL_ERROR/);
    expect(screen.getByText("Trang")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Nguyễn Văn An")).toBeTruthy();
  });

  it("lỗi mạng: cùng thông báo, có Thử lại", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderDialog();
    type("an");
    expect(
      (await screen.findAllByText("Không tải được kết quả", undefined, RETRY_WAIT)).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });

  it("429: câu riêng, không có nút Thử lại", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(429, { error: { code: "TOO_MANY_REQUESTS", message: "Quá nhiều" } }),
    );
    renderDialog();
    type("an");
    expect(
      (await screen.findAllByText("Bạn tìm quá nhanh, vui lòng thử lại sau ít phút")).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/429/);
  });

  it("400: câu 'Từ khoá tìm kiếm không hợp lệ' do frontend tự hiện theo error.code", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { error: { code: "BAD_REQUEST", message: "Dữ liệu không hợp lệ" } }),
    );
    renderDialog();
    type("an");
    expect((await screen.findAllByText("Từ khoá tìm kiếm không hợp lệ")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Dữ liệu không hợp lệ")).toBeNull();
  });

  it("1 chữ cái chỉ lọc Trang / Hành động, 0 yêu cầu", async () => {
    renderDialog();
    type("b");
    expect(screen.getByRole("option", { name: /Bảng giá/ })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 350));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("tài khoản demo (TC-172)", () => {
  it("masked: hiện chuỗi máy chủ trả + 'Đã ẩn trên bản demo'; email chỉ khi khớp theo email", async () => {
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          customers: {
            items: [
              person({ id: 1, name: "Khách Che", phone: "09******67", masked: true }),
              person({
                id: 2,
                name: "Khách Email",
                phone: "09******11",
                email: "n***@gmail.com",
                masked: true,
                matchedBy: "email",
              }),
              person({
                id: 3,
                name: "Khách Thật",
                phone: "0911222333",
                email: null,
                masked: false,
              }),
            ],
            hasMore: false,
          },
        }),
      ),
    );
    renderDialog();
    type("khach");
    const che = await screen.findByRole("option", { name: /Khách Che/ });
    expect(che.textContent).toContain("09******67");
    expect(che.textContent).toContain("Đã ẩn trên bản demo");
    expect(che.textContent).not.toContain("@");
    const email = screen.getByRole("option", { name: /Khách Email/ });
    expect(email.textContent).toContain("n***@gmail.com");
    const real = screen.getByRole("option", { name: /Khách Thật/ });
    expect(real.textContent).toContain("0911 222 333");
    expect(real.textContent).not.toContain("Đã ẩn");
  });
});

describe("bàn phím (TC-173)", () => {
  async function withResults() {
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          customers: { items: [person(), person({ id: 46, name: "Bình" })], hasMore: false },
        }),
      ),
    );
    renderDialog();
    type("an");
    await screen.findByText("Bình");
  }
  const selected = () =>
    document.querySelector('[cmdk-item][data-selected="true"]')?.textContent ?? "";

  it("mũi tên xuống / lên (vòng), Home, End chọn đúng dòng", async () => {
    await withResults();
    const options = screen.getAllByRole("option");
    expect(selected()).toBe(options[0]?.textContent);
    fireEvent.keyDown(input(), { key: "ArrowUp" });
    expect(selected()).toBe(options.at(-1)?.textContent);
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(selected()).toBe(options[0]?.textContent);
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(selected()).toBe(options[1]?.textContent);
    fireEvent.keyDown(input(), { key: "End" });
    expect(selected()).toBe(options.at(-1)?.textContent);
    fireEvent.keyDown(input(), { key: "Home" });
    expect(selected()).toBe(options[0]?.textContent);
  });

  it("Enter mở dòng đang chọn (router.push), đóng khung và ghi 'Gần đây' không có tên", async () => {
    renderDialogAfterResults();
    await screen.findByText("Bình");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/admin/customers?customerId=45");
    const stored = localStorage.getItem("sfm:quick-search:recent:7") ?? "";
    expect(stored).toContain("Khách hàng #45");
    expect(stored).not.toContain("Nguyễn Văn An");
    expect(stored).not.toContain("0901");
  });

  it("Ctrl+Enter / Cmd+Enter mở tab mới (noopener), không điều hướng, khung vẫn mở", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { onOpenChange } = renderDialogAfterResults();
    await screen.findByText("Bình");
    fireEvent.keyDown(input(), { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(input(), { key: "Enter", metaKey: true });
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledWith("/admin/customers?customerId=45", "_blank", "noopener");
    expect(push).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("bấm một dòng điều hướng và đóng khung", async () => {
    const { onOpenChange } = renderDialogAfterResults();
    const row = await screen.findByRole("option", { name: /Bình/ });
    fireEvent.click(row);
    expect(push).toHaveBeenCalledWith("/admin/customers?customerId=46");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  function renderDialogAfterResults() {
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          customers: { items: [person(), person({ id: 46, name: "Bình" })], hasMore: false },
        }),
      ),
    );
    const view = renderDialog();
    type("an");
    return view;
  }
});

describe("nhóm Trang đã chọn", () => {
  it("chọn một trang điều hướng tới href của trang", () => {
    renderDialog();
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Bảng giá/ }));
    expect(push).toHaveBeenCalledWith("/admin/pricing");
  });
});

describe("review PR-2", () => {
  it("C-1: chọn dòng Nhân viên không lưu chuỗi đã gõ (SĐT) vào 'Gần đây'", async () => {
    fetchMock.mockResolvedValue(
      okResponse(
        emptyData({
          staff: {
            items: [person({ id: 9, name: "Lê Nhân Viên", matchedBy: "phone" })],
            hasMore: false,
          },
        }),
      ),
    );
    renderDialog();
    type("0901234567");
    fireEvent.click(await screen.findByRole("option", { name: /Lê Nhân Viên/ }));
    // Điều hướng vẫn dùng chuỗi gõ để lọc danh sách...
    expect(push).toHaveBeenCalledWith("/admin/staff?q=0901234567");
    // ...nhưng "Gần đây" chỉ có mã và đường dẫn trơn
    const stored = localStorage.getItem("sfm:quick-search:recent:7") ?? "";
    expect(stored).not.toContain("0901234567");
    expect(stored).not.toMatch(/q=/);
    expect(stored).toContain('"href":"/admin/staff"');
  });

  it("TB-3: mất mạng giữa chừng → 'Không tải được kết quả' + Thử lại, không phải 'Không tìm thấy'", async () => {
    onlineManager.setOnline(false);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderDialog();
    type("an");
    expect(
      (await screen.findAllByText("Không tải được kết quả", undefined, RETRY_WAIT)).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    expect(screen.queryByText(/Không tìm thấy kết quả/)).toBeNull();
  });

  it("T-2: dòng 'Trang' đang chọn, kết quả máy chủ về → dòng đơn khớp mã thành dòng được chọn", async () => {
    let resolve: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((r) => (resolve = r)));
    renderDialog();
    type("don");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const selected = () =>
      document.querySelector('[cmdk-item][data-selected="true"]')?.textContent ?? "";
    expect(selected()).toContain("Đơn đặt sân");
    resolve(okResponse(emptyData({ bookings: { items: [booking()], hasMore: false } })));
    await waitFor(() => expect(selected()).toContain("#000123"));
  });

  it("T-3: 'Xem tất cả' giữ chuỗi của dữ liệu đang hiện, không nhảy sang chuỗi mới khi còn kết quả cũ", async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse(emptyData({ customers: { items: [person()], hasMore: true } })),
    );
    renderDialog();
    type("an");
    const seeAll = await screen.findByRole("option", { name: "Xem tất cả kết quả" });
    expect(seeAll.getAttribute("data-href")).toBe("/admin/customers?q=an");
    fetchMock.mockReturnValue(new Promise(() => {}));
    type("anh");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(
      screen.getByRole("option", { name: "Xem tất cả kết quả" }).getAttribute("data-href"),
    ).toBe("/admin/customers?q=an");
  });

  it("BR-04: 'Mở hướng dẫn sử dụng' bắt đầu bài chính của vai trò, không điều hướng, không vào 'Gần đây'", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { onOpenChange } = renderDialog("STAFF");
      fireEvent.click(screen.getByRole("option", { name: /Mở hướng dẫn sử dụng/ }));
      expect(onOpenChange).toHaveBeenCalledWith(false);
      await vi.advanceTimersByTimeAsync(10);
      expect(getTourState().run?.tourId).toBe(PRIMARY_TOUR.STAFF);
      expect(push).not.toHaveBeenCalled();
      expect(localStorage.getItem("sfm:quick-search:recent:7")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
