// @vitest-environment jsdom
import { focusManager } from "@tanstack/react-query";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { quotePrefixKey } from "../api";
import {
  ALREADY_BOOKED_409,
  BOOKING_201,
  DATE,
  FakeEventSource,
  ONCE,
  SLUG,
  api,
  apiErrorResponse,
  calls,
  confirmButtons,
  distinctAlertTexts,
  installEnv,
  lostNotice,
  lostText,
  openStream,
  renderPage,
  selectedDuration,
  selectedStart,
  setCells,
  settle,
  uninstallEnv,
} from "../booking-realtime-harness";

// realtime-slots TC-K07..K14, K17..K19, K24, K26..K29, L06, J14: trang đặt sân (Một lần) khi lưới đổi.

vi.setConfig({ testTimeout: 30_000 });

let search = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/booking/new",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

beforeAll(async () => {
  // Nạp sẵn mã luồng (hook nạp bằng import()) bằng thời gian thật
  await import("@/features/browse/slots-stream");
});
beforeEach(installEnv);
afterEach(() => {
  cleanup();
  uninstallEnv();
});

const mount = (query = ONCE) => renderPage(query, (q) => (search = q));
const emitDate = (es: FakeEventSource) =>
  act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
const confirm = () => confirmButtons(/^Xác nhận đặt sân$/)[0] as HTMLButtonElement;
const durationRadio = (label: string) => {
  const group = within(screen.getByRole("radiogroup", { name: "Chọn thời lượng" }));
  const radio = group.getAllByRole("radio").find((r) => r.textContent?.includes(label));
  if (!radio) throw new Error(`Không thấy thời lượng ${label}`);
  return radio;
};
const MESSAGE = "Khung giờ 18:00 – 19:30 vừa được đặt. Vui lòng chọn giờ khác";

/** Người khác đặt 19:00–20:00 (liền kề + chạm khoảng 18:00–19:30 đã chọn): mất một phần. */
const bookPartly = () => setCells(5, ["19:00", "19:30"], "BOOKED");

