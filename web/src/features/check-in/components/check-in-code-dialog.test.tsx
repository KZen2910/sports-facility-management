// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckInCodeDialog } from "./check-in-code-dialog";

// Hộp thoại "Mã check-in" của khách: gọi API theo hợp đồng (fetch giả), 4 trạng thái, QR nền trắng,
// mã chữ, sao chép, lỗi tiếng Việt theo error.code.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../qr-image", () => ({
  qrDataUrl: vi.fn(async () => "data:image/png;base64,iVBORw0KGgo="),
}));

const CODE = "SFC1.26325.1795000000.AbCdEfGhIjKlMnOpQrSt-_";
const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const okCode = () => json(200, { data: { code: CODE, expiresAt: "2026-11-30T12:30:00.000Z" } });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CheckInCodeDialog bookingId={26325} open onOpenChange={() => undefined} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CheckInCodeDialog", () => {
  it("gọi đúng endpoint của khách, hiện skeleton rồi QR + mã chữ", async () => {
    fetchMock.mockResolvedValue(okCode());
    setup();
    expect(screen.getByRole("status").textContent).toContain("Đang tạo mã check-in");
    const img = await screen.findByRole("img", { name: "Mã QR check-in #026325" });
    expect(img.getAttribute("src")).toMatch(/^data:image\/png/);
    expect(screen.getByTestId("check-in-code-text").textContent).toBe(CODE);
    expect(screen.getByText(/Tăng độ sáng màn hình/)).toBeTruthy();
    // Hạn dùng theo giờ Việt Nam: 12:30Z = 19:30
    expect(screen.getByText(/Dùng được đến 19:30/)).toBeTruthy();
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/me/bookings/26325/check-in-code");
  });

  it("QR luôn nền trắng (không dùng token giao diện)", async () => {
    fetchMock.mockResolvedValue(okCode());
    setup();
    const img = await screen.findByRole("img", { name: /Mã QR check-in/ });
    expect(img.parentElement?.className).toContain("bg-white");
  });

  it("TC-551 khung thiệp Noel: lớp bọc qr-frame NGOÀI hộp trắng; hộp trắng và ảnh QR 256 px không đổi", async () => {
    fetchMock.mockResolvedValue(okCode());
    setup();
    const img = await screen.findByRole("img", { name: /Mã QR check-in/ });
    const whiteBox = img.parentElement as HTMLElement;
    const frame = whiteBox.parentElement as HTMLElement;
    expect(frame.getAttribute("data-season-slot")).toBe("qr-frame");
    expect(frame.className).toContain("relative");
    // Chủ đề Tết (TC-1591): các span rỗng tet-corner/tet-seal là phần tử ẩn thêm vào khung; Noel không thêm gì
    const tetDecoSelector = '[data-season-deco^="tet-"]';
    expect(Array.from(frame.children).filter((c) => !c.matches(tetDecoSelector))).toHaveLength(1);
    expect(whiteBox.className).toContain("bg-white");
    expect(whiteBox.className).toContain("p-2");
    expect(whiteBox.hasAttribute("data-season-slot")).toBe(false);
    expect(img.getAttribute("width")).toBe("256");
    expect(img.getAttribute("height")).toBe("256");
    expect(img.className).toContain("size-64");
    // Không phần tử trang trí nào được thêm vào DOM (khung thiệp chỉ ở CSS)
    expect(frame.querySelector('[data-season-deco]:not([data-season-deco^="tet-"])')).toBeNull();
  });

  // B-12: 4 góc mây cuộn nằm ở thiệp (DialogContent, slot qr-card), không nằm trong khung QR; ẩn ngoài Tết
  it("B-12 thiệp qr-card có 4 góc tet-corner ẩn, ngoài khung QR; triện nằm trong khung", async () => {
    fetchMock.mockResolvedValue(okCode());
    setup();
    const img = await screen.findByRole("img", { name: /Mã QR check-in/ });
    const card = document.querySelector('[data-season-slot="qr-card"]') as HTMLElement;
    expect(card).toBeTruthy();
    const corners = card.querySelectorAll(':scope > [data-season-deco="tet-corner"]');
    expect(Array.from(corners).map((c) => c.getAttribute("data-corner"))).toEqual([
      "tl",
      "tr",
      "bl",
      "br",
    ]);
    for (const c of corners) {
      expect(c.getAttribute("aria-hidden")).toBe("true");
      expect(c.className).toContain("hidden");
      expect(c.childElementCount).toBe(0);
    }
    const frame = img.parentElement!.parentElement as HTMLElement;
    expect(frame.querySelector('[data-season-deco="tet-corner"]')).toBeNull();
    expect(frame.querySelector('[data-season-deco="tet-seal"]')).toBeTruthy();
  });

  it("Sao chép mã ghi đúng chuỗi vào clipboard", async () => {
    fetchMock.mockResolvedValue(okCode());
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Sao chép mã" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CODE));
    await screen.findByRole("button", { name: "Đã sao chép" });
  });

  it("409 CHECK_IN_CODE_UNAVAILABLE → câu tiếng Việt và nút Thử lại", async () => {
    fetchMock.mockResolvedValue(
      json(409, { error: { code: "CHECK_IN_CODE_UNAVAILABLE", message: "x" } }),
    );
    setup();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("không còn dùng được mã check-in");
    expect(alert.textContent).not.toContain("CHECK_IN_CODE_UNAVAILABLE");
    fetchMock.mockResolvedValue(okCode());
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByTestId("check-in-code-text");
  });

  it("404 NOT_FOUND → Không tìm thấy đơn này", async () => {
    fetchMock.mockResolvedValue(json(404, { error: { code: "NOT_FOUND", message: "x" } }));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("Không tìm thấy đơn này");
  });

  it("lỗi mạng → câu kết nối", async () => {
    fetchMock.mockRejectedValue(new TypeError("fail"));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("Không kết nối được");
  });
});
