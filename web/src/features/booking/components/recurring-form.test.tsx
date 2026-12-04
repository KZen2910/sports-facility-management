// @vitest-environment jsdom
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makePreview } from "../test-fixtures";
import {
  DATE,
  RECURRING,
  FakeEventSource,
  api,
  apiErrorResponse,
  calls,
  confirmButtons,
  distinctAlertTexts,
  installEnv,
  lostText,
  openStream,
  recurring201,
  renderPage,
  selectedStart,
  setCells,
  settle,
  uninstallEnv,
} from "../booking-realtime-harness";

// realtime-slots TC-K13, K16, K20, K21, K23: trang đặt sân ở chế độ Định kỳ khi lưới / xem trước đổi.

vi.setConfig({ testTimeout: 30_000 });

let search = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/booking/new",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

beforeAll(async () => {
  await import("@/features/browse/slots-stream");
});
beforeEach(installEnv);
afterEach(() => {
  cleanup();
  uninstallEnv();
});

const mount = () => renderPage(RECURRING, (q) => (search = q));
const confirm = () => confirmButtons(/^Xác nhận đặt 8 buổi$/)[0] as HTMLButtonElement;
const emitDates = (es: FakeEventSource, dates: string[]) =>
  act(() => es.emit("slots", { scope: "dates", dates }));
const SESSION_2 = "2026-11-24";
const MESSAGE = "Khung giờ 18:00 – 19:30 vừa được đặt. Vui lòng chọn giờ khác";

