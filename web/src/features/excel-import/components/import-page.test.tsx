// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { xlsxResponse } from "@/features/excel-export/test-support";
import { ImportPage } from "./import-page";
import {
  PREVIEW_ERRORS,
  PREVIEW_NO_CHANGE,
  PREVIEW_OK,
  withClient,
  xlsxFile,
} from "../test-support";

// excel-import TC-K10..K12, K16, K21, K23, K26, K27, K28, K31 (trang đầy đủ).

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
let search = "venueId=7";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
  usePathname: () => "/admin/import",
  useSearchParams: () => new URLSearchParams(search),
}));
const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));

const useVenue = vi.fn();
const useVenueList = vi.fn();
vi.mock("@/features/venues/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/venues/api")>()),
  useVenue: (...a: unknown[]) => useVenue(...a),
  useVenueList: (...a: unknown[]) => useVenueList(...a),
}));
vi.mock("@/features/pricing/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/pricing/api")>()),
  usePricing: () => ({ isError: false, isSuccess: false, data: undefined, refetch: vi.fn() }),
}));
const uploadPreview = vi.fn();
const confirmImport = vi.fn();
vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  uploadPreview: (...a: unknown[]) => uploadPreview(...a),
  confirmImport: (...a: unknown[]) => confirmImport(...a),
}));

const VENUE = {
  id: 7,
  name: "CLB Pickleball Sao Mai",
  slug: "clb-pickleball-sao-mai",
  openTime: "06:00",
  closeTime: "23:00",
  isActive: true,
  courts: [
    { id: 11, name: "Sân 1" },
    { id: 12, name: "Sân 2" },
  ],
};
const ok = (data: unknown) => ({ isPending: false, isError: false, data, refetch: vi.fn() });

beforeEach(() => {
  search = "venueId=7";
  document.addEventListener("click", stopNavigation);
  [push, replace, refresh, toastError, uploadPreview, confirmImport].forEach((f) => f.mockReset());
  useVenue.mockReturnValue(ok(VENUE));
  useVenueList.mockReturnValue(ok({ data: [VENUE] }));
});
const stopNavigation = (event: Event) => event.preventDefault(); // jsdom không điều hướng được
afterEach(() => {
  document.removeEventListener("click", stopNavigation);
  cleanup();
  vi.unstubAllGlobals();
});

const renderPage = () => render(<ImportPage />, { wrapper: withClient() });
const input = () => screen.getByLabelText("Chọn file") as HTMLInputElement;
async function pickFile(data: unknown, name = "gia.xlsx") {
  uploadPreview.mockResolvedValueOnce(data);
  fireEvent.change(input(), { target: { files: [xlsxFile(name)] } });
  await waitFor(() => expect(screen.queryByText("Đang đọc file…")).toBeNull());
}

