// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { item } from "../fixtures";
import { ExpenseFormDialog, type ExpenseDialogTarget } from "./expense-form-dialog";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1250, TC-1253 (AC-05.2, AC-05.4, AC-05.5, AC-05.6)
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const VENUES = [
  { id: 2, name: "Cụm A", isActive: true },
  { id: 3, name: "Cụm B", isActive: false },
];
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();
const bodies: { url: string; method?: string; body: unknown }[] = [];
let respond: () => Response | Promise<Response> = () => json(201, { data: item() });
const onClose = vi.fn();

function setup(target: ExpenseDialogTarget) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ExpenseFormDialog target={target} onClose={onClose} venues={VENUES} todayVn="2026-12-14" />
    </QueryClientProvider>,
  );
}
const create: ExpenseDialogTarget = { kind: "create", month: "2026-12", venueId: null };
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: /^(Lưu|Thử lại)$/ }));

beforeEach(() => {
  [fetchMock, onClose, toastError, toastSuccess].forEach((f) => f.mockReset());
  bodies.length = 0;
  respond = () => json(201, { data: item() });
  fetchMock.mockImplementation(async (input, init) => {
    bodies.push({
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return respond();
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-1250 thêm chi phí", () => {
  it("nhập hợp lệ: gửi amount dạng chuỗi chữ số, toast 'Đã thêm chi phí', đóng hộp", async () => {
    setup(create);
    fireEvent.change(field("Cụm sân"), { target: { value: "2" } });
    fireEvent.change(field("Danh mục"), { target: { value: "ELECTRICITY" } });
    fireEvent.change(field("Số tiền (₫)"), { target: { value: "4500000" } });
    fireEvent.change(field("Ghi chú"), { target: { value: "  Hoá đơn   EVN " } });
    save();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã thêm chi phí"));
    expect(bodies[0]).toMatchObject({
      url: "/api/admin/expenses",
      method: "POST",
      body: {
        month: "2026-12",
        venueId: 2,
        category: "ELECTRICITY",
        amount: "4500000",
        note: "Hoá đơn EVN",
      },
    });
    expect(typeof (bodies[0].body as { amount: unknown }).amount).toBe("string");
    expect(onClose).toHaveBeenCalled();
  });

  it("để trống: lỗi hiện dưới đúng ô, câu giống API, không gọi API", async () => {
    setup(create);
    save();
    expect(await screen.findByText("Vui lòng chọn cụm sân")).toBeTruthy();
    expect(screen.getByText("Vui lòng chọn danh mục")).toBeTruthy();
    expect(screen.getByText("Số tiền phải lớn hơn 0")).toBeTruthy();
    expect(field("Cụm sân").getAttribute("aria-describedby")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("quá 10 tỷ, ghi chú 201 ký tự, 'Khác' không ghi chú", async () => {
    setup(create);
    fireEvent.change(field("Cụm sân"), { target: { value: "2" } });
    fireEvent.change(field("Danh mục"), { target: { value: "OTHER" } });
    fireEvent.change(field("Số tiền (₫)"), { target: { value: "10000000001" } });
    save();
    expect(await screen.findByText("Số tiền tối đa 10.000.000.000 ₫")).toBeTruthy();
    expect(screen.getByText("Vui lòng ghi rõ khoản chi ở ghi chú")).toBeTruthy();
    fireEvent.change(field("Ghi chú"), { target: { value: "a".repeat(201) } });
    expect(await screen.findByText("Ghi chú tối đa 200 ký tự")).toBeTruthy();
    expect(screen.getByText("201/200")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bộ đếm n/200 và mọi ô có label; không lỗi axe", async () => {
    const { baseElement } = setup(create);
    expect(screen.getByText("0/200")).toBeTruthy();
    fireEvent.change(field("Ghi chú"), { target: { value: "abc" } });
    expect(screen.getByText("3/200")).toBeTruthy();
    for (const label of ["Tháng", "Cụm sân", "Danh mục", "Số tiền (₫)", "Ghi chú"])
      expect(field(label)).toBeTruthy();
    expect(await axeViolations(baseElement)).toEqual([]);
  });

  it("hộp toàn màn hình dưới sm (cùng bố cục với hộp của trang bảng giá)", () => {
    setup(create);
    expect(screen.getByRole("dialog").className).toContain("h-dvh");
    expect(screen.getByRole("dialog").className).toContain("w-full max-w-full");
    expect(screen.getByRole("dialog").className).toContain("left-0");
  });
});

describe("TC-1253 lỗi API trong hộp", () => {
  const fill = () => {
    fireEvent.change(field("Cụm sân"), { target: { value: "2" } });
    fireEvent.change(field("Danh mục"), { target: { value: "WATER" } });
    fireEvent.change(field("Số tiền (₫)"), { target: { value: "100000" } });
  };

  it("400 BAD_REQUEST: lỗi đặt vào đúng ô", async () => {
    respond = () =>
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "x",
          details: [{ field: "amount", message: "Số tiền phải lớn hơn 0" }],
        },
      });
    setup(create);
    fill();
    save();
    expect(await screen.findByText("Số tiền phải lớn hơn 0")).toBeTruthy();
    expect(field("Số tiền (₫)").getAttribute("aria-invalid")).toBe("true");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lỗi mạng: thông báo trong hộp, nút đổi thành Thử lại, hộp vẫn mở và giữ dữ liệu", async () => {
    respond = () => Promise.reject(new TypeError("offline"));
    setup(create);
    fill();
    save();
    expect(await screen.findByText("Không lưu được chi phí, vui lòng thử lại")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    expect(field("Số tiền (₫)").value).toBe("100.000");
    expect(onClose).not.toHaveBeenCalled();
    respond = () => json(201, { data: item() });
    save();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
  });

  it.each([
    ["EXPENSE_CHANGED", 409, "Khoản chi phí vừa được người khác sửa, vui lòng tải lại"],
    ["EXPENSE_NOT_FOUND", 404, "Khoản chi phí không còn tồn tại"],
    ["DEMO_ACCOUNT_READONLY", 403, "Tài khoản demo không được thực hiện thao tác này"],
  ])("sửa gặp %s → toast đúng câu và đóng hộp", async (code, status, message) => {
    respond = () => json(status, { error: { code, message: "x" } });
    setup({ kind: "edit", month: "2026-12", venueId: 2, venueName: "Cụm A", item: item() });
    fireEvent.change(field("Số tiền (₫)"), { target: { value: "4800000" } });
    save();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(message));
    expect(onClose).toHaveBeenCalled();
    expect(String(toastError.mock.calls[0][0])).not.toMatch(/\b(409|404|403)\b/);
  });

  it("sửa: tháng và cụm bị khoá; mô tả nhắc xoá rồi thêm lại", () => {
    setup({ kind: "edit", month: "2026-12", venueId: 2, venueName: "Cụm A", item: item() });
    expect(field("Tháng").disabled).toBe(true);
    expect(field("Cụm sân").disabled).toBe(true);
    expect(within(screen.getByRole("dialog")).getByText(/hãy xoá rồi thêm lại/)).toBeTruthy();
  });
});