describe("realtime-slots Định kỳ", () => {
  it("TC-K20: buổi đầu bị đặt → như Một lần: bỏ giờ, giữ thời lượng, alert, gợi ý", async () => {
    await mount();
    expect(confirm().disabled).toBe(false);
    const es = await openStream();
    setCells(5, ["19:00", "19:30"], "BOOKED");
    emitDates(es, [DATE]);
    await settle(1100);
    expect(lostText()).toBe(MESSAGE);
    expect(selectedStart()).toBeNull();
    expect(new URLSearchParams(window.location.search).get("duration")).toBe("90");
    expect(new URLSearchParams(window.location.search).get("mode")).toBe("recurring");
    expect(new URLSearchParams(window.location.search).get("weeks")).toBe("8");
    expect(
      within(screen.getByRole("region", { name: "Giờ trống gần nhất" })).getAllByRole("button")
        .length,
    ).toBeLessThanOrEqual(3);
  });

  it("TC-K21: buổi +7 bị đặt rồi bị huỷ → xem trước tải lại, 'Đã có người đặt' rồi 'Trống'; nút theo quy tắc trùng", async () => {
    await mount();
    const es = await openStream();
    const before = calls("/api/recurring-bookings/preview").length;
    expect(confirm().disabled).toBe(false);

    api.preview = (weeks) => makePreview(weeks, { 2: "BOOKED" });
    emitDates(es, [SESSION_2]);
    await settle(1100);
    expect(calls("/api/recurring-bookings/preview").length).toBeGreaterThan(before);
    expect(screen.getAllByText("Đã có người đặt").length).toBeGreaterThan(0);
    expect(confirm().disabled).toBe(true);
    // Lưới của ngày đang xem không đổi vì sự kiện không nhắc ngày đó
    expect(lostText()).toBe("");
    expect(selectedStart()).toBe("18:00");

    api.preview = (weeks) => makePreview(weeks);
    emitDates(es, [SESSION_2]);
    await settle(21_000);
    expect(screen.queryAllByText("Đã có người đặt")).toHaveLength(0);
    expect(confirm().disabled).toBe(false);
  });

  it("TC-K22 (tích hợp): `ready` tải lại xem trước", async () => {
    await mount();
    const es = await openStream();
    const before = calls("/api/recurring-bookings/preview").length;
    api.preview = (weeks) => makePreview(weeks, { 3: "BOOKED" });
    act(() => es.emit("ready"));
    await settle(500);
    expect(calls("/api/recurring-bookings/preview").length).toBeGreaterThan(before);
    expect(screen.getAllByText("Đã có người đặt").length).toBeGreaterThan(0);
  });

  it("TC-K23: buổi ngoài 14 ngày không có cập nhật real-time; xác nhận bị trùng nhận 409 kèm ngày trùng", async () => {
    await mount();
    const es = await openStream();
    await settle(500);
    await settle(500);
    const before = calls("/api/recurring-bookings/preview").length;
    emitDates(es, ["2026-11-20"]); // máy chủ chỉ phát ngày trong 14 ngày; ngày này không phải buổi nào của chuỗi
    await settle(25_000);
    expect(calls("/api/recurring-bookings/preview")).toHaveLength(before);
    api.createSeries = () =>
      apiErrorResponse(409, "BOOKING_CONFLICT", { conflictDates: ["2026-12-15"] });
    await act(async () => {
      confirm().click();
    });
    await settle(500);
    expect(distinctAlertTexts().join(" ")).toContain("Có 1 buổi đã có người đặt");
    expect(distinctAlertTexts().join(" ")).toContain("15/12");
  });

  it.each([
    ["NETWORK_ERROR", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["INVALID_RESPONSE", () => new Response("<html>", { status: 502 })],
    ["SERVER_BUSY", () => apiErrorResponse(503, "SERVER_BUSY")],
  ] as const)(
    "TC-K13: lỗi mơ hồ %s khi đặt chuỗi → có 'Thử lại', giữ lựa chọn",
    async (_code, failure) => {
      api.createSeries = failure as () => Response | Promise<Response>;
      await mount();
      const es = await openStream();
      await act(async () => {
        confirm().click();
      });
      await settle(0);
      expect(confirmButtons(/^Thử lại$/).length).toBeGreaterThan(0);
      setCells(5, ["18:00", "18:30", "19:00"], "BOOKED");
      emitDates(es, [DATE]);
      await settle(1100);
      expect(lostText()).toBe("");
      expect(selectedStart()).toBe("18:00");
    },
  );

  it("TC-K16: sau lỗi mạng, xem trước báo buổi của chính mình trùng → 'Thử lại' vẫn gửi ĐÚNG body cũ (bỏ qua conflictCount)", async () => {
    api.createSeries = () => Promise.reject(new TypeError("Failed to fetch"));
    await mount();
    const es = await openStream();
    await act(async () => {
      confirm().click();
    });
    await settle(0);
    const firstBody = String(calls("/api/recurring-bookings", "POST")[0][1]?.body);

    // Chuỗi đã được tạo ở máy chủ: xem trước nay báo buổi 1..8 là của chính mình (trùng)
    api.preview = (weeks) =>
      makePreview(
        weeks,
        Object.fromEntries(Array.from({ length: weeks }, (_, i) => [i + 1, "MINE"])),
      );
    act(() => es.emit("ready"));
    await settle(500);
    expect(screen.getAllByText("Bạn đã có đơn giờ này").length).toBeGreaterThan(0);

    api.createSeries = () => recurring201();
    const retry = confirmButtons(/^Thử lại$/)[0] as HTMLButtonElement;
    expect(retry.disabled).toBe(false);
    await act(async () => {
      retry.click();
    });
    await settle(500);
    const posts = calls("/api/recurring-bookings", "POST");
    expect(posts).toHaveLength(2);
    expect(String(posts[1][1]?.body)).toBe(firstBody);
  });

  it("TC-K14 (chuỗi): 'Thử lại' nhận ALREADY_BOOKED → màn 'Bạn đã đặt chuỗi này rồi'", async () => {
    api.createSeries = () => Promise.reject(new TypeError("Failed to fetch"));
    await mount();
    await act(async () => {
      confirm().click();
    });
    await settle(0);
    const view = (await import("../test-fixtures")).makeRecurringView(8);
    api.createSeries = () => apiErrorResponse(409, "ALREADY_BOOKED", { recurring: view });
    await act(async () => {
      (confirmButtons(/^Thử lại$/)[0] as HTMLButtonElement).click();
    });
    await settle(500);
    expect(document.body.textContent).toContain("Bạn đã đặt chuỗi này rồi");
  });
});
