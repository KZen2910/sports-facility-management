// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { court, scheduleResponse } from "../fixtures";
import type { StaffVenue } from "../types";
import { StaffSchedulePage } from "./staff-schedule-page";

// staff-schedule TC-086 (4 trạng thái + chưa gán + không có sân) và TC-087 (chọn cụm theo ?venue).

const replace = vi.fn();
const push = vi.fn();
const refresh = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push, refresh }),
  useSearchParams: () => search,
}));
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: (m: string) => toastError(m) },
}));

const venue = (slug: string, name: string, isActive = true): StaffVenue => ({
  id: slug.length,
  slug,
  name,
  isActive,
});
const SAO_MAI = venue("clb-pickleball-sao-mai", "CLB Pickleball Sao Mai");
const DEM_XANH = venue("san-cau-long-dem-xanh", "Sân cầu lông Đêm Xanh", false);
const ANH_DUONG = venue("san-the-thao-anh-duong", "Sân thể thao Ánh Dương");

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Handler = (url: string) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const requests: string[] = [];

function serve(venues: StaffVenue[], schedule: Handler) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    requests.push(url);
    if (url === "/api/staff/venues") {
      return json(200, { data: venues, meta: { serverTime: "2026-11-19T10:45:00.000Z" } });
    }
    return schedule(url);
  });
}

function setup(query = "") {
  search = new URLSearchParams(query);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StaffSchedulePage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  [replace, push, refresh, toastError, fetchMock].forEach((f) => f.mockReset());
  requests.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const scheduleCalls = () => requests.filter((u) => u.includes("/schedule"));

describe("TC-086 trạng thái của trang", () => {
  it("đang tải: skeleton; có dữ liệu: h1 có ngày, tóm tắt, lưới", async () => {
    serve([SAO_MAI], () => json(200, scheduleResponse()));
    setup();
    expect(screen.getByTestId("schedule-skeleton")).toBeTruthy();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Lịch sân hôm nay – Thứ Năm, 19/11/2026",
    );
    expect(screen.getByText("Cập nhật lúc 17:45")).toBeTruthy();
    expect(document.querySelector('[data-booking-id="101"]')).not.toBeNull();
  });

  it("chưa được gán cụm nào: câu rỗng, không lưới, không gọi lịch", async () => {
    serve([], () => json(500, {}));
    setup();
    await screen.findByText("Bạn chưa được phân công cụm sân nào. Vui lòng liên hệ Quản lý.");
    expect(scheduleCalls()).toHaveLength(0);
    expect(screen.queryByTestId("schedule-scroller")).toBeNull();
  });

  it("cụm không có sân con: câu TL-8, không lưới", async () => {
    serve([SAO_MAI], () =>
      json(200, scheduleResponse({ courts: [], summary: { total: 0, checkedIn: 0 } })),
    );
    setup();
    await screen.findByText("Cụm sân này chưa có sân con đang hoạt động");
    expect(screen.queryByTestId("schedule-scroller")).toBeNull();
  });

  it("có sân, 0 đơn: lưới trống + 'Hôm nay chưa có đơn nào…', không 'Đã nhận sân 0/0', vẫn có Làm mới", async () => {
    serve([SAO_MAI], () =>
      json(
        200,
        scheduleResponse({
          courts: [court({ bookings: [] })],
          summary: { total: 0, checkedIn: 0 },
        }),
      ),
    );
    setup();
    await screen.findByText("Hôm nay chưa có đơn nào ở cụm này");
    expect(screen.queryByText(/Đã nhận sân 0\/0/)).toBeNull();
    expect(screen.getByTestId("schedule-scroller")).toBeTruthy();
    expect(screen.getByText(/Cập nhật lúc/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Làm mới" })).toBeTruthy();
  });

  it("lỗi tải lịch: 'Không tải được lịch sân' + Thử lại → có dữ liệu", async () => {
    let fail = true;
    serve([SAO_MAI], () =>
      fail
        ? json(500, { error: { code: "INTERNAL_ERROR", message: "x" } })
        : json(200, scheduleResponse()),
    );
    setup();
    await screen.findByText("Không tải được lịch sân");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
  });

  it("làm mới lỗi khi đã có dữ liệu: giữ lưới + 'Không cập nhật được lúc …'", async () => {
    let fail = false;
    serve([SAO_MAI], () =>
      fail
        ? json(500, { error: { code: "INTERNAL_ERROR", message: "x" } })
        : json(200, scheduleResponse()),
    );
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    fail = true;
    fireEvent.click(screen.getByRole("button", { name: "Làm mới" }));
    await screen.findByText(/Không cập nhật được lúc \d{2}:\d{2}/);
    expect(document.querySelector('[data-booking-id="101"]')).not.toBeNull();
  });

  // staff-schedule TC-085 ca Q-QA-04 (QA bổ sung): trang mở qua nửa đêm, lần làm mới trả data.date mới
  // → đóng bảng chi tiết và hộp xác nhận, kể cả khi ngày mới có đơn trùng id (không dựa vào đơn biến mất).
  it("qua nửa đêm: data.date đổi → đóng bảng chi tiết và hộp xác nhận (Q-QA-04)", async () => {
    let nextDay = false;
    serve([SAO_MAI], () =>
      json(
        200,
        nextDay
          ? scheduleResponse({ date: "2026-11-20" }, "2026-11-19T17:00:30.000Z")
          : scheduleResponse(),
      ),
    );
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    fireEvent.click(document.querySelector<HTMLElement>('[data-booking-id="101"]')!);
    fireEvent.click(await screen.findByRole("button", { name: "Check-in" }));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();

    nextDay = true;
    // Hộp đang mở nên nút "Làm mới" bị ẩn khỏi cây a11y: bấm trực tiếp (thay cho polling 60 giây)
    const refreshButton = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Làm mới"),
    );
    fireEvent.click(refreshButton!);
    await screen.findByRole("heading", { level: 1, name: /20\/11\/2026/ });
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(document.querySelector('[data-slot="sheet-content"]')).toBeNull();
    });
  });
});

