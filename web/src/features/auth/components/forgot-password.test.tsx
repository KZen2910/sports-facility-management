// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuthFlash, peekAuthFlash, setAuthFlash } from "../auth-flash";
import { ForgotPasswordFlow } from "./forgot-password-flow";

// forgot-password-otp TC-1069..TC-1089 (web): trang 2 bước. API giả bằng fetch; không gọi mạng.

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const fetchMock = vi.fn<typeof fetch>();
const FORGOT = "/api/auth/forgot-password";
const RESET = "/api/auth/reset-password";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const accepted = () => json(202, { data: { accepted: true } });
const noContent = () => new Response(null, { status: 204 });
const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

const callsTo = (path: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url) === path) as Array<[string, RequestInit]>;
const bodyOf = (call: [string, RequestInit]) => JSON.parse(String(call[1].body)) as unknown;

let client: QueryClient;

beforeEach(() => {
  fetchMock.mockReset();
  replace.mockReset();
  clearAuthFlash();
  vi.stubGlobal("fetch", fetchMock);
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mount = () =>
  render(
    <QueryClientProvider client={client}>
      <ForgotPasswordFlow />
    </QueryClientProvider>,
  );

const typeIn = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Đi qua bước 1 tới bước 2 (API gửi mã trả 202). */
async function toStep2(email = " An@Gmail.com ") {
  fetchMock.mockResolvedValueOnce(accepted());
  mount();
  typeIn("Email", email);
  fireEvent.click(screen.getByRole("button", { name: "Gửi mã" }));
  await screen.findByRole("heading", { level: 1, name: "Nhập mã xác nhận" });
}

function fillReset({
  code = "012345",
  password = "MatKhau2026",
  confirm,
}: { code?: string; password?: string; confirm?: string } = {}) {
  typeIn("Mã xác nhận", code);
  typeIn("Mật khẩu mới", password);
  typeIn("Nhập lại mật khẩu mới", confirm ?? password);
}
const submitReset = () => fireEvent.click(screen.getByRole("button", { name: "Đặt lại mật khẩu" }));

describe("Bước 1 – gửi mã", () => {
  it("TC-1069/1070: gửi email đã chuẩn hoá, sang bước 2 với câu chung và đếm ngược 60 giây", async () => {
    await toStep2();
    expect(bodyOf(callsTo(FORGOT)[0]!)).toEqual({ email: "an@gmail.com" });
    expect(
      screen.getByText(
        /Nếu email này đã đăng ký tài khoản, chúng tôi đã gửi mã xác nhận gồm 6 chữ số\. Mã có hiệu lực trong 10 phút\./,
      ),
    ).toBeTruthy();
    const resend = screen.getByRole("button", { name: "Gửi lại mã sau 60 giây" });
    expect((resend as HTMLButtonElement).disabled).toBe(true);
  });

  it("TC-1072: mỗi bước đúng một h1, đổi theo bước", async () => {
    mount();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Quên mật khẩu",
    ]);
    fetchMock.mockResolvedValueOnce(accepted());
    typeIn("Email", "an@gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Gửi mã" }));
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác nhận" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("TC-1071: email trống / sai định dạng / quá 191 ký tự → báo lỗi, không gọi API", async () => {
    mount();
    const submit = () => fireEvent.click(screen.getByRole("button", { name: "Gửi mã" }));
    submit();
    expect(await screen.findByText("Vui lòng nhập email")).toBeTruthy();
    typeIn("Email", "abc");
    submit();
    expect(await screen.findByText("Email không hợp lệ")).toBeTruthy();
    typeIn("Email", `${"a".repeat(185)}@test.vn`);
    submit();
    await waitFor(() => expect(screen.getByText("Email không hợp lệ")).toBeTruthy());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("TC-1073: email từ /login điền sẵn; chỉ đọc một lần", () => {
    setAuthFlash({ email: "an@gmail.com" });
    mount();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("an@gmail.com");
    // effect đã xoá flash
    expect(peekAuthFlash()).toEqual({});
    cleanup();
    mount();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
  });

  it("TC-1076: 'Tôi đã có mã' sang bước 2 không gọi API; email sai ở lại bước 1", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã có mã" }));
    expect(await screen.findByText("Vui lòng nhập email")).toBeTruthy();
    typeIn("Email", "abc");
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã có mã" }));
    expect(await screen.findByText("Email không hợp lệ")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Quên mật khẩu" })).toBeTruthy();
    typeIn("Email", "An@Gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã có mã" }));
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác nhận" });
    expect(fetchMock).not.toHaveBeenCalled();
    // Không vừa gửi mã nên "Gửi lại mã" bật ngay (máy chủ vẫn giữ luật 60 giây)
    expect((screen.getByRole("button", { name: "Gửi lại mã" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("TC-1075: tải lại (mount lại) ở bước 2 → về bước 1, ô email trống", async () => {
    await toStep2();
    cleanup();
    mount();
    expect(screen.getByRole("heading", { level: 1, name: "Quên mật khẩu" })).toBeTruthy();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
  });

  it("TC-1077: 'Đổi email' về bước 1, giữ email để sửa", async () => {
    await toStep2();
    fireEvent.click(screen.getByRole("button", { name: "Đổi email" }));
    await screen.findByRole("heading", { level: 1, name: "Quên mật khẩu" });
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("an@gmail.com");
  });

  it("TC-1083: 429 ở bước 1 → câu 15 phút, giữ email", async () => {
    mount();
    fetchMock.mockResolvedValueOnce(apiError(429, "TOO_MANY_REQUESTS"));
    typeIn("Email", "an@gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Gửi mã" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("an@gmail.com");
  });

  it("TC-1084: lỗi mạng và 500 ở bước 1 → câu riêng, không hiện mã HTTP, bấm lại được", async () => {
    mount();
    typeIn("Email", "an@gmail.com");
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fireEvent.click(screen.getByRole("button", { name: "Gửi mã" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Không kết nối được máy chủ, vui lòng thử lại",
    );
    fetchMock.mockResolvedValueOnce(apiError(500, "INTERNAL_ERROR"));
    fireEvent.click(screen.getByRole("button", { name: "Gửi mã" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect((await screen.findByRole("alert")).textContent).not.toMatch(/500|INTERNAL/);
    expect((screen.getByRole("button", { name: "Gửi mã" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("TC-1085: bấm 'Gửi mã' 3 lần khi request chưa xong → 'Đang gửi…', chỉ 1 request", async () => {
    mount();
    let release: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (release = r)));
    typeIn("Email", "an@gmail.com");
    const button = screen.getByRole("button", { name: "Gửi mã" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByRole("button", { name: "Đang gửi…" });
    expect((screen.getByRole("button", { name: "Đang gửi…" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    release(accepted());
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác nhận" });
    expect(callsTo(FORGOT)).toHaveLength(1);
  });
});

describe("Bước 2 – đặt lại mật khẩu", () => {
  it("TC-1078: ô mã dùng bàn phím số, one-time-code; dán 012 345 / 012-345; bỏ chữ; cắt còn 6", async () => {
    await toStep2();
    const code = screen.getByLabelText("Mã xác nhận") as HTMLInputElement;
    expect(code.getAttribute("inputmode")).toBe("numeric");
    expect(code.getAttribute("autocomplete")).toBe("one-time-code");
    typeIn("Mã xác nhận", "012 345");
    expect(code.value).toBe("012345");
    typeIn("Mã xác nhận", "012-345");
    expect(code.value).toBe("012345");
    typeIn("Mã xác nhận", "ab12");
    expect(code.value).toBe("12");
    typeIn("Mã xác nhận", "123456789");
    expect(code.value).toBe("123456");
  });

  it("TC-1079: mã 5 số → 'Mã xác nhận gồm 6 chữ số', không gọi API", async () => {
    await toStep2();
    fillReset({ code: "12345" });
    submitReset();
    expect(await screen.findByText("Mã xác nhận gồm 6 chữ số")).toBeTruthy();
    expect(callsTo(RESET)).toHaveLength(0);
  });

  it("TC-1080: mật khẩu sai quy tắc / nhập lại lệch → đúng câu của form đăng ký", async () => {
    await toStep2();
    fillReset({ password: "abcdefgh", confirm: "" });
    submitReset();
    expect(await screen.findByText("Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số")).toBeTruthy();
    expect(screen.getByText("Vui lòng nhập lại mật khẩu")).toBeTruthy();
    fillReset({ password: "MatKhau2026", confirm: "MatKhau2027" });
    submitReset();
    expect(await screen.findByText("Mật khẩu nhập lại không khớp")).toBeTruthy();
    expect(callsTo(RESET)).toHaveLength(0);
  });

  it("TC-1081: thành công → xoá cache người dùng, flash, về /login", async () => {
    client.setQueryData(["me"], { id: 1 });
    client.setQueryData(["bookings", "mine"], [1]);
    await toStep2();
    fetchMock.mockResolvedValueOnce(noContent());
    fillReset({ code: "012 345" });
    submitReset();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(bodyOf(callsTo(RESET)[0]!)).toEqual({
      email: "an@gmail.com",
      code: "012345",
      newPassword: "MatKhau2026",
      confirmPassword: "MatKhau2026",
    });
    expect(client.getQueryData(["me"])).toBeNull();
    expect(client.getQueryData(["bookings", "mine"])).toBeUndefined();
    expect(peekAuthFlash()).toEqual({
      email: "an@gmail.com",
      notice: "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới",
    });
  });

  it("TC-1082: INVALID_RESET_CODE → câu chung, xoá ô mã, giữ mật khẩu, focus ô mã", async () => {
    await toStep2();
    fetchMock.mockResolvedValueOnce(apiError(400, "INVALID_RESET_CODE"));
    fillReset();
    submitReset();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới",
    );
    expect(alert.textContent).not.toMatch(/INVALID_RESET_CODE|400|còn lại/);
    await waitFor(() =>
      expect((screen.getByLabelText("Mã xác nhận") as HTMLInputElement).value).toBe(""),
    );
    expect((screen.getByLabelText("Mật khẩu mới") as HTMLInputElement).value).toBe("MatKhau2026");
    expect((screen.getByLabelText("Nhập lại mật khẩu mới") as HTMLInputElement).value).toBe(
      "MatKhau2026",
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Mã xác nhận")));
    expect(replace).not.toHaveBeenCalled();
  });

  it("BAD_REQUEST có details → lỗi hiện dưới đúng ô", async () => {
    await toStep2();
    fetchMock.mockResolvedValueOnce(
      apiError(400, "BAD_REQUEST", [{ field: "newPassword", message: "Mật khẩu tối đa 64 ký tự" }]),
    );
    fillReset();
    submitReset();
    expect(await screen.findByText("Mật khẩu tối đa 64 ký tự")).toBeTruthy();
  });

  it("TC-1083: 429 ở bước 2 → câu 15 phút, giữ dữ liệu đã nhập", async () => {
    await toStep2();
    fetchMock.mockResolvedValueOnce(apiError(429, "TOO_MANY_REQUESTS"));
    fillReset();
    submitReset();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
    );
    expect((screen.getByLabelText("Mã xác nhận") as HTMLInputElement).value).toBe("012345");
    expect((screen.getByLabelText("Mật khẩu mới") as HTMLInputElement).value).toBe("MatKhau2026");
  });

  it("TC-1084: lỗi mạng ở bước 2 → câu riêng, giữ dữ liệu, gửi lại được", async () => {
    await toStep2();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fillReset();
    submitReset();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Không kết nối được máy chủ, vui lòng thử lại",
    );
    expect((screen.getByLabelText("Mã xác nhận") as HTMLInputElement).value).toBe("012345");
    expect(
      (screen.getByRole("button", { name: "Đặt lại mật khẩu" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("TC-1085: bấm 'Đặt lại mật khẩu' 3 lần khi chưa xong → chỉ 1 request", async () => {
    await toStep2();
    let release: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (release = r)));
    fillReset();
    const button = screen.getByRole("button", { name: "Đặt lại mật khẩu" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(callsTo(RESET)).toHaveLength(1));
    expect((screen.getByRole("button", { name: "Đang gửi…" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    release(noContent());
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(callsTo(RESET)).toHaveLength(1);
  });

  it("TC-1086: 'Gửi lại mã' gọi API với email đang giữ, báo 'Đã gửi lại mã…' và đếm ngược lại", async () => {
    mount();
    typeIn("Email", "an@gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã có mã" }));
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác nhận" });
    fetchMock.mockResolvedValueOnce(accepted());
    fireEvent.click(screen.getByRole("button", { name: "Gửi lại mã" }));
    const notice = await screen.findByRole("status");
    expect(notice.textContent).toBe("Đã gửi lại mã nếu email đã đăng ký");
    expect(bodyOf(callsTo(FORGOT)[0]!)).toEqual({ email: "an@gmail.com" });
    const again = screen.getByRole("button", { name: "Gửi lại mã sau 60 giây" });
    expect((again as HTMLButtonElement).disabled).toBe(true);
  });

  it("gửi lại bị 429 → báo câu 15 phút, không đếm ngược", async () => {
    mount();
    typeIn("Email", "an@gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã có mã" }));
    await screen.findByRole("heading", { level: 1, name: "Nhập mã xác nhận" });
    fetchMock.mockResolvedValueOnce(apiError(429, "TOO_MANY_REQUESTS"));
    fireEvent.click(screen.getByRole("button", { name: "Gửi lại mã" }));
    expect((await screen.findByRole("alert")).textContent).toContain("15 phút");
    expect(screen.getByRole("button", { name: "Gửi lại mã" })).toBeTruthy();
  });

  it("TC-1088: báo trước đăng xuất mọi thiết bị và thu hồi token AI", async () => {
    await toStep2();
    expect(
      screen.getByText("Đặt lại mật khẩu sẽ đăng xuất mọi thiết bị và thu hồi token ứng dụng AI."),
    ).toBeTruthy();
  });

  it("không nói mã cũ mất hiệu lực (gửi mã mới không huỷ mã còn hạn)", async () => {
    await toStep2();
    expect(document.body.textContent).not.toMatch(/mất hiệu lực|vô hiệu|mã cũ/i);
  });

  it("TC-1089: mọi ô có label, nút hiện / ẩn mật khẩu có aria-label, nút bấm đủ 44px", async () => {
    await toStep2();
    for (const input of document.querySelectorAll("input")) {
      expect(input.labels?.length, input.id).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole("button", { name: "Hiện mật khẩu" })).toHaveLength(2);
    for (const name of ["Đặt lại mật khẩu", "Đổi email"]) {
      expect(screen.getByRole("button", { name }).className).toMatch(/h-11|min-h-11/);
    }
  });
});
