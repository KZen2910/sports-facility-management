// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";
import { FakeXhr } from "@/test/fake-xhr";
import { AvatarField, CoverField } from "./profile-images";

// account-tabs FE-4 (US-03, US-04): tải là áp dụng ngay, gỡ có xác nhận, khoá khi chưa bật / demo,
// câu lỗi theo mã + loại ảnh. XHR giả, không gọi Cloudinary.

const push = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

const user: CurrentUser = {
  id: 4,
  name: "Lê Quản Lý",
  email: "q@x.vn",
  phone: null,
  role: "ADMIN",
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
};
const IMG = "https://res.cloudinary.com/democloud/image/upload/v1/a.webp";
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let statusBody: unknown;
const deleteMock = vi.fn<(url: string) => Response>();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "democloud");
  statusBody = { uploadEnabled: true, reason: null, readonly: false, coverAllowed: true };
  FakeXhr.all = [];
  push.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  deleteMock.mockReset();
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() }),
  );
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "DELETE") return deleteMock(String(input));
    return json(200, { data: statusBody });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function setup(node: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  return client;
}
const pick = async (label: RegExp) => {
  const input = (await screen.findByLabelText(label)) as HTMLInputElement;
  const file = new File(["x"], "me.jpg", { type: "image/jpeg" });
  fireEvent.change(input, { target: { files: [file] } });
};

describe("AvatarField", () => {
  it("chưa có ảnh: hiện chữ cái đầu và nút 'Tải ảnh lên'; mô tả giới hạn", async () => {
    setup(<AvatarField user={user} />);
    expect(await screen.findByRole("button", { name: "Tải ảnh lên" })).toBeTruthy();
    expect(screen.getByText("L")).toBeTruthy();
    expect(screen.getByText(/tối đa 5 MB, tối thiểu 256×256 px/)).toBeTruthy();
  });

  it("chọn ảnh: POST /api/me/media/avatar, có thanh tiến độ, xong thì áp dụng ngay vào ['me']", async () => {
    const client = setup(<AvatarField user={user} />);
    await pick(/Tải ảnh lên/);
    expect(FakeXhr.all[0]?.url).toBe("/api/me/media/avatar");
    FakeXhr.all[0]?.progress(50, 100);
    const bar = await screen.findByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByRole("button", { name: "Huỷ" })).toBeTruthy();

    const updated = { ...user, avatarUrl: IMG };
    FakeXhr.all[0]?.respond(200, { data: updated });
    await waitFor(() => expect(client.getQueryData(ME_QUERY_KEY)).toEqual(updated));
    expect(screen.queryByRole("progressbar")).toBeNull();
    // Áp dụng ngay: nút đổi thành "Đổi ảnh đại diện" (dù prop `user` từ server vẫn là bản cũ)
    expect(await screen.findByRole("button", { name: "Đổi ảnh đại diện" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xoá ảnh đại diện" })).toBeTruthy();
  });

  it("a11y: chỉ một nút tên 'Tải ảnh lên'; input file ẩn khỏi cây truy cập", async () => {
    setup(<AvatarField user={user} />);
    expect(await screen.findAllByRole("button", { name: "Tải ảnh lên" })).toHaveLength(1);
    const input = screen.getByLabelText(/Tải ảnh lên/, { selector: "input" });
    expect(input.getAttribute("aria-hidden")).toBe("true");
    expect(input.getAttribute("tabindex")).toBe("-1");
  });

  it("ảnh quá nhỏ: câu theo loại ảnh (256×256), không có nút thử lại", async () => {
    setup(<AvatarField user={user} />);
    await pick(/Tải ảnh lên/);
    FakeXhr.all[0]?.respond(422, { error: { code: "MEDIA_DIMENSIONS_TOO_SMALL", message: "x" } });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Ảnh quá nhỏ (tối thiểu 256×256 px)",
    );
  });

  it("phiên hết hạn khi tải: chuyển /login?next=/account/profile", async () => {
    setup(<AvatarField user={user} />);
    await pick(/Tải ảnh lên/);
    FakeXhr.all[0]?.respond(401, { error: { code: "SESSION_EXPIRED", message: "x" } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fprofile"));
  });

  it("gỡ ảnh: hộp xác nhận, DELETE, ghi người dùng mới vào ['me']", async () => {
    const withAvatar = { ...user, avatarUrl: IMG };
    deleteMock.mockReturnValue(json(200, { data: user }));
    const client = setup(<AvatarField user={withAvatar} />);
    fireEvent.click(await screen.findByRole("button", { name: "Xoá ảnh đại diện" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(deleteMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Xoá ảnh" }));
    await waitFor(() => expect(client.getQueryData(ME_QUERY_KEY)).toEqual(user));
    expect(deleteMock.mock.calls[0]?.[0]).toContain("/api/me/media/avatar");
    expect(toastSuccess).toHaveBeenCalledWith("Đã gỡ ảnh");
  });

  it("tài khoản demo: khoá, hiện 'Tài khoản demo chỉ xem', không có nút tải", async () => {
    statusBody = {
      uploadEnabled: false,
      reason: "DEMO_READONLY",
      readonly: true,
      coverAllowed: true,
    };
    setup(<AvatarField user={user} />);
    expect(await screen.findByText("Tài khoản demo chỉ xem")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tải ảnh lên" })).toBeNull();
  });

  it("Cloudinary tắt + tài khoản demo: hiện câu demo, không có nút tải", async () => {
    statusBody = { uploadEnabled: false, reason: "DISABLED", readonly: true, coverAllowed: true };
    setup(<AvatarField user={user} />);
    expect(await screen.findByText("Tài khoản demo chỉ xem")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tải ảnh lên" })).toBeNull();
  });

  it("chưa bật tải ảnh: hiện câu theo reason DISABLED", async () => {
    statusBody = { uploadEnabled: false, reason: "DISABLED", readonly: false, coverAllowed: true };
    setup(<AvatarField user={user} />);
    expect(await screen.findByText("Chức năng tải ảnh chưa được bật")).toBeTruthy();
  });
});

describe("CoverField", () => {
  it("tải tới /api/me/media/cover, mô tả 1200×400, ảnh bìa hiện alt theo tên", async () => {
    setup(<CoverField user={{ ...user, coverUrl: IMG }} />);
    expect(screen.getByRole("img", { name: "Ảnh bìa của Lê Quản Lý" })).toBeTruthy();
    await pick(/Đổi ảnh bìa/);
    expect(FakeXhr.all[0]?.url).toBe("/api/me/media/cover");
    FakeXhr.all[0]?.respond(422, { error: { code: "MEDIA_DIMENSIONS_TOO_SMALL", message: "x" } });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Ảnh quá nhỏ (tối thiểu 1200×400 px)",
    );
  });

  it("lỗi kiểm tra trạng thái: báo + Thử lại", async () => {
    vi.stubGlobal("fetch", async () =>
      json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }),
    );
    setup(<CoverField user={user} />);
    expect(await screen.findByText("Không kiểm tra được chức năng tải ảnh")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });
});
