// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { booking } from "@/features/staff-schedule/fixtures";
import { ScanPage } from "./scan-page";

// ux-power TC-122 (AC-04.1, AC-04.2): quét QR thành công → Check-in → thẻ đổi ngay + toast "Hoàn tác";
// hoàn tác đưa thẻ về "Đã xác nhận" để check-in lại được.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const feedback = vi.hoisted(() => ({ signal: vi.fn(), unlock: vi.fn() }));
vi.mock("../feedback/use-scan-feedback", () => ({ useScanFeedback: () => feedback }));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const CODE = "SFC1.101.1795000000.AbCdEfGhIjKlMnOpQrSt-_";
const SERVER_TIME = "2026-11-19T10:45:00.000Z";
const UNDO = { eventId: 5, undoUntil: "2026-11-19T10:45:15.000Z" };
const fetchMock = vi.fn<typeof fetch>();
let release: () => void;
let gate: Promise<void>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const place = { court: { id: 5, name: "Sân 1" }, venue: { slug: "sao-mai", name: "CLB Sao Mai" } };
const verified = (overrides = {}) => ({
  data: { ...booking(overrides), ...place },
  meta: { serverTime: SERVER_TIME },
});

beforeEach(() => {
  [fetchMock, feedback.signal, feedback.unlock, ...Object.values(sonner.toast)].forEach((f) =>
    f.mockReset(),
  );
  sonner.toast.success.mockReturnValue("toast-1");
  gate = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("navigator", {
    ...navigator,
    mediaDevices: {
      getUserMedia: vi.fn(() =>
        Promise.reject(Object.assign(new Error("x"), { name: "NotFoundError" })),
      ),
    },
  });
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/api/staff/check-in-codes/verify") return json(200, verified());
    if (url.endsWith("/check-in/undo"))
      return json(200, { data: booking(), meta: { serverTime: SERVER_TIME } });
    if (url.endsWith("/check-in") && init?.method === "POST") {
      await gate;
      return json(200, {
        data: {
          ...booking({ status: "CHECKED_IN", checkedInAt: "2026-11-19T10:46:00.000Z" }),
          undo: UNDO,
        },
        meta: { serverTime: SERVER_TIME },
      });
    }
    return json(200, { data: [], meta: { serverTime: SERVER_TIME } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-122 quét mã rồi check-in có hoàn tác", () => {
  async function scan() {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
      >
        <ScanPage />
      </QueryClientProvider>,
    );
    await screen.findByLabelText("Nhập mã check-in");
    fireEvent.change(screen.getByLabelText("Nhập mã check-in"), { target: { value: CODE } });
    fireEvent.click(screen.getByRole("button", { name: "Xác minh mã" }));
    await screen.findByText("Nguyễn Văn An");
  }

  it("thẻ 'Đã nhận sân' ngay lúc bấm; xong có toast + Hoàn tác; hoàn tác đưa thẻ về, bấm lại được", async () => {
    await scan();
    fireEvent.click(screen.getByRole("button", { name: "Check-in" }));

    // Máy chủ chưa trả lời: thẻ đã đổi
    expect((await screen.findAllByText("Đã nhận sân")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();

    await act(async () => release());
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith(
        "Đã check-in đơn #000101 – Nguyễn Văn An",
        expect.objectContaining({ action: expect.objectContaining({ label: "Hoàn tác" }) }),
      ),
    );
    const call = sonner.toast.success.mock.calls.find(([m]) => String(m).startsWith("Đã check-in"));
    const options = call?.[1] as { action: { onClick: (e: Event) => void } };

    options.action.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác check-in đơn #000101"),
    );
    const undoCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/check-in/undo"));
    expect(JSON.parse(String(undoCall?.[1]?.body))).toEqual({ eventId: 5 });
    // Thẻ về "Đã xác nhận": nút Check-in quay lại
    expect(await screen.findByRole("button", { name: "Check-in" })).toBeTruthy();
  });

  // ui-polish-2 TC-1364 (AC-04.5, BR-08)
  it("TC-1364 hiệu ứng / rung chỉ ở onSuccess; hoàn tác im lặng; check-in lại chạy lại như lần mới", async () => {
    await scan();
    fireEvent.click(screen.getByRole("button", { name: "Check-in" }));
    // Lớp phủ lạc quan: thẻ đã "Đã nhận sân" nhưng CHƯA hiệu ứng thành công, CHƯA rung thành công
    expect((await screen.findAllByText("Đã nhận sân")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Đã check-in" })).toBeNull();
    expect(feedback.signal).not.toHaveBeenCalledWith("success");

    await act(async () => release());
    expect(await screen.findByRole("heading", { name: "Đã check-in" })).toBeTruthy();
    expect(feedback.signal.mock.calls.filter(([k]) => k === "success")).toHaveLength(1);
    await waitFor(() => expect(sonner.toast.success).toHaveBeenCalled());

    const call = sonner.toast.success.mock.calls.find(([m]) => String(m).startsWith("Đã check-in"));
    const options = call?.[1] as { action: { onClick: (e: Event) => void } };
    const callsBeforeUndo = feedback.signal.mock.calls.length;
    options.action.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Đã check-in" })).toBeNull());
    expect(await screen.findByRole("button", { name: "Check-in" })).toBeTruthy();
    // Hoàn tác không rung, không tiếng, không hiệu ứng
    expect(feedback.signal.mock.calls).toHaveLength(callsBeforeUndo);

    // Check-in lại: hiệu ứng và phản hồi chạy lại
    gate = Promise.resolve();
    fireEvent.click(screen.getByRole("button", { name: "Check-in" }));
    expect(await screen.findByRole("heading", { name: "Đã check-in" })).toBeTruthy();
    expect(feedback.signal.mock.calls.filter(([k]) => k === "success")).toHaveLength(2);
  });
});