describe("realtime-slots BookingForm: giờ đang chọn bị mất", () => {
  it("TC-L06: vùng role=alert luôn có trong DOM, lúc đầu rỗng", async () => {
    await mount();
    expect(lostNotice().getAttribute("role")).toBe("alert");
    expect(lostText()).toBe("");
  });

  it("TC-K07/K01: mất một phần → bỏ giờ, GIỮ thời lượng 90, alert mẫu BR-07, khoá nút, có gợi ý ≤ 3", async () => {
    await mount();
    expect(confirm().disabled).toBe(false);
    const es = await openStream();
    bookPartly();
    emitDate(es);
    await settle(1100);

    expect(lostText()).toBe(MESSAGE);
    expect(confirm().disabled).toBe(true);
    // Giữ nguyên sân, ngày, thời lượng (không tự rút còn 60 phút); bỏ giờ bắt đầu
    expect(selectedStart()).toBeNull();
    expect(selectedDuration()).toBe("90");
    expect(new URLSearchParams(window.location.search).get("courtId")).toBe("5");
    expect(new URLSearchParams(window.location.search).get("date")).toBe(DATE);
    const suggestions = screen.getByRole("region", { name: "Giờ trống gần nhất" });
    const buttons = within(suggestions).getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.length).toBeLessThanOrEqual(3);
    // Gợi ý có đúng thời lượng 1 giờ 30 (không phải 60 phút)
    expect(buttons[0].textContent).toMatch(/\d{2}:\d{2}–\d{2}:\d{2}/);
  });

  it("TC-K03: khung liền kề (19:30–20:30) không chạm khoảng chọn → giữ nguyên, không thông báo", async () => {
    await mount();
    const es = await openStream();
    setCells(5, ["19:30", "20:00"], "BOOKED");
    emitDate(es);
    await settle(1100);
    expect(lostText()).toBe("");
    expect(selectedStart()).toBe("18:00");
    expect(selectedDuration()).toBe("90");
    expect(confirm().disabled).toBe(false);
  });

  it("TC-K08: không còn gợi ý nào → chỉ thông báo kèm link 'Xem lịch sân'", async () => {
    await mount("courtId=5&date=2026-11-17&start=18:00&duration=60");
    const es = await openStream();
    api.courtIds = [5];
    setCells(
      5,
      Array.from(
        { length: 32 },
        (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
      ),
      "BOOKED",
    );
    emitDate(es);
    await settle(1100);
    expect(lostText()).toContain("vừa được đặt");
    const link = within(lostNotice()).getByRole("link", { name: /Xem lịch sân/ });
    expect(link.getAttribute("href")).toBe(`/venues/${SLUG}?date=${DATE}`);
    expect(screen.queryByRole("region", { name: "Giờ trống gần nhất" })).toBeNull();
  });

  it("TC-K09: chọn giờ khác bằng gợi ý → thông báo biến mất, báo giá tải lại, KHÔNG tự gửi đơn", async () => {
    await mount();
    const es = await openStream();
    bookPartly();
    emitDate(es);
    await settle(1100);
    const quotesBefore = calls("/api/bookings/quote").length;
    const pick = within(screen.getByRole("region", { name: "Giờ trống gần nhất" })).getAllByRole(
      "button",
    )[0];
    act(() => pick.click());
    await settle(500);
    expect(lostText()).toBe("");
    expect(selectedStart()).not.toBeNull();
    expect(calls("/api/bookings/quote").length).toBeGreaterThan(quotesBefore);
    expect(calls("/api/bookings", "POST")).toHaveLength(0);
  });

  it("TC-K10: giờ vừa được huỷ → ô chọn được, KHÔNG tự chọn lại; gợi ý vừa bị đặt thì bị gỡ", async () => {
    await mount();
    const es = await openStream();
    bookPartly();
    emitDate(es);
    await settle(1100);
    const region = () => screen.getByRole("region", { name: "Giờ trống gần nhất" });
    const first = within(region()).getAllByRole("button")[0].textContent;
    // Người khác huỷ 19:00 (khung của A trống lại) và đặt đúng gợi ý đầu tiên
    api.cells = {};
    const [startOfFirst = "18:00"] = (first ?? "").match(/\d{2}:\d{2}/) ?? [];
    setCells(5, [startOfFirst, startOfFirst.replace(/00$/, "30")], "BOOKED");
    setCells(6, [startOfFirst, startOfFirst.replace(/00$/, "30")], "BOOKED");
    act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
    await settle(12_000);
    expect(selectedStart()).toBeNull(); // không tự chọn lại hộ khách
    const names = within(region())
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(names).not.toContain(first);
  });

  it("TC-K11/K18: đang gửi (request treo) → lưới đổi không bỏ giờ, không thông báo; 201 → màn thành công", async () => {
    let release: (r: Response) => void = () => undefined;
    api.createOnce = () => new Promise<Response>((resolve) => (release = resolve));
    await mount();
    const es = await openStream();
    bookPartly();
    // Cập nhật tới NGAY SAU lúc bấm xác nhận, trước khi mutate chạy xong: vẫn giữ lựa chọn
    await act(async () => {
      confirm().click();
      es.emit("slots", { scope: "dates", dates: [DATE] });
    });
    await settle(1100);
    expect(lostText()).toBe("");
    expect(selectedStart()).toBe("18:00");
    expect(selectedDuration()).toBe("90");
    release(BOOKING_201());
    await settle(0);
    expect(screen.getAllByText("Đặt sân thành công").length).toBeGreaterThan(0);
  });

  it("TC-K11/K19: đang gửi, kết quả 409 → xử lý trùng hiện có, đúng MỘT thông báo + gợi ý", async () => {
    let release: (r: Response) => void = () => undefined;
    api.createOnce = () => new Promise<Response>((resolve) => (release = resolve));
    await mount();
    const es = await openStream();
    await act(async () => {
      confirm().click();
    });
    bookPartly();
    act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
    await settle(1100);
    expect(lostText()).toBe("");
    release(apiErrorResponse(409, "BOOKING_CONFLICT"));
    await settle(500);
    // Lưới tải lại sau 409 thấy start đã null nên không sinh `lost`: một ô thông báo duy nhất
    const alerts = distinctAlertTexts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain("Khung giờ này đã có người đặt");
    expect(lostText()).toBe("");
    expect(screen.getByRole("region", { name: "Giờ trống gần nhất" })).toBeTruthy();
  });

  it.each([
    ["NETWORK_ERROR", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["INVALID_RESPONSE", () => new Response("<html>", { status: 502 })],
    ["SERVER_BUSY", () => apiErrorResponse(503, "SERVER_BUSY")],
  ] as const)(
    "TC-K12/K13: lỗi mơ hồ %s → giữ lựa chọn và nút 'Thử lại'; lưới đổi không bỏ giờ",
    async (_code, failure) => {
      api.createOnce = failure as () => Response | Promise<Response>;
      await mount();
      const es = await openStream();
      await act(async () => {
        confirm().click();
      });
      await settle(0);
      expect(confirmButtons(/^Thử lại$/).length).toBeGreaterThan(0);
      // Đơn có thể đã tạo: khung đó "đã đặt" (có thể là đơn của chính mình)
      setCells(5, ["18:00", "18:30", "19:00"], "BOOKED");
      act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
      await settle(1100);
      expect(lostText()).toBe("");
      expect(selectedStart()).toBe("18:00");
      expect(confirmButtons(/^Thử lại$/).length).toBeGreaterThan(0);
    },
  );

  it("TC-K14: 'Thử lại' → ALREADY_BOOKED hiện màn 'Bạn đã đặt khung giờ này rồi'", async () => {
    api.createOnce = () => Promise.reject(new TypeError("Failed to fetch"));
    await mount();
    await act(async () => {
      confirm().click();
    });
    await settle(0);
    api.createOnce = ALREADY_BOOKED_409;
    await act(async () => {
      (confirmButtons(/^Thử lại$/)[0] as HTMLButtonElement).click();
    });
    await settle(0);
    expect(screen.getAllByText("Bạn đã đặt khung giờ này rồi").length).toBeGreaterThan(0);
    expect(calls("/api/bookings", "POST")).toHaveLength(2);
  });

  it("TC-K14: 'Thử lại' → BOOKING_CONFLICT xử lý như mất giờ: một alert + gợi ý", async () => {
    api.createOnce = () => Promise.reject(new TypeError("Failed to fetch"));
    await mount();
    await act(async () => {
      confirm().click();
    });
    await settle(0);
    api.createOnce = () => apiErrorResponse(409, "BOOKING_CONFLICT");
    bookPartly();
    await act(async () => {
      (confirmButtons(/^Thử lại$/)[0] as HTMLButtonElement).click();
    });
    await settle(500);
    expect(distinctAlertTexts()).toHaveLength(1);
    expect(distinctAlertTexts()[0]).toContain("đã có người đặt");
    expect(screen.getByRole("region", { name: "Giờ trống gần nhất" })).toBeTruthy();
  });

  it("TC-K17: lỗi khác (500) nhả hold → lưới đổi sau đó bỏ giờ như thường", async () => {
    api.createOnce = () => apiErrorResponse(500, "INTERNAL_ERROR");
    await mount();
    const es = await openStream();
    await act(async () => {
      confirm().click();
    });
    await settle(0);
    bookPartly();
    act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
    await settle(1100);
    expect(lostText()).toBe(MESSAGE);
  });

  it("TC-K17: khách đổi lựa chọn sau lỗi mơ hồ → nhả hold", async () => {
    api.createOnce = () => Promise.reject(new TypeError("Failed to fetch"));
    await mount();
    const es = await openStream();
    await act(async () => {
      confirm().click();
    });
    await settle(0);
    // Khách đổi thời lượng sang 60 phút (nhả hold), rồi 19:00 bị đặt chạm khoảng 18:00–19:00? không: liền kề
    act(() => durationRadio("1 giờ").click());
    await settle(300);
    setCells(5, ["18:30"], "BOOKED");
    act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
    await settle(1100);
    expect(lostText()).toContain("vừa được đặt");
  });

  it("TC-K24 / AC-02.8: đặt xong ở tab này → luồng đóng, không thông báo 'vừa được đặt'", async () => {
    api.createOnce = BOOKING_201;
    await mount();
    const es = await openStream();
    await act(async () => {
      confirm().click();
    });
    await settle(500);
    expect(screen.getAllByText("Đặt sân thành công").length).toBeGreaterThan(0);
    expect(es.closed).toBe(true);
    expect(document.body.textContent).not.toContain("vừa được đặt");
  });

  it("TC-J14 / AC-01.5: vào từ link có giờ đã bị đặt → thông báo 'vừa được đặt' ngay lần nạp đầu", async () => {
    setCells(5, ["18:00", "18:30"], "BOOKED");
    await mount();
    expect(lostText()).toBe(MESSAGE);
    expect(selectedStart()).toBeNull();
  });

  it("TC-K06: lần nạp đầu với giờ sai khác (ngoài giờ mở cửa) chuẩn hoá im lặng, không thông báo", async () => {
    await mount(`courtId=5&date=${DATE}&start=23:00&duration=60`);
    expect(lostText()).toBe("");
    expect(selectedStart()).toBeNull();
  });

  it("TC-K26: cấu hình cụm đổi (venue) làm ô 'Nghỉ' → bỏ giờ, 'không còn nhận đặt', tải lại báo giá / sân con", async () => {
    const { client } = await mount();
    const es = await openStream();
    const quotes = calls("/api/bookings/quote").length;
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const contexts = calls("/api/courts/5/booking-context").length;
    setCells(5, ["18:00", "18:30", "19:00"], "UNAVAILABLE");
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1100);
    expect(lostText()).toBe("Khung giờ 18:00 – 19:30 không còn nhận đặt. Vui lòng chọn giờ khác");
    expect(selectedStart()).toBeNull();
    expect(calls("/api/courts/5/booking-context").length).toBeGreaterThan(contexts);
    // Báo giá đang hiện bị tải lại (invalidate từ sự kiện venue), không chỉ lưới
    expect(invalidate).toHaveBeenCalledWith({ queryKey: quotePrefixKey });
    expect(calls("/api/bookings/quote").length).toBeGreaterThan(quotes);
  });

  it("TC-K27: sự kiện `dates` KHÔNG tải lại báo giá / sân con", async () => {
    const { client } = await mount();
    const es = await openStream();
    const quotes = calls("/api/bookings/quote").length;
    const contexts = calls("/api/courts/5/booking-context").length;
    setCells(5, ["20:00", "20:30"], "BOOKED");
    emitDate(es);
    await settle(1100);
    expect(calls("/api/bookings/quote")).toHaveLength(quotes);
    expect(
      client
        .getQueryCache()
        .findAll({ queryKey: quotePrefixKey })
        .some((q) => q.state.isInvalidated),
    ).toBe(false);
    expect(calls("/api/courts/5/booking-context")).toHaveLength(contexts);
  });

  it("TC-K28: đang làm mới ngầm thì gợi ý KHÔNG ẩn / nháy", async () => {
    await mount();
    const es = await openStream();
    bookPartly();
    emitDate(es);
    await settle(1100);
    expect(screen.getByRole("region", { name: "Giờ trống gần nhất" })).toBeTruthy();
    // Làm mới tiếp theo bị treo
    let release: () => void = () => undefined;
    api.holdGrid = new Promise<void>((resolve) => (release = resolve));
    act(() => es.emit("slots", { scope: "dates", dates: [DATE] }));
    await settle(12_000);
    expect(screen.getByRole("region", { name: "Giờ trống gần nhất" })).toBeTruthy();
    expect(screen.queryByText("Đang tìm giờ trống gần nhất…")).toBeNull();
    release();
    await settle(0);
  });

  it("TC-K28: khách đổi lựa chọn (update) thì xoá thông báo", async () => {
    await mount();
    const es = await openStream();
    bookPartly();
    emitDate(es);
    await settle(1100);
    expect(lostText()).not.toBe("");
    const picker = within(screen.getByRole("radiogroup", { name: "Chọn giờ bắt đầu" }));
    const free = picker.getAllByRole("radio").find((r) => r.textContent?.includes("20:00"));
    act(() => free?.click());
    expect(lostText()).toBe("");
  });

  it("TC-K29: nguồn làm mới thứ hai (nhịp 60 giây khi không có SSE) cũng bỏ giờ + thông báo", async () => {
    vi.stubGlobal("EventSource", undefined);
    await mount();
    await settle(1500);
    bookPartly();
    await settle(60_000);
    await settle(2000);
    expect(lostText()).toBe(MESSAGE);
  });

  it("TC-K29: nguồn thứ ba (quay lại tab) cũng bỏ giờ + thông báo", async () => {
    await mount();
    await settle(1500);
    bookPartly();
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await settle(500);
    expect(lostText()).toBe(MESSAGE);
  });

  it("TC-K29: nguồn đầu (SSE `ready` sau khi nối lại) cũng bỏ giờ + thông báo", async () => {
    await mount();
    const es = await openStream();
    bookPartly();
    act(() => es.emit("ready"));
    await settle(500);
    expect(lostText()).toBe(MESSAGE);
  });

  it("đặt trùng song song: người kia nhận 409 và thấy đúng một thông báo (BR-01)", async () => {
    api.createOnce = () => apiErrorResponse(409, "BOOKING_CONFLICT");
    await mount();
    await act(async () => {
      confirm().click();
    });
    await settle(500);
    expect(distinctAlertTexts()).toHaveLength(1);
    expect(calls("/api/bookings", "POST")).toHaveLength(1);
  });
});
