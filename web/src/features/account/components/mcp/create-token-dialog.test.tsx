// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/roles";
import { CreateTokenDialog } from "./create-token-dialog";
import { apiError, fakeSecret, json, renderWithClient, tokenView } from "./mcp-test-utils";

// mcp-server FE-5: TC-169, TC-170, TC-171, TC-176.

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/account/ai",
  useRouter: () => ({ push }),
}));

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(role: Role = "CUSTOMER") {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  renderWithClient(<CreateTokenDialog role={role} onCreated={onCreated} onClose={onClose} />);
  return { onCreated, onClose };
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Tạo" }));
const typeName = (value: string) =>
  fireEvent.change(screen.getByLabelText("Tên token"), { target: { value } });

describe("CreateTokenDialog", () => {
  it("TC-169: tên trống hoặc 51 ký tự báo lỗi, không gọi POST; mặc định Chỉ đọc + 30 ngày", async () => {
    setup();
    expect((screen.getByLabelText(/Chỉ đọc/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/30 ngày/) as HTMLInputElement).checked).toBe(true);
    submit();
    expect(await screen.findByText("Hãy nhập tên token")).toBeTruthy();
    typeName("a".repeat(51));
    submit();
    expect(await screen.findByText("Tên token từ 1 đến 50 ký tự")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("TC-170: Khách không thấy Đọc và ghi; Nhân viên và Quản lý thấy kèm giải thích", () => {
    const { unmount } = renderWithClient(
      <CreateTokenDialog role="CUSTOMER" onCreated={vi.fn()} onClose={vi.fn()} />,
    );
    expect(screen.queryByLabelText(/Đọc và ghi/)).toBeNull();
    unmount();
    cleanup();
    for (const role of ["STAFF", "ADMIN"] as const) {
      const view = renderWithClient(
        <CreateTokenDialog role={role} onCreated={vi.fn()} onClose={vi.fn()} />,
      );
      expect(screen.getByLabelText(/Đọc và ghi/)).toBeTruthy();
      expect(
        screen.getByText("Đọc và ghi cho phép ứng dụng AI tạo / cập nhật công việc."),
      ).toBeTruthy();
      view.unmount();
      cleanup();
    }
  });

  it("TC-171: POST đúng body, bấm đúp chỉ 1 POST, trả secret cho nơi gọi", async () => {
    const secret = fakeSecret();
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(json(201, { data: { token: tokenView(), secret } })), 20),
        ),
    );
    const { onCreated } = setup();
    typeName("  Laptop công ty ");
    submit();
    fireEvent.click(screen.getByRole("button", { name: /Đang tạo|Tạo/ }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(secret, expect.anything()));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "Laptop công ty",
      scope: "READ",
      expiresInDays: 30,
    });
  });

  it.each([
    [
      422,
      "MCP_TOKEN_LIMIT",
      "Bạn đã có tối đa 5 token. Hãy thu hồi token không dùng trước khi tạo mới",
    ],
    [
      403,
      "DEMO_ACCOUNT_READONLY",
      "Tài khoản demo không tạo được token. Hãy chạy dự án trên máy theo README để thử MCP",
    ],
    [503, "MCP_DISABLED", "Kết nối ứng dụng AI đang tạm tắt"],
    [429, "TOO_MANY_REQUESTS", "Bạn thao tác quá nhiều lần, vui lòng thử lại sau"],
  ])("TC-176: %i %s hiện câu tiếng Việt, không mở hộp token", async (status, code, message) => {
    fetchMock.mockResolvedValue(apiError(status, code));
    const { onCreated } = setup();
    typeName("Máy A");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("TC-176: lỗi mạng hiện câu tiếng Việt", async () => {
    fetchMock.mockRejectedValue(new TypeError("failed"));
    setup();
    typeName("Máy A");
    submit();
    expect((await screen.findByRole("alert")).textContent).toContain("Không kết nối được");
  });

  it("400 theo trường: câu của API hiện dưới ô Tên token, không có khối báo chung", async () => {
    fetchMock.mockResolvedValue(
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "Dữ liệu không hợp lệ",
          details: [{ field: "name", message: "Tên token từ 1 đến 50 ký tự" }],
        },
      }),
    );
    setup();
    typeName("Máy A");
    submit();
    expect(await screen.findByText("Tên token từ 1 đến 50 ký tự")).toBeTruthy();
    expect(screen.queryByRole("alert")?.textContent).not.toBe("Dữ liệu không hợp lệ");
  });

  it("400 có trường lạ: hiện câu chung", async () => {
    fetchMock.mockResolvedValue(
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "Dữ liệu không hợp lệ",
          details: [{ field: "khac", message: "x" }],
        },
      }),
    );
    setup();
    typeName("Máy A");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại",
    );
  });

  it.each(["UNAUTHORIZED", "SESSION_EXPIRED"])(
    "%s: chuyển /login?next=<tab đang mở>",
    async (code) => {
      fetchMock.mockResolvedValue(apiError(401, code));
      setup();
      typeName("Máy A");
      submit();
      await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fai"));
    },
  );
});
