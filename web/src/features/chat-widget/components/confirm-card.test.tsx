// @vitest-environment jsdom
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { parseCard } from "../answers/ai-client";
import type { CardView } from "../answers/ai-types";
import { toCardView } from "../answers/card-state";
import { apiCard } from "../chat-test-utils";
import { ConfirmCard, MY_BOOKINGS_QUERY_KEY } from "./confirm-card";

const hoisted = vi.hoisted(() => ({ confirm: vi.fn(), dismiss: vi.fn() }));
vi.mock("../answers/ai-client", async (original) => ({
  ...(await original<typeof import("../answers/ai-client")>()),
  confirmCard: hoisted.confirm,
  dismissCard: hoisted.dismiss,
}));

// Bấm <a href> trong jsdom gọi điều hướng thật: chặn mặc định
const blockNavigation = (event: Event) => event.preventDefault();
beforeEach(() => {
  document.addEventListener("click", blockNavigation);
  hoisted.confirm.mockReset();
  hoisted.dismiss.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  document.removeEventListener("click", blockNavigation);
  cleanup();
  vi.useRealTimers();
});

const view = (patch: Record<string, unknown> = {}): CardView =>
  toCardView(parseCard(apiCard(patch)) as NonNullable<ReturnType<typeof parseCard>>);

function Harness({
  initial,
  onChange,
}: {
  initial: CardView;
  onChange?: (card: CardView) => void;
}) {
  const [card, setCard] = useState(initial);
  return (
    <ConfirmCard
      card={card}
      onChange={(next) => {
        setCard(next);
        onChange?.(next);
      }}
    />
  );
}

function setup(initial: CardView = view(), onChange?: (card: CardView) => void) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <Harness initial={initial} onChange={onChange} />
    </QueryClientProvider>,
  );
  return { invalidate };
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const confirmButton = (name = "Xác nhận đặt") => screen.getByRole("button", { name });

describe("ConfirmCard: hiển thị (TC-120, TC-125)", () => {
  it("TC-120: thẻ BOOK hiện cụm, sân, ngày dd/MM/yyyy, giờ VN, giá VND và 2 nút", () => {
    setup();
    expect(screen.getByText("Sân ABC")).toBeTruthy();
    expect(screen.getByText("Sân 2 · Pickleball")).toBeTruthy();
    // 11:00 UTC = 18:00 giờ Việt Nam
    expect(screen.getByText("11/12/2026")).toBeTruthy();
    expect(screen.getByText("18:00 – 19:00")).toBeTruthy();
    expect(screen.getByText(/^120\.000\s₫$/)).toBeTruthy();
    expect(confirmButton()).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bỏ qua" })).toBeTruthy();
  });

  it("TC-125: thẻ CANCEL có 'Xác nhận huỷ' và 'Giữ đơn'; xong là 'Đã huỷ', không có 'Hoàn tác'", async () => {
    hoisted.confirm.mockResolvedValue({
      card: parseCard(apiCard({ kind: "CANCEL", status: "DONE", bookingId: 9 })),
    });
    setup(view({ kind: "CANCEL", bookingId: 9 }));
    expect(screen.getByText("Đề xuất huỷ đơn")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Giữ đơn" })).toBeTruthy();
    fireEvent.click(confirmButton("Xác nhận huỷ"));
    expect(await screen.findByText("Đã huỷ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Hoàn tác/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Xem đơn" })).toBeNull();
  });
});

describe("ConfirmCard: xác nhận (TC-121, TC-122)", () => {
  it("TC-121: đang gửi → aria-busy + nút khoá; xong → 'Đã đặt', 'Xem đơn', làm mới Đơn của tôi", async () => {
    const pending = deferred<{ card: ReturnType<typeof parseCard> }>();
    hoisted.confirm.mockReturnValue(pending.promise);
    const { invalidate } = setup();
    fireEvent.click(confirmButton());
    const group = screen.getByRole("group", { name: "Đề xuất đặt sân" });
    expect(group.getAttribute("aria-busy")).toBe("true");
    expect(confirmButton().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Bỏ qua" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    await act(async () => {
      pending.resolve({ card: parseCard(apiCard({ status: "DONE", bookingId: 42 })) });
    });
    expect(screen.getByText("Đã đặt")).toBeTruthy();
    expect(screen.getByText("#000042")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Xem đơn" }).getAttribute("href")).toBe(
      "/account/bookings",
    );
    expect(screen.queryByRole("button", { name: "Xác nhận đặt" })).toBeNull();
    expect(group.getAttribute("aria-busy")).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MY_BOOKINGS_QUERY_KEY });
  });

  it("TC-122: bấm 2 lần rất nhanh → chỉ 1 request", async () => {
    const pending = deferred<{ card: ReturnType<typeof parseCard> }>();
    hoisted.confirm.mockReturnValue(pending.promise);
    setup();
    const button = confirmButton();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Bỏ qua" }));
    expect(hoisted.confirm).toHaveBeenCalledTimes(1);
    expect(hoisted.dismiss).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve({ card: parseCard(apiCard({ status: "DONE", bookingId: 1 })) });
    });
  });

  it("chạy được khi không có QueryClientProvider", async () => {
    hoisted.confirm.mockResolvedValue({
      card: parseCard(apiCard({ status: "DONE", bookingId: 3 })),
    });
    render(<Harness initial={view()} />);
    fireEvent.click(confirmButton());
    expect(await screen.findByText("Đã đặt")).toBeTruthy();
  });
});

const fail = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "Thông điệp kỹ thuật không hiện", details);