describe("TC-087 chọn cụm", () => {
  it("1 cụm: chỉ hiện tên, không select", async () => {
    serve([SAO_MAI], () => json(200, scheduleResponse()));
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("CLB Pickleball Sao Mai")).toBeTruthy();
  });

  it("3 cụm: select 'Cụm sân', mặc định cụm đầu, cụm ngừng ghi nhãn; đổi → router.replace", async () => {
    serve([SAO_MAI, DEM_XANH, ANH_DUONG], () => json(200, scheduleResponse()));
    setup();
    const select = (await screen.findByLabelText("Cụm sân")) as HTMLSelectElement;
    expect(select.value).toBe(SAO_MAI.slug);
    expect([...select.options].map((o) => o.text)).toEqual([
      "CLB Pickleball Sao Mai",
      "Sân cầu lông Đêm Xanh (Ngừng hoạt động)",
      "Sân thể thao Ánh Dương",
    ]);
    await waitFor(() => expect(scheduleCalls()[0]).toContain(`/venues/${SAO_MAI.slug}/schedule`));
    fireEvent.change(select, { target: { value: ANH_DUONG.slug } });
    expect(replace).toHaveBeenCalledWith(`/staff?venue=${ANH_DUONG.slug}`, { scroll: false });
  });

  it("?venue hợp lệ → chọn đúng cụm", async () => {
    serve([SAO_MAI, ANH_DUONG], () => json(200, scheduleResponse()));
    setup(`venue=${ANH_DUONG.slug}`);
    const select = (await screen.findByLabelText("Cụm sân")) as HTMLSelectElement;
    expect(select.value).toBe(ANH_DUONG.slug);
    await waitFor(() => expect(scheduleCalls()[0]).toContain(ANH_DUONG.slug));
  });

  it("?venue không được gán → về cụm đầu + toast, không gọi lịch của slug đó", async () => {
    serve([SAO_MAI, ANH_DUONG], () => json(200, scheduleResponse()));
    setup("venue=nha-thi-dau-binh-minh");
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/staff?venue=${SAO_MAI.slug}`, { scroll: false }),
    );
    expect(toastError).toHaveBeenCalledWith("Bạn không được phân công ở cụm sân này");
    expect(toastError).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(scheduleCalls().length).toBeGreaterThan(0));
    expect(scheduleCalls().some((u) => u.includes("binh-minh"))).toBe(false);
  });

  it("lịch trả 404 VENUE_NOT_FOUND (bị gỡ giữa chừng) → toast, về cụm còn lại", async () => {
    serve([SAO_MAI, ANH_DUONG], (url) =>
      url.includes(SAO_MAI.slug)
        ? json(404, { error: { code: "VENUE_NOT_FOUND", message: "x" } })
        : json(200, scheduleResponse()),
    );
    setup(`venue=${SAO_MAI.slug}`);
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Bạn không được phân công ở cụm sân này"),
    );
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/staff?venue=${ANH_DUONG.slug}`, { scroll: false }),
    );
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("lịch trả 401 → /login?next=…; 403 → router.refresh()", async () => {
    serve([SAO_MAI], () => json(401, { error: { code: "UNAUTHORIZED", message: "x" } }));
    setup();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?next=/)),
    );
    cleanup();
    serve([SAO_MAI], () => json(403, { error: { code: "FORBIDDEN", message: "x" } }));
    setup();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});

// ux-power FE-11, TC-181: đích Enter của Tìm nhanh /staff?venue=<slug>&bookingId=<id>.
describe("TC-181 ?bookingId= từ Tìm nhanh", () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  it("đúng cụm + đơn có trong lịch hôm nay: cuộn tới khối đơn, mở bảng chi tiết, bỏ bookingId khỏi URL", async () => {
    serve([SAO_MAI], () => json(200, scheduleResponse()));
    setup(`venue=${SAO_MAI.slug}&bookingId=101`);
    expect(await screen.findByRole("heading", { name: "Đơn #000101" })).toBeTruthy();
    await waitFor(() =>
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" }),
    );
    expect(replace).toHaveBeenCalledWith(`/staff?venue=${SAO_MAI.slug}`, { scroll: false });
    expect(toastError).not.toHaveBeenCalled();
  });

  it("đơn không có trong lịch (đã huỷ, ngày khác, sai mã): báo lỗi, không mở bảng, vẫn bỏ tham số", async () => {
    serve([SAO_MAI], () => json(200, scheduleResponse()));
    setup(`venue=${SAO_MAI.slug}&bookingId=999`);
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Không thấy đơn này trong lịch hôm nay của cụm đang chọn",
      ),
    );
    expect(screen.queryByRole("heading", { name: /Đơn #/ })).toBeNull();
    expect(replace).toHaveBeenCalledWith(`/staff?venue=${SAO_MAI.slug}`, { scroll: false });
  });

  it("bookingId sai dạng ('abc', '1e3'): báo lỗi, không ném", async () => {
    serve([SAO_MAI], () => json(200, scheduleResponse()));
    setup(`venue=${SAO_MAI.slug}&bookingId=abc`);
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("heading", { name: /Đơn #/ })).toBeNull();
  });

  it("không có bookingId: không mở gì, không đổi URL", async () => {
    serve([SAO_MAI], () => json(200, scheduleResponse()));
    setup(`venue=${SAO_MAI.slug}`);
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    expect(screen.queryByRole("heading", { name: /Đơn #/ })).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});
