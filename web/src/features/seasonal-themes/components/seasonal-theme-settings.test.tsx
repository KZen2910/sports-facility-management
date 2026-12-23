// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axe from "axe-core";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOO_MANY_REQUESTS } from "@/lib/api";
import { SEASON_CATALOG_WEB, type SeasonCatalogEntry } from "@/lib/seasonal-theme";
import { SCOPE_FX_DESCRIPTION, TET_SCOPE_DESCRIPTIONS } from "../schema";

const Q10 =
  "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi khi xem ở giao diện Tối (trang khách), chuyển cảnh trang chủ, ô giờ hộp quà, mở quà và pháo giấy khi đặt sân thành công. Người bật giảm chuyển động sẽ không thấy chuyển động.";
import { SeasonalThemeSettings, overlapWarnings } from "./seasonal-theme-settings";

// TC-365, 405, 411..423: 4 trạng thái, form theo chủ đề, kiểm ngày, lưu + lỗi theo error.code, xem trước,
// cảnh báo trùng ngày, chủ đề thứ hai trong danh mục, axe. (Tương phản màu: jsdom không tính, xem TC-430.)

const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const err = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

const noel = (over: Record<string, unknown> = {}) => ({
  id: "noel",
  name: "Noel",
  priority: 1,
  mode: "AUTO",
  scope: "SITE",
  start: { month: 12, day: 1 },
  end: { month: 12, day: 31 },
  defaults: {
    mode: "AUTO",
    scope: "SITE",
    start: { month: 12, day: 1 },
    end: { month: 12, day: 31 },
  },
  version: 0,
  updatedAt: null,
  updatedBy: null,
  ...over,
});
const list = (themes: unknown[]) => json(200, { data: { themes } });

const fetchMock = vi.fn<typeof fetch>();
const puts: unknown[] = [];

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SeasonalThemeSettings />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  puts.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("TC-419 đúng câu mô tả mức Hiệu ứng (Q10)", () => {
  expect(SCOPE_FX_DESCRIPTION).toBe(Q10);
});