describe("TC-K10 / K11 cụm và trạng thái rỗng", () => {
  it("đang tải cụm: skeleton, bước 1–2 hiện nhưng khoá", () => {
    useVenue.mockReturnValue({
      isPending: true,
      isError: false,
      data: undefined,
      refetch: vi.fn(),
    });
    renderPage();
    expect(screen.getByText("Đang tải cụm sân")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Tải file mẫu" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(input().disabled).toBe(true);
  });

  it("lỗi tải cụm → Thử lại gọi lại", () => {
    const refetch = vi.fn();
    useVenue.mockReturnValue({
      isPending: false,
      isError: true,
      error: new ApiError(500, "INTERNAL_ERROR", "x"),
      data: undefined,
      refetch,
    });
    renderPage();
    expect(screen.getByText("Không tải được cụm sân")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("404 → 'Không tìm thấy cụm sân' + link về /admin/venues", () => {
    useVenue.mockReturnValue({
      isPending: false,
      isError: true,
      error: new ApiError(404, "VENUE_NOT_FOUND", "x"),
      data: undefined,
      refetch: vi.fn(),
    });
    renderPage();
    expect(screen.getByText("Không tìm thấy cụm sân")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Về danh sách cụm sân" }).getAttribute("href")).toBe(
      "/admin/venues",
    );
  });

  it("không có venueId: ô chọn Cụm sân, bước 1–3 ẩn; chưa có cụm nào → Thêm cụm sân", () => {
    search = "";
    renderPage();
    expect(screen.getByRole("combobox", { name: "Cụm sân" })).toBeTruthy();
    expect(screen.queryByText("1. Tải file mẫu")).toBeNull();
    cleanup();
    useVenueList.mockReturnValue(ok({ data: [] }));
    renderPage();
    expect(screen.getByText("Chưa có cụm sân")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Thêm cụm sân" }).getAttribute("href")).toBe(
      "/admin/venues/new",
    );
  });

  it("chưa chọn file: một h1, tên cụm, giờ mở cửa, hướng dẫn 3 bước, không có thanh xác nhận", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nhập từ Excel");
    expect(screen.getByText("CLB Pickleball Sao Mai · Mở cửa 06:00 – 23:00")).toBeTruthy();
    expect(screen.getByText("Chưa chọn file")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận nhập" })).toBeNull();
    expect(screen.getByRole("link", { name: "Bảng giá" }).getAttribute("href")).toBe(
      "/admin/pricing?venueId=7",
    );
  });
});

describe("TC-K12 lỗi cấp file", () => {
  it.each([
    [new ApiError(413, "IMPORT_FILE_TOO_LARGE", "x"), "File quá lớn (tối đa 1 MB)"],
    [
      new ApiError(422, "IMPORT_TEMPLATE_MISMATCH", "x"),
      "File không đúng mẫu, vui lòng tải file mẫu mới",
    ],
    [new ApiError(503, "SERVER_BUSY", "x"), "Máy chủ đang bận, vui lòng thử lại"],
  ])("khung đỏ role=alert, không bảng, không thanh xác nhận (%#)", async (error, message) => {
    renderPage();
    uploadPreview.mockRejectedValueOnce(error);
    fireEvent.change(input(), { target: { files: [xlsxFile()] } });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(message);
    expect(alert.textContent).not.toMatch(/\b(413|422|503)\b/);
    const again = within(alert).getByRole("button", { name: "Chọn file khác" });
    expect(again.className).toContain("h-11");
    expect(screen.queryByRole("button", { name: "Xác nhận nhập" })).toBeNull();
  });

  it("kiểm sớm: .csv không gọi API", () => {
    renderPage();
    fireEvent.change(input(), { target: { files: [xlsxFile("a.csv")] } });
    expect(screen.getByRole("alert").textContent).toContain("Chỉ nhận file .xlsx theo mẫu");
    expect(uploadPreview).not.toHaveBeenCalled();
  });
});

describe("lỗi dòng, không thay đổi, bộ lọc", () => {
  it("TC-K13: băng đỏ + danh sách, nút xác nhận khoá, lọc 'Chỉ cảnh báo' → 'Không có cảnh báo'", async () => {
    renderPage();
    await pickFile(PREVIEW_ERRORS);
    expect(
      screen.getByText("Có 5 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file"),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Xác nhận nhập" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText("Sửa lỗi trong Excel rồi chọn file khác")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Chỉ cảnh báo" }));
    expect(screen.getByText("Không có cảnh báo")).toBeTruthy();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    fireEvent.click(screen.getByRole("radio", { name: "Chỉ dòng lỗi" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(uploadPreview).toHaveBeenCalledTimes(1); // chỉ lọc ở client
  });

  it("TC-K16: không có thay đổi", async () => {
    renderPage();
    await pickFile(PREVIEW_NO_CHANGE);
    expect(screen.getAllByText("File không có thay đổi nào so với dữ liệu hiện tại")).toHaveLength(
      2,
    );
    expect(
      (screen.getByRole("button", { name: "Xác nhận nhập" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe("TC-K21 / K23 xác nhận và thành công", () => {
  it("hộp thoại có câu chính + câu phụ; Huỷ đóng; xác nhận → thành công + link", async () => {
    renderPage();
    await pickFile(PREVIEW_OK);
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Thêm 1 sân con và thay bảng giá của 2 sân con?");
    expect(dialog.textContent).toContain("Đơn đã đặt giữ nguyên giá.");
    expect(dialog.textContent).toContain(
      "Thay bảng giá 7 ngày của Sân 1 và Sân 3. Sân 2 không đổi.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(confirmImport).not.toHaveBeenCalled();

    confirmImport.mockResolvedValueOnce({
      venueId: 7,
      courtsCreated: 1,
      courtsReplaced: 2,
      rulesWritten: 28,
    });
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Xác nhận nhập" }),
    );
    const status = await screen.findByText("Đã nhập: 1 sân con mới, bảng giá của 2 sân con");
    expect(status.closest('[role="status"]')).toBeTruthy();
    expect(screen.getByText("28 khung giá đã được ghi.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Xem bảng giá" }).getAttribute("href")).toBe(
      "/admin/pricing?venueId=7",
    );
    expect(screen.queryByRole("button", { name: "Xác nhận nhập" })).toBeNull();
    expect(confirmImport).toHaveBeenCalledTimes(1);
  });

  it("TC-K31: readOnly: true → chế độ demo ngay khi xem trước, bấm vẫn mở hộp thoại rồi gửi và nhận toast 403", async () => {
    renderPage();
    await pickFile({ ...PREVIEW_OK, readOnly: true });
    expect(screen.getAllByText("Bản demo: chỉ xem trước")).toHaveLength(2);
    expect(screen.getByText("Tài khoản demo chỉ xem trước được, không nhập dữ liệu")).toBeTruthy();
    const button = screen.getByRole("button", { name: /Xác nhận nhập/ }) as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-describedby")).toBeTruthy();
    confirmImport.mockRejectedValueOnce(new ApiError(403, "DEMO_ACCOUNT_READONLY", "x"));
    fireEvent.click(button);
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Xác nhận nhập" }),
    );
    await waitFor(() => expect(confirmImport).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
      ),
    );
  });

  it("TC-K31: readOnly: true cả khi có lỗi dòng", async () => {
    renderPage();
    await pickFile({ ...PREVIEW_ERRORS, readOnly: true });
    expect(screen.getAllByText("Bản demo: chỉ xem trước").length).toBeGreaterThan(0);
  });

  it("QA-9: demo (sau 403) nút aria-disabled, vẫn bấm được → toast câu 403", async () => {
    renderPage();
    await pickFile(PREVIEW_OK);
    confirmImport.mockRejectedValueOnce(new ApiError(403, "DEMO_ACCOUNT_READONLY", "x"));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Xác nhận nhập" }),
    );
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
      ),
    );
    await waitFor(() => expect(screen.getAllByText("Bản demo: chỉ xem trước")).toHaveLength(2));
    const button = screen.getByRole("button", { name: /Xác nhận nhập/ }) as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
  });
});

describe("TC-K26 rời trang", () => {
  it("chỉ hỏi khi xem trước sẵn sàng: Giữ lại / Bỏ", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("link", { name: "Bảng giá" })); // idle: đi thẳng, không hộp thoại
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await pickFile(PREVIEW_ERRORS);
    fireEvent.click(screen.getByRole("link", { name: "Bảng giá" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await pickFile(PREVIEW_OK);
    fireEvent.click(screen.getByRole("link", { name: "Bảng giá" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Bạn chưa xác nhận nhập. Bỏ bản xem trước?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Giữ lại" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "Bảng giá" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Bỏ" }),
    );
    expect(push).toHaveBeenCalledWith("/admin/pricing?venueId=7");
  });

  it("'Chọn file khác' khi có xem trước cũng hỏi trước", async () => {
    renderPage();
    await pickFile(PREVIEW_OK);
    fireEvent.click(screen.getByRole("button", { name: "Chọn file khác" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Bỏ bản xem trước?");
  });
});

describe("TC-K27 tải file mẫu", () => {
  beforeEach(() => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
  });
  it("thành công: tải mau-nhap_<slug>.xlsx", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(await xlsxResponse().arrayBuffer(), {
        status: 200,
        headers: { "Content-Type": xlsxResponse().headers.get("Content-Type") ?? "" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Tải file mẫu" })));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/imports/venues/7/template");
    click.mockRestore();
  });

  it.each([
    [
      () =>
        new Response(JSON.stringify({ error: { code: "VENUE_NOT_FOUND", message: "x" } }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      "Không tìm thấy cụm sân",
    ],
    [
      () =>
        new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "x" } }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      "Không tải được file mẫu, vui lòng thử lại",
    ],
  ])("lỗi → toast + Thử lại (%#)", async (make, message) => {
    const fetchMock = vi.fn().mockImplementation(async () => make());
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Tải file mẫu" })));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    const [text, options] = toastError.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(text).toBe(message);
    expect(options.action.label).toBe("Thử lại");
    await act(async () => options.action.onClick());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("TC-K28 a11y", () => {
  it("mọi nút có tên, input có label, lỗi không chỉ dựa vào màu", async () => {
    renderPage();
    await pickFile(PREVIEW_ERRORS);
    for (const button of screen.getAllByRole("button")) {
      expect((button.textContent ?? "").trim() || button.getAttribute("aria-label")).toBeTruthy();
    }
    expect(input().labels?.length).toBeGreaterThan(0);
    expect(screen.getByRole("alert").querySelector("svg")).not.toBeNull();
  });
});
