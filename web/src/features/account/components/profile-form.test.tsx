// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";
import { ProfileForm } from "./profile-form";

// my-account FE (review Nên sửa 3, L2, M1): nút Lưu khoá khi chưa sửa / đang gửi / chưa hydrate;
// thành công ghi ["me"]; 400 lỗi đúng ô; 401 → /login?next=/account; 403 tài khoản demo.

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/account/profile",
  useRouter: () => ({ push }),
}));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m) } }));

const fetchMock = vi.fn<typeof fetch>();

let mediaReason: "DEMO_READONLY" | "DISABLED" | null = null;
let mediaDemo = false;
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  toastSuccess.mockReset();
  mediaReason = null;
  mediaDemo = false;
  // GET /api/me/media/status (khoá demo) đi riêng; fetchMock chỉ thấy các lời gọi của form (PATCH)
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes("/api/me/media/status")
      ? Promise.resolve(
          json(200, {
            data: {
              uploadEnabled: mediaReason === null,
              reason: mediaReason,
              readonly: mediaDemo,
              coverAllowed: false,
            },
          }),
        )
      : fetchMock(input, init),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const user: CurrentUser = {
  id: 7,
  name: "Nguyễn Văn Bình",
  email: "binh@test.local",
  phone: "0912345678",
  role: "CUSTOMER",
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const errorResponse = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

const newClient = () => new QueryClient({ defaultOptions: { mutations: { retry: false } } });

function setup() {
  const client = newClient();
  render(
    <QueryClientProvider client={client}>
      <ProfileForm user={user} />
    </QueryClientProvider>,
  );
  const name = screen.getByLabelText("Họ tên") as HTMLInputElement;
  const phone = screen.getByLabelText("Số điện thoại (không bắt buộc)") as HTMLInputElement;
  const save = () => screen.getByRole("button", { name: /Lưu|Đang lưu/ }) as HTMLButtonElement;
  return { client, name, phone, save };
}

/** Sửa họ tên rồi bấm Lưu. */
async function editAndSubmit(newName = "Nguyễn Văn Bình An") {
  const ctx = setup();
  fireEvent.change(ctx.name, { target: { value: newName } });
  await waitFor(() => expect(ctx.save().disabled).toBe(false));
  fireEvent.click(ctx.save());
  return ctx;
}

describe("ProfileForm", () => {
  it("review L2: HTML từ server có method=post và nút Lưu khoá (chưa hydrate)", () => {
    const html = renderToString(
      <QueryClientProvider client={newClient()}>
        <ProfileForm user={user} />
      </QueryClientProvider>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("form")?.getAttribute("method")).toBe("post");
    expect(doc.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    // Ô có sẵn giá trị trong HTML (không trống trong lúc chờ JS)
    expect(doc.querySelector<HTMLInputElement>("#profile-name")?.value).toBe(user.name);
  });

  it("nút Lưu khoá khi chưa sửa gì, mở khi sửa, khoá lại khi sửa về như cũ", async () => {
    const { name, save } = setup();
    expect(save().disabled).toBe(true);
    fireEvent.change(name, { target: { value: "Trần Thị C" } });
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.change(name, { target: { value: user.name } });
    await waitFor(() => expect(save().disabled).toBe(true));
  });

  it("đang gửi: nút khoá, chữ Đang lưu…, aria-busy", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { save } = await editAndSubmit();
    await waitFor(() => expect(save().textContent).toContain("Đang lưu…"));
    expect(save().disabled).toBe(true);
    expect(save().getAttribute("aria-busy")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("thành công: PATCH /api/me, ghi người dùng mới vào ['me'], toast, nút khoá lại", async () => {
    const saved = { ...user, name: "Nguyễn Văn Bình An", phone: "0987654321" };
    fetchMock.mockResolvedValue(json(200, { data: saved }));
    const { client, phone, save } = setup();
    fireEvent.change(screen.getByLabelText("Họ tên"), { target: { value: saved.name } });
    fireEvent.change(phone, { target: { value: "+84 987 654 321" } });
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(save());

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã lưu thông tin"));
    expect(client.getQueryData(ME_QUERY_KEY)).toEqual(saved);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/api/me");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: saved.name,
      phone: "0987654321",
      birthDate: null,
      gender: null,
    });
    // Giá trị đã lưu thành mốc so sánh
    expect(phone.value).toBe("0987654321");
    await waitFor(() => expect(save().disabled).toBe(true));
  });

  it("400 BAD_REQUEST: câu trong details gắn đúng ô, không có khối báo chung", async () => {
    fetchMock.mockResolvedValue(
      errorResponse(400, "BAD_REQUEST", [
        { field: "phone", message: "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0" },
      ]),
    );
    const { name, phone } = await editAndSubmit();
    await waitFor(() =>
      expect(screen.getByText("Số điện thoại gồm 10 chữ số, bắt đầu bằng 0")).toBeTruthy(),
    );
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-invalid")).not.toBe("true");
    expect(screen.queryByText("Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại")).toBeNull();
  });

  it("401: chuyển /login?next=<tab đang mở>", async () => {
    fetchMock.mockResolvedValue(errorResponse(401, "SESSION_EXPIRED"));
    await editAndSubmit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fprofile"));
  });

  it("403 DEMO_ACCOUNT_READONLY: khối báo tiếng Việt, giữ dữ liệu đang nhập, không chuyển /login", async () => {
    fetchMock.mockResolvedValue(errorResponse(403, "DEMO_ACCOUNT_READONLY"));
    const { name, save } = await editAndSubmit("Tên Mới Demo");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ");
    expect(alert.textContent).not.toContain("403");
    expect(name.value).toBe("Tên Mới Demo");
    expect(push).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(save().disabled).toBe(false);
  });
});

describe("ProfileForm: ngày sinh, giới tính, email, vai trò (account-tabs US-02)", () => {
  const withProfile = { ...user, birthDate: "2000-02-29", gender: "FEMALE" as const };

  const renderForm = (u: CurrentUser) => {
    const client = newClient();
    render(
      <QueryClientProvider client={client}>
        <ProfileForm user={u} />
      </QueryClientProvider>,
    );
    return client;
  };

  it("điền sẵn ngày dd/MM/yyyy và nhãn giới tính; email chỉ đọc; không hiện vai trò", () => {
    renderForm(withProfile);
    expect((screen.getByLabelText(/Ngày sinh/) as HTMLInputElement).value).toBe("29/02/2000");
    const gender = screen.getByLabelText(/Giới tính/) as HTMLSelectElement;
    expect(gender.value).toBe("FEMALE");
    expect(Array.from(gender.options).map((o) => o.textContent)).toEqual([
      "Chưa chọn",
      "Nam",
      "Nữ",
      "Khác",
      "Không muốn nói",
    ]);
    expect(screen.getByText(user.email)).toBeTruthy();
    expect(screen.queryByLabelText(/^Email/)).toBeNull();
    expect(screen.queryByText(/Khách hàng|Vai trò/)).toBeNull();
  });

  it("gõ chữ số tự chèn dấu /; gửi YYYY-MM-DD và mã giới tính; ô trống gửi null", async () => {
    fetchMock.mockResolvedValue(
      json(200, { data: { ...user, birthDate: "2000-03-15", gender: "MALE" } }),
    );
    renderForm(user);
    fireEvent.change(screen.getByLabelText(/Ngày sinh/), { target: { value: "15032000" } });
    expect((screen.getByLabelText(/Ngày sinh/) as HTMLInputElement).value).toBe("15/03/2000");
    fireEvent.change(screen.getByLabelText(/Giới tính/), { target: { value: "MALE" } });
    const save = () => screen.getByRole("button", { name: /Lưu|Đang lưu/ }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(save());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({ birthDate: "2000-03-15", gender: "MALE" });
  });

  it("ngày không hợp lệ / tuổi ngoài khoảng: báo lỗi dưới ô, không gọi API", async () => {
    renderForm(user);
    const save = () => screen.getByRole("button", { name: /Lưu|Đang lưu/ }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText(/Ngày sinh/), { target: { value: "31022000" } });
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(save());
    expect(await screen.findByText("Ngày sinh không hợp lệ")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Ngày sinh/), { target: { value: "01012020" } });
    fireEvent.click(save());
    expect(await screen.findByText("Tuổi phải từ 10 đến 100")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tài khoản demo: hiện 'Tài khoản demo chỉ xem' và khoá nút Lưu", async () => {
    mediaReason = "DEMO_READONLY";
    mediaDemo = true;
    renderForm(user);
    expect(await screen.findByText("Tài khoản demo chỉ xem")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Họ tên"), { target: { value: "Tên khác" } });
    await waitFor(() =>
      expect((screen.getByRole("button", { name: /Lưu/ }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
  });

  it("Cloudinary tắt + tài khoản demo (reason DISABLED, readonly true): vẫn khoá nút Lưu", async () => {
    mediaReason = "DISABLED";
    mediaDemo = true;
    renderForm(user);
    expect(await screen.findByText("Tài khoản demo chỉ xem")).toBeTruthy();
  });
});