describe("/admin/settings", () => {
  it("TC-412 (tải → có dữ liệu): h1, h2 đúng, version 0 hiện mặc định", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    expect(screen.getByRole("status", { name: /đang tải/i })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Noel" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Chủ đề theo mùa" })).toBeTruthy();
    expect(screen.getByText("Đang dùng mặc định")).toBeTruthy();
  });

  it("Thiết kế lại 2026-12: dải Lịch mùa, chip trạng thái, nút Lưu chỉ bật khi có thay đổi", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    expect(screen.getByRole("figure", { name: /Lịch mùa/ })).toBeTruthy();
    expect(screen.getByText("01/12 → 31/12")).toBeTruthy();
    expect(screen.getByText("Đang hiện")).toBeTruthy();
    const save = screen.getByRole("button", { name: "Lưu thay đổi" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(
      screen.getAllByRole("radio").find((r) => (r as HTMLInputElement).value === "OFF")!,
    );
    expect(save.disabled).toBe(false);
    expect(screen.getByText("Có thay đổi chưa lưu")).toBeTruthy();
    // chip theo cấu hình đã lưu, chưa đổi theo form
    expect(within(screen.getByRole("form", { name: "Noel" })).queryByText("Đã tắt")).toBeNull();
  });

  it("TC-1804/1805: sửa rồi trả lại giá trị cũ thì nút tắt lại; gợi ý gắn aria-describedby khi tắt", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    const save = screen.getByRole("button", { name: "Lưu thay đổi" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const hint = document.getElementById(save.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Chưa có thay đổi");
    const end = screen.getByLabelText("Ngày kết thúc");
    fireEvent.change(end, { target: { value: "10/12" } });
    await waitFor(() => expect(save.disabled).toBe(false));
    expect(save.getAttribute("aria-describedby")).toBeNull();
    expect(screen.getByText(/Sau khi lưu:/)).toBeTruthy();
    fireEvent.change(end, { target: { value: "31/12" } });
    await waitFor(() => expect(save.disabled).toBe(true));
    expect(screen.queryByText(/Sau khi lưu:/)).toBeNull();
    expect(screen.getByText("Chưa có thay đổi")).toBeTruthy();
  });

  it("TC-412 (lỗi → Thử lại → rỗng): có nút Thử lại; rỗng có hướng dẫn", async () => {
    fetchMock.mockResolvedValueOnce(err(500, "INTERNAL"));
    setup();
    const retry = await screen.findByRole("button", { name: /thử lại/i });
    fetchMock.mockResolvedValue(list([]));
    fireEvent.click(retry);
    expect(await screen.findByText("Chưa có chủ đề nào")).toBeTruthy();
  });

  it("TC-419: mô tả mức Cả trang + hiệu ứng chỉ hiện khi chọn mức đó", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    expect(screen.queryByText(SCOPE_FX_DESCRIPTION)).toBeNull();
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    fireEvent.click(radios.find((r) => r.value === "SITE_FX")!);
    expect(await screen.findByText(SCOPE_FX_DESCRIPTION)).toBeTruthy();
  });

  it("TC-416 (phía client): ngày sai không gọi API, báo lỗi dưới ô", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.change(screen.getByLabelText("Ngày bắt đầu"), { target: { value: "31/02" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByText("Ngày không hợp lệ")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-414: lưu thành công gửi version, toast, cập nhật dòng 'Sửa gần nhất'", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") {
        puts.push(JSON.parse(String(init.body)));
        return json(200, {
          data: {
            theme: noel({
              mode: "ON",
              version: 1,
              updatedAt: "2026-12-01T03:00:00.000Z",
              updatedBy: { id: 1, name: "Quản lý" },
            }),
          },
        });
      }
      return list([noel()]);
    });
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(
      (screen.getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === "ON")!,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(puts[0]).toMatchObject({ mode: "ON", scope: "SITE", version: 0 });
    expect(await screen.findByText(/Sửa gần nhất bởi Quản lý/)).toBeTruthy();
  });

  it("TC-417: 409 SEASONAL_THEME_CHANGED hiện thông báo và nút Tải lại", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT" ? err(409, "SEASONAL_THEME_CHANGED") : list([noel()]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(
      screen.getAllByRole("radio").find((r) => (r as HTMLInputElement).value === "SITE_FX")!,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByText(/vừa được người khác thay đổi/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /tải lại/i })).toBeTruthy();
  });

  it("TC-418 (demo): 403 DEMO_ACCOUNT_READONLY chỉ báo toast", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT" ? err(403, "DEMO_ACCOUNT_READONLY") : list([noel()]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(
      screen.getAllByRole("radio").find((r) => (r as HTMLInputElement).value === "SITE_FX")!,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("TC-405: Xem trước ghi sessionStorage, không gọi API", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: /xem trước/i }));
    expect(window.sessionStorage.getItem("sfc-season-preview")).toContain("noel");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-420: Khôi phục mặc định chỉ điền form, không lưu", async () => {
    fetchMock.mockResolvedValue(list([noel({ mode: "OFF", version: 2 })]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: "Khôi phục mặc định" }));
    const auto = (screen.getAllByRole("radio") as HTMLInputElement[]).find(
      (r) => r.value === "AUTO",
    )!;
    await waitFor(() => expect(auto.checked).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  const radio = (value: string) =>
    (screen.getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === value)!;
  const putAnswer = (status: number, code: string) => async (_url: unknown, init?: RequestInit) =>
    init?.method === "PUT" ? err(status, code) : list([noel()]);

  it("TC-413: 3 chế độ, 3 mức, ô dd/MM, dòng trạng thái, 'Sửa gần nhất' theo giờ VN", async () => {
    fetchMock.mockResolvedValue(
      list([
        noel({
          mode: "ON",
          version: 3,
          updatedAt: "2026-12-01T03:05:00.000Z",
          updatedBy: { id: 1, name: "Quản lý" },
        }),
      ]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    for (const label of ["Tự động theo lịch", "Luôn bật", "Tắt"])
      expect(screen.getByLabelText(label)).toBeTruthy();
    for (const label of ["Chỉ nút gạt", "Cả trang", "Cả trang + hiệu ứng"])
      expect(screen.getByLabelText(label)).toBeTruthy();
    expect((screen.getByLabelText("Ngày bắt đầu") as HTMLInputElement).value).toBe("01/12");
    expect((screen.getByLabelText("Ngày kết thúc") as HTMLInputElement).value).toBe("31/12");
    expect(screen.getByText("Luôn bật, không theo ngày")).toBeTruthy();
    expect(screen.getByText("Sửa gần nhất bởi Quản lý lúc 01/12/2026 10:05")).toBeTruthy();
    expect(screen.queryByText("Đang dùng mặc định")).toBeNull();
  });

  it("TC-414: sau khi lưu, lần Lưu kế tiếp dùng version mới; áp cấu hình cho tab này", async () => {
    document.head.insertAdjacentHTML(
      "beforeend",
      '<script id="sfc-seasons" type="application/json">[]</script>',
    );
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as { version: number };
        puts.push(body);
        return json(200, {
          data: { theme: noel({ end: { month: 1, day: 10 }, version: body.version + 1 }) },
        });
      }
      return list([noel()]);
    });
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.change(screen.getByLabelText("Ngày kết thúc"), { target: { value: "10/01" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith(
      "Đã lưu cấu hình chủ đề. Người xem khác thấy thay đổi trong khoảng 5 phút",
    );
    expect(document.getElementById("sfc-seasons")?.textContent).toContain('"month":1,"day":10');
    await screen.findByText(/Đang hiện từ 01\/12 đến 10\/01|Chưa tới mùa/);
    // Sau khi lưu thẻ về trạng thái chưa đổi (nút Lưu tắt); sửa tiếp mới lưu được
    expect(
      (screen.getByRole("button", { name: "Lưu thay đổi" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("Ngày kết thúc"), { target: { value: "11/01" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[0]).toMatchObject({ version: 0 });
    expect(puts[1]).toMatchObject({ version: 1 });
    document.getElementById("sfc-seasons")?.remove();
  });

  it("TC-415: khoảng vắt năm 15/12 → 06/01 được nhận, trạng thái ghi 'năm sau'", async () => {
    fetchMock.mockResolvedValue(list([noel({ mode: "AUTO" })]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.change(screen.getByLabelText("Ngày bắt đầu"), { target: { value: "15/12" } });
    fireEvent.change(screen.getByLabelText("Ngày kết thúc"), { target: { value: "06/01" } });
    expect(await screen.findByText(/06\/01 năm sau|Chưa tới mùa, bắt đầu 15\/12/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true),
    );
    expect(screen.queryByText("Ngày không hợp lệ")).toBeNull();
  });

  it("TC-416: 29/02, 00/12, chữ, ô trống, 63 ngày → lỗi đúng trường, không gọi PUT", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    const start = screen.getByLabelText("Ngày bắt đầu");
    const end = screen.getByLabelText("Ngày kết thúc");
    for (const bad of ["29/02", "00/12", "ab/cd", ""]) {
      fireEvent.change(start, { target: { value: bad } });
      fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
      await waitFor(() =>
        expect(screen.getAllByText("Ngày không hợp lệ").length).toBeGreaterThan(0),
      );
    }
    fireEvent.change(start, { target: { value: "01/12" } });
    fireEvent.change(end, { target: { value: "01/02" } }); // 63 ngày
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByText("Khoảng hiện chủ đề tối đa 62 ngày")).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
  });

  it("TC-416: 400 từ máy chủ hiện dưới đúng trường, form giữ nguyên", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT"
        ? err(400, "BAD_REQUEST", [{ field: "end", message: "Ngày không hợp lệ" }])
        : list([noel()]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(radio("SITE_FX"));
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByText("Ngày không hợp lệ")).toBeTruthy();
    expect(radio("SITE_FX").checked).toBe(true);
  });

  it("TC-417: nút Tải lại lấy dữ liệu mới từ máy chủ", async () => {
    fetchMock.mockImplementation(putAnswer(409, "SEASONAL_THEME_CHANGED"));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(radio("SITE_FX"));
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    const reload = await screen.findByRole("button", { name: /tải lại/i });
    const before = fetchMock.mock.calls.filter(([, init]) => init?.method !== "PUT").length;
    fireEvent.click(reload);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([, init]) => init?.method !== "PUT").length,
      ).toBeGreaterThan(before),
    );
  });

  it("TC-418: 403 demo, 404 chủ đề không hỗ trợ, 429 → đúng câu tiếng Việt, form giữ nguyên", async () => {
    fetchMock.mockImplementation(putAnswer(403, "DEMO_ACCOUNT_READONLY"));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(radio("SITE_FX"));
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Tài khoản demo không được thực hiện thao tác này",
        expect.anything(),
      ),
    );
    expect(radio("SITE_FX").checked).toBe(true);

    fetchMock.mockImplementation(putAnswer(404, "SEASONAL_THEME_NOT_FOUND"));
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByText("Chủ đề không còn được hỗ trợ, vui lòng tải lại")).toBeTruthy();

    fetchMock.mockImplementation(putAnswer(429, TOO_MANY_REQUESTS));
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(
      await screen.findByText("Bạn thao tác quá nhiều lần, vui lòng thử lại sau"),
    ).toBeTruthy();
    expect(radio("SITE_FX").checked).toBe(true);
  });

  it("TC-365: Luôn bật rồi quay về Tự động không mất khoảng ngày; dòng trạng thái đổi theo chế độ", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.change(screen.getByLabelText("Ngày bắt đầu"), { target: { value: "15/12" } });
    fireEvent.change(screen.getByLabelText("Ngày kết thúc"), { target: { value: "06/01" } });
    fireEvent.click(radio("ON"));
    expect(await screen.findByText("Luôn bật, không theo ngày")).toBeTruthy();
    fireEvent.click(radio("OFF"));
    expect(await screen.findByText("Đang tắt")).toBeTruthy();
    fireEvent.click(radio("AUTO"));
    expect((screen.getByLabelText("Ngày bắt đầu") as HTMLInputElement).value).toBe("15/12");
    expect((screen.getByLabelText("Ngày kết thúc") as HTMLInputElement).value).toBe("06/01");
    expect(
      await screen.findByText(/Chưa tới mùa|Đang hiện từ 15\/12 đến 06\/01 năm sau/),
    ).toBeTruthy();
  });

  it("TC-405: Xem trước theo mức đang chọn trên form; đổi mức khi đang xem trước cập nhật ngay, không PUT", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(radio("SITE"));
    fireEvent.click(screen.getByRole("button", { name: /xem trước/i }));
    expect(window.sessionStorage.getItem("sfc-season-preview")).toContain("SITE");
    fireEvent.click(radio("SITE_FX"));
    await waitFor(() =>
      expect(window.sessionStorage.getItem("sfc-season-preview")).toContain("SITE_FX"),
    );
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
  });

  it("TC-411: Quản lý demo bấm Xem trước vẫn dùng được (không bị 403)", async () => {
    fetchMock.mockImplementation(putAnswer(403, "DEMO_ACCOUNT_READONLY"));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: /xem trước/i }));
    expect(window.sessionStorage.getItem("sfc-season-preview")).toContain("noel");
    expect(toast.error).not.toHaveBeenCalled();
    document.documentElement.removeAttribute("data-season-preview");
  });

  it("TC-423: thẻ không vi phạm axe; radio trong fieldset + legend; mọi ô có nhãn", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    const { container } = setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(radio("SITE_FX"));
    const groups = container.querySelectorAll("fieldset");
    expect(groups.length).toBeGreaterThanOrEqual(2);
    for (const group of groups) expect(group.querySelector("legend")).not.toBeNull();
    for (const input of container.querySelectorAll("input"))
      expect(screen.getByLabelText((_, el) => el === input)).toBeTruthy();
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    // Lưu thay đổi, Xem trước, Bỏ thay đổi (form đã đổi), Khôi phục mặc định, Khôi phục mặc định tất cả
    expect(within(container).getAllByRole("button").length).toBe(5);
  });
});