describe("ConfirmCard: lỗi theo error.code (TC-123)", () => {
  it.each([
    ["BOOKING_CONFLICT", "Khung giờ này đã có người đặt, vui lòng chọn giờ khác"],
    ["ALREADY_BOOKED", "Bạn đã đặt khung giờ này rồi"],
    ["BOOKING_LIMIT_REACHED", "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi"],
    ["CANCEL_DEADLINE_PASSED", "Đã quá thời hạn huỷ (24 giờ trước giờ chơi)"],
    ["BOOKING_ALREADY_CANCELLED", "Đơn này đã được huỷ trước đó"],
    ["NOT_FOUND", "Không tìm thấy đơn"],
  ])("%s → thẻ khoá, đúng câu, không mã HTTP", async (code, message) => {
    hoisted.confirm.mockRejectedValue(fail(409, code));
    setup();
    fireEvent.click(confirmButton());
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận đặt" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/409|BOOKING_|Thông điệp kỹ thuật/);
  });

  it("ALREADY_BOOKED có nút 'Xem đơn'", async () => {
    hoisted.confirm.mockRejectedValue(fail(409, "ALREADY_BOOKED"));
    setup();
    fireEvent.click(confirmButton());
    await screen.findByText("Bạn đã đặt khung giờ này rồi");
    expect(screen.getByRole("link", { name: "Xem đơn" })).toBeTruthy();
  });

  it("PRICE_CHANGED: cập nhật giá mới, bật lại nút, phải bấm lại", async () => {
    const repriced = apiCard({ totalPrice: "150000" });
    hoisted.confirm
      .mockRejectedValueOnce(fail(409, "PRICE_CHANGED", { totalPrice: "150000", card: repriced }))
      .mockResolvedValueOnce({ card: parseCard(apiCard({ status: "DONE", bookingId: 5 })) });
    setup();
    fireEvent.click(confirmButton());
    expect(await screen.findByText(/Giá đã thay đổi thành 150\.000\s₫/)).toBeTruthy();
    expect(screen.getByText(/^150\.000\s₫$/)).toBeTruthy();
    expect(confirmButton().getAttribute("aria-disabled")).toBeNull();
    expect(hoisted.confirm).toHaveBeenCalledTimes(1);
    fireEvent.click(confirmButton());
    expect(await screen.findByText("Đã đặt")).toBeTruthy();
    expect(hoisted.confirm).toHaveBeenCalledTimes(2);
  });

  it.each([
    [fail(429, "TOO_MANY_REQUESTS"), "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"],
    [fail(503, "SERVER_BUSY"), "Hệ thống đang bận, vui lòng thử lại"],
    [fail(0, NETWORK_ERROR), "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại"],
  ])("lỗi tạm thời: hiện câu, bật lại nút (%#)", async (error, message) => {
    hoisted.confirm.mockRejectedValue(error);
    setup();
    fireEvent.click(confirmButton());
    expect(await screen.findByText(message)).toBeTruthy();
    expect(confirmButton().getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByRole("button", { name: "Bỏ qua" })).toBeTruthy();
  });

  it("PROPOSAL_BUSY: không hiện câu nào, thẻ vẫn bấm lại được", async () => {
    hoisted.confirm.mockRejectedValue(fail(409, "PROPOSAL_BUSY"));
    setup();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(hoisted.confirm).toHaveBeenCalled());
    await waitFor(() => expect(confirmButton().getAttribute("aria-disabled")).toBeNull());
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("410 PROPOSAL_EXPIRED → 'Đề xuất đã hết hạn, bạn hỏi lại nhé', nút khoá", async () => {
    hoisted.confirm.mockRejectedValue(fail(410, "PROPOSAL_EXPIRED"));
    setup();
    fireEvent.click(confirmButton());
    expect(await screen.findByText("Đề xuất đã hết hạn, bạn hỏi lại nhé")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận đặt" })).toBeNull();
  });
});

describe("ConfirmCard: hết hạn và bỏ qua (TC-124)", () => {
  it("tới expiresAt (now >= expiresAt) thẻ khoá, kể cả khi đang mở sẵn", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T08:00:00.000Z"));
    const onChange = vi.fn();
    setup(view({ expiresAt: "2026-12-10T08:10:00.000Z" }), onChange);
    act(() => {
      vi.advanceTimersByTime(10 * 60_000 - 1);
    });
    expect(confirmButton()).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText("Đề xuất đã hết hạn, bạn hỏi lại nhé")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận đặt" })).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ status: "EXPIRED" }));
    expect(hoisted.confirm).not.toHaveBeenCalled();
  });

  it("mở lại thẻ PENDING đã quá hạn → khoá ngay, không gọi mạng", () => {
    setup(view({ expiresAt: new Date(Date.now() - 1000).toISOString() }));
    expect(screen.getByText("Đề xuất đã hết hạn, bạn hỏi lại nhé")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận đặt" })).toBeNull();
  });

  it("'Bỏ qua' (BOOK) và 'Giữ đơn' (CANCEL) khoá thẻ và gọi dismiss best effort", async () => {
    hoisted.dismiss.mockRejectedValue(new Error("mạng lỗi"));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ qua" }));
    expect(screen.getByText("Đã bỏ qua đề xuất này")).toBeTruthy();
    expect(hoisted.dismiss).toHaveBeenCalledWith(apiCard().id);
    cleanup();
    setup(view({ kind: "CANCEL", bookingId: 9 }));
    fireEvent.click(screen.getByRole("button", { name: "Giữ đơn" }));
    expect(screen.getByText("Đơn được giữ nguyên")).toBeTruthy();
    await Promise.resolve();
  });

  it("thẻ đã DONE / DISMISSED / CLOSED không có nút xác nhận", () => {
    for (const status of ["DONE", "DISMISSED", "CLOSED"] as const) {
      setup({ ...view(), status });
      expect(screen.queryByRole("button", { name: "Xác nhận đặt" })).toBeNull();
      cleanup();
    }
  });
});
