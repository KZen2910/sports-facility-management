// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationPreferences } from "./notification-preferences";
import { withGroupEnabled, type NotificationPrefs } from "./notifications-api";

// account-tabs FE-9 (US-06): 4 trạng thái, lưu ngay, lỗi thì công tắc trả về cũ, nhóm bắt buộc khoá,
// "Hệ thống hiện chưa gửi email", demo khoá.

const push = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const PREFS: NotificationPrefs = {
  emailDeliveryEnabled: true,
  groups: [
    { key: "bookingConfirmation", enabled: true, required: false },
    { key: "selfCancellation", enabled: false, required: false },
    { key: "venueChanges", enabled: true, required: true },
  ],
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const err = (status: number, code: string) => json(status, { error: { code, message: "x" } });

let reason: "DEMO_READONLY" | "DISABLED" | null = null;
let readonly = false;
const prefsFetch = vi.fn<typeof fetch>();
beforeEach(() => {
  reason = null;
  readonly = false;
  prefsFetch.mockReset();
  push.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes("/media/status")
      ? Promise.resolve(
          json(200, { data: { uploadEnabled: !reason, reason, readonly, coverAllowed: false } }),
        )
      : prefsFetch(input, init),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NotificationPreferences />
    </QueryClientProvider>,
  );
const sw = (name: string) => screen.getByRole("switch", { name });

describe("withGroupEnabled", () => {
  it("chỉ đổi nhóm tắt được; nhóm bắt buộc giữ nguyên", () => {
    expect(withGroupEnabled(PREFS, "selfCancellation", true).groups[1]?.enabled).toBe(true);
    expect(withGroupEnabled(PREFS, "venueChanges", false).groups[2]?.enabled).toBe(true);
  });
});

describe("NotificationPreferences", () => {
  it("đang tải: skeleton", () => {
    prefsFetch.mockImplementation(() => new Promise<Response>(() => {}));
    setup();
    expect(screen.getByTestId("notifications-skeleton")).toBeTruthy();
  });

  it("lỗi: câu tiếng Việt + Thử lại, bấm thì tải lại", async () => {
    prefsFetch
      .mockResolvedValueOnce(err(500, "INTERNAL_ERROR"))
      .mockResolvedValueOnce(json(200, { data: PREFS }));
    setup();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.getByRole("alert").textContent).toContain("Không tải được tuỳ chọn");
    fireEvent.click(retry);
    expect(await screen.findByRole("switch", { name: "Xác nhận đặt sân" })).toBeTruthy();
  });

  it("có dữ liệu: 3 công tắc đúng trạng thái; nhóm bắt buộc khoá + bật + có chú thích", async () => {
    prefsFetch.mockResolvedValue(json(200, { data: PREFS }));
    setup();
    await screen.findByRole("switch", { name: "Xác nhận đặt sân" });
    expect(sw("Xác nhận đặt sân").getAttribute("aria-checked")).toBe("true");
    expect(sw("Xác nhận huỷ đơn").getAttribute("aria-checked")).toBe("false");
    const required = sw("Thay đổi từ sân");
    expect(required.getAttribute("aria-checked")).toBe("true");
    expect((required as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Luôn gửi vì đây là thay đổi do sân/)).toBeTruthy();
  });

  it("bật công tắc: lưu ngay bằng PATCH một nhóm, báo đã lưu", async () => {
    prefsFetch.mockImplementation(async (_url, init) =>
      init?.method === "PATCH"
        ? json(200, { data: withGroupEnabled(PREFS, "selfCancellation", true) })
        : json(200, { data: PREFS }),
    );
    setup();
    await screen.findByRole("switch", { name: "Xác nhận huỷ đơn" });
    fireEvent.click(sw("Xác nhận huỷ đơn"));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã lưu tuỳ chọn thông báo"));
    const patch = prefsFetch.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      group: "selfCancellation",
      enabled: true,
    });
    expect(sw("Xác nhận huỷ đơn").getAttribute("aria-checked")).toBe("true");
  });

  it("lưu lỗi: công tắc trở về như cũ và báo lỗi tiếng Việt", async () => {
    prefsFetch.mockImplementation(async (_url, init) =>
      init?.method === "PATCH" ? err(429, "TOO_MANY_REQUESTS") : json(200, { data: PREFS }),
    );
    setup();
    await screen.findByRole("switch", { name: "Xác nhận đặt sân" });
    fireEvent.click(sw("Xác nhận đặt sân")); // đang bật → tắt
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError.mock.calls[0]?.[0]).toBe(
      "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    );
    await waitFor(() => expect(sw("Xác nhận đặt sân").getAttribute("aria-checked")).toBe("true"));
  });

  it("cờ gửi email tắt: hiện 'Hệ thống hiện chưa gửi email'", async () => {
    prefsFetch.mockResolvedValue(json(200, { data: { ...PREFS, emailDeliveryEnabled: false } }));
    setup();
    expect(await screen.findByText("Hệ thống hiện chưa gửi email")).toBeTruthy();
  });

  it("tài khoản demo: khoá mọi công tắc, hiện 'Tài khoản demo chỉ xem'", async () => {
    reason = "DEMO_READONLY";
    readonly = true;
    prefsFetch.mockResolvedValue(json(200, { data: PREFS }));
    setup();
    expect(await screen.findByText("Tài khoản demo chỉ xem")).toBeTruthy();
    for (const name of ["Xác nhận đặt sân", "Xác nhận huỷ đơn", "Thay đổi từ sân"]) {
      expect((sw(name) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("Cloudinary tắt + tài khoản demo: vẫn khoá mọi công tắc", async () => {
    reason = "DISABLED";
    readonly = true;
    prefsFetch.mockResolvedValue(json(200, { data: PREFS }));
    setup();
    expect(await screen.findByText("Tài khoản demo chỉ xem")).toBeTruthy();
    expect((sw("Xác nhận đặt sân") as HTMLButtonElement).disabled).toBe(true);
  });

  it("401: chuyển /login?next=/account/notifications", async () => {
    prefsFetch.mockResolvedValue(err(401, "SESSION_EXPIRED"));
    setup();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fnotifications"),
    );
  });
});