describe("khôi phục mặc định (TC-1806..1809)", () => {
  const radio = (value: string) =>
    (screen.getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === value)!;
  const restoreAll = () => screen.getByRole("button", { name: "Khôi phục mặc định tất cả" });

  it("TC-1806: nút tắt và có gợi ý khi mọi chủ đề đã là mặc định", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    const button = restoreAll() as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(
      document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Tất cả đang dùng mặc định");
    // nút của thẻ cũng tắt khi form đã bằng mặc định
    expect(
      (screen.getByRole("button", { name: "Khôi phục mặc định" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("TC-1807: hộp xác nhận liệt kê chủ đề khác mặc định, lưu đúng version, toast", async () => {
    let saved = false;
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") {
        puts.push({ url: String(_url), ...JSON.parse(String(init.body)) });
        saved = true;
        return json(200, { data: { theme: noel({ version: 4 }) } });
      }
      return list([
        saved ? noel({ version: 4 }) : noel({ mode: "ON", end: { month: 2, day: 5 }, version: 3 }),
      ]);
    });
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(radio("TOGGLE")); // thẻ có thay đổi chưa lưu
    fireEvent.click(restoreAll());
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText(
        "Noel: Luôn bật → Tự động theo lịch; Ngày 01/12–05/02 → 01/12–31/12",
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(/Thay đổi chưa lưu ở Noel sẽ bị bỏ/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Khôi phục" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Đã khôi phục mặc định"));
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({
      mode: "AUTO",
      scope: "SITE",
      start: { month: 12, day: 1 },
      end: { month: 12, day: 31 },
      version: 3,
    });
    await waitFor(() => expect((restoreAll() as HTMLButtonElement).disabled).toBe(true));
  });

  it("TC-1808: lỗi một phần nêu tên chủ đề, hộp vẫn mở", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT"
        ? err(409, "SEASONAL_THEME_CHANGED")
        : list([noel({ mode: "OFF", version: 2 })]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(restoreAll());
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Khôi phục" }));
    const alert = await within(dialog).findByRole("alert");
    expect(within(alert).getByText(/^Noel: .*người khác thay đổi/)).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("TC-1809: Bỏ thay đổi trả form về bản đã lưu; Khôi phục mặc định của thẻ chỉ điền form", async () => {
    fetchMock.mockResolvedValue(list([noel({ mode: "OFF", version: 2 })]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    expect(screen.queryByRole("button", { name: "Bỏ thay đổi" })).toBeNull();
    fireEvent.click(radio("ON"));
    fireEvent.click(screen.getByRole("button", { name: "Bỏ thay đổi" }));
    await waitFor(() => expect(radio("OFF").checked).toBe(true));
    expect(screen.queryByRole("button", { name: "Bỏ thay đổi" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Khôi phục mặc định" }));
    expect(
      await screen.findByText("Đã điền giá trị mặc định, bấm Lưu thay đổi để áp dụng"),
    ).toBeTruthy();
    expect(radio("AUTO").checked).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("nhiều chủ đề (AC-04.1, AC-04.2)", () => {
  const tetEntry: SeasonCatalogEntry = {
    id: "demo" as never,
    fall: { kind: "snow" },
    name: "Tết",
    defaults: {
      mode: "AUTO",
      scope: "TOGGLE",
      start: { month: 1, day: 25 },
      end: { month: 1, day: 30 },
      priority: 2,
    },
  };
  const tet = (over: Record<string, unknown> = {}) =>
    noel({
      id: "demo",
      name: "Tết",
      priority: 2,
      start: { month: 1, day: 1 },
      end: { month: 1, day: 10 },
      defaults: tetEntry.defaults,
      ...over,
    });
  const noelWinter = () => noel({ end: { month: 1, day: 6 } });

  beforeEach(() => {
    (SEASON_CATALOG_WEB as SeasonCatalogEntry[]).push(tetEntry);
  });
  afterEach(() => {
    (SEASON_CATALOG_WEB as SeasonCatalogEntry[]).pop();
  });

  it("TC-421: trùng ngày → cảnh báo nêu khoảng chồng và chủ đề thắng, vẫn có nút Lưu", async () => {
    fetchMock.mockResolvedValue(list([noelWinter(), tet()]));
    setup();
    await screen.findByRole("heading", { name: "Tết" });
    expect(screen.getByText("Noel và Tết trùng ngày 01/01–06/01, chỉ Noel được hiện")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Lưu thay đổi" })).toHaveLength(2);
  });

  it("TC-421: không trùng thì không cảnh báo; Tết 'Luôn bật' thắng theo BR-04", () => {
    const parse = (items: unknown[]) => items as ReturnType<typeof noel>[];
    const a = parse([
      noelWinter(),
      tet({ start: { month: 1, day: 25 }, end: { month: 1, day: 30 } }),
    ]);
    expect(overlapWarnings(a as never)).toEqual([]);
    const b = parse([noelWinter(), tet({ mode: "ON" })]);
    expect(overlapWarnings(b as never)).toHaveLength(1);
    expect(overlapWarnings(b as never)[0]).toContain("chỉ Tết được hiện");
  });

  it("TC-422: thêm chủ đề vào danh mục → màn hình hiện thêm thẻ Tết đủ điều khiển; mã lạ bị bỏ", async () => {
    fetchMock.mockResolvedValue(list([noelWinter(), tet(), noel({ id: "tet-cu", name: "Lạ" })]));
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    expect(within(card).getAllByRole("radio")).toHaveLength(6);
    expect((within(card).getByLabelText("Ngày bắt đầu") as HTMLInputElement).value).toBe("01/01");
    expect(screen.queryByRole("heading", { name: "Lạ" })).toBeNull();
    expect(screen.getAllByRole("form")).toHaveLength(2);
  });
});

describe("thẻ Tết (tet-theme FE-8)", () => {
  const tetTheme = (over: Record<string, unknown> = {}) => ({
    id: "tet",
    name: "Tết",
    priority: 0,
    calendar: "LUNAR",
    mode: "AUTO",
    scope: "TOGGLE",
    defaults: { mode: "AUTO", scope: "TOGGLE" },
    version: 0,
    updatedAt: null,
    updatedBy: null,
    ...over,
  });

  it("TC-1546 thẻ Tết: không có 2 ô ngày, có dòng âm lịch chỉ đọc + trạng thái; vẫn đủ chế độ / mức / Lưu / Xem trước", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T02:00:00Z"));
    fetchMock.mockResolvedValue(list([tetTheme(), noel()]));
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    expect(within(card).queryByLabelText("Ngày bắt đầu")).toBeNull();
    expect(within(card).queryByLabelText("Ngày kết thúc")).toBeNull();
    expect(
      within(card).getByText(
        "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng · Tết Đinh Mùi: 30/01/2027 → 12/02/2027",
      ),
    ).toBeTruthy();
    expect(within(card).getByText("Chưa tới mùa, bắt đầu 30/01/2027")).toBeTruthy();
    expect(within(card).getAllByRole("radio")).toHaveLength(6);
    expect(within(card).getByRole("button", { name: "Lưu thay đổi" })).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Xem trước" })).toBeTruthy();
    // Noel vẫn có ô ngày
    expect(screen.getAllByLabelText("Ngày bắt đầu")).toHaveLength(1);
    vi.useRealTimers();
  });

  it("TC-1546 câu mô tả riêng của Tết cho từng mức (BR-08)", async () => {
    fetchMock.mockResolvedValue(list([tetTheme()]));
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    const pick = (value: string) =>
      fireEvent.click(
        (within(card).getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === value)!,
      );
    expect(within(card).getByText(TET_SCOPE_DESCRIPTIONS.TOGGLE)).toBeTruthy();
    pick("SITE");
    expect(await within(card).findByText(TET_SCOPE_DESCRIPTIONS.SITE)).toBeTruthy();
    pick("SITE_FX");
    expect(await within(card).findByText(TET_SCOPE_DESCRIPTIONS.SITE_FX)).toBeTruthy();
    expect(TET_SCOPE_DESCRIPTIONS.TOGGLE).toBe("Chỉ trang trí nút Sáng / Tối: cành mai, đèn lồng");
  });

  it("TC-1547 Lưu: body PUT KHÔNG có start / end; sau lưu dùng version mới", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as { version: number };
        puts.push(body);
        return json(200, {
          data: { theme: tetTheme({ scope: "SITE", version: body.version + 1 }) },
        });
      }
      return list([tetTheme()]);
    });
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    fireEvent.click(
      (within(card).getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === "SITE")!,
    );
    fireEvent.click(within(card).getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({ mode: "AUTO", scope: "SITE", version: 0 });
    expect(Object.keys(puts[0] as object)).not.toContain("start");
    expect(Object.keys(puts[0] as object)).not.toContain("end");
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
  });

  it("TC-1547 lỗi 409 hiện 'Tải lại'; 403 demo hiện toast, không đổi form", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT" ? err(409, "SEASONAL_THEME_CHANGED") : list([tetTheme()]),
    );
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    fireEvent.click(within(card).getByLabelText("Cả trang"));
    fireEvent.click(within(card).getByRole("button", { name: "Lưu thay đổi" }));
    expect(await within(card).findByRole("button", { name: "Tải lại" })).toBeTruthy();
    cleanup();
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT" ? err(403, "DEMO_ACCOUNT_READONLY") : list([tetTheme()]),
    );
    setup();
    const card2 = await screen.findByRole("form", { name: "Tết" });
    fireEvent.click(within(card2).getByLabelText("Cả trang"));
    fireEvent.click(within(card2).getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("AC-01.4 năm không còn trong bảng: dòng trạng thái báo cần cập nhật bảng; vẫn lưu được", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2036-02-10T02:00:00Z"));
    fetchMock.mockResolvedValue(list([tetTheme()]));
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    expect(within(card).getByText(/Cần cập nhật bảng ngày Tết/)).toBeTruthy();
    expect(within(card).getByText(/Bảng ngày Tết đã hết năm/)).toBeTruthy();
    vi.useRealTimers();
  });

  it("TC-1557 Noel kéo tới 31/01 trùng Tết 2027: cảnh báo 'Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện'", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T02:00:00Z"));
    const noelLong = noel({ end: { month: 1, day: 31 } });
    expect(overlapWarnings([tetTheme(), noelLong] as never)).toEqual([
      "Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện",
    ]);
    expect(overlapWarnings([noelLong, tetTheme()] as never)).toEqual([
      "Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện",
    ]);
    // Tết "Luôn bật" + Noel "Tự động": khoảng chung là cả khoảng Noel lặp hằng năm, KHÔNG ghi năm Tết
    expect(overlapWarnings([tetTheme({ mode: "ON" }), noel()] as never)).toEqual([
      "Noel và Tết trùng ngày 01/12–31/12, chỉ Tết được hiện",
    ]);
    // Noel mặc định (hết 06/01): không cảnh báo
    expect(overlapWarnings([tetTheme(), noel({ end: { month: 1, day: 6 } })] as never)).toEqual([]);
    fetchMock.mockResolvedValue(list([tetTheme(), noelLong]));
    setup();
    expect(
      await screen.findByText("Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện"),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Lưu thay đổi" })).toHaveLength(2);
    vi.useRealTimers();
  });

  it("xem trước Tết gắn data-season=tet + con giáp dinh-mui ngay trong mùa Noel (AC-01.7)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T02:00:00Z"));
    fetchMock.mockResolvedValue(list([tetTheme()]));
    setup();
    const card = await screen.findByRole("form", { name: "Tết" });
    fireEvent.click(within(card).getByRole("button", { name: "Xem trước" }));
    expect(document.documentElement.getAttribute("data-season")).toBe("tet");
    expect(document.documentElement.getAttribute("data-season-zodiac")).toBe("dinh-mui");
    for (const a of [...document.documentElement.attributes])
      if (a.name.startsWith("data-season")) document.documentElement.removeAttribute(a.name);
    vi.useRealTimers();
  });
});
