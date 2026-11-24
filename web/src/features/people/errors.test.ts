// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import { actionErrorOutcome, loginHref, readErrorMessage } from "./errors";

// people TC-131 (bắt buộc): câu tiếng Việt theo error.code, không lộ mã HTTP / tên mã; hành động
// đúng cho từng nhóm lỗi.

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "câu gốc của API", details);

const assertClean = (message: string) => {
  expect(message).not.toMatch(/\b[1-5]\d\d\b/);
  expect(message).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
};

describe("TC-131 actionErrorOutcome", () => {
  it.each([
    [409, "EMAIL_TAKEN", "Email này đã được sử dụng"],
    [404, "VENUE_NOT_FOUND", "Không tìm thấy cụm sân"],
    [422, "VENUE_INACTIVE", "Cụm sân đã ngừng hoạt động, không gán thêm được"],
    [403, "DEMO_ACCOUNT_READONLY", "Tài khoản demo không được thực hiện thao tác này"],
    [429, "TOO_MANY_REQUESTS", "Bạn thao tác quá nhanh, vui lòng thử lại sau"],
    [503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"],
    [500, "INTERNAL_ERROR", "Máy chủ đang gặp sự cố, vui lòng thử lại sau"],
    [502, INVALID_RESPONSE, "Máy chủ đang gặp sự cố, vui lòng thử lại sau"],
    [0, NETWORK_ERROR, "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại"],
    [418, "MA_LA", "Đã có lỗi xảy ra, vui lòng thử lại"],
    [400, "BAD_REQUEST", "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại"],
  ])("%i %s → giữ hộp mở, câu đúng", (status, code, message) => {
    const outcome = actionErrorOutcome(err(status, code));
    expect(outcome).toEqual({ kind: "inline", message });
    assertClean(message);
  });

  it("400 có details → câu của trường đầu tiên", () => {
    const outcome = actionErrorOutcome(
      err(400, "BAD_REQUEST", [{ field: "reason", message: "Lý do huỷ cần từ 5 đến 300 ký tự" }]),
    );
    expect(outcome).toEqual({ kind: "inline", message: "Lý do huỷ cần từ 5 đến 300 ký tự" });
  });

  it.each([
    [404, "STAFF_NOT_FOUND", "Không tìm thấy nhân viên"],
    [404, "CUSTOMER_NOT_FOUND", "Không tìm thấy khách hàng"],
    [409, "ACCOUNT_STATUS_CHANGED", "Trạng thái tài khoản đã thay đổi, vui lòng tải lại"],
  ])("%i %s → đóng hộp, toast, tải lại", (status, code, message) => {
    expect(actionErrorOutcome(err(status, code))).toEqual({ kind: "stale", message });
  });

  it("401 SESSION_EXPIRED / UNAUTHORIZED → đăng nhập lại; 403 FORBIDDEN → refresh", () => {
    expect(actionErrorOutcome(err(401, "SESSION_EXPIRED"))).toEqual({ kind: "login" });
    expect(actionErrorOutcome(err(401, "UNAUTHORIZED"))).toEqual({ kind: "login" });
    expect(actionErrorOutcome(err(403, "FORBIDDEN"))).toEqual({ kind: "forbidden" });
  });

  it("lỗi không phải ApiError → câu chung", () => {
    expect(actionErrorOutcome(new Error("x"))).toEqual({
      kind: "inline",
      message: "Chưa lưu được thay đổi, vui lòng thử lại",
    });
  });
});

describe("TC-131 readErrorMessage", () => {
  it("400 details → câu theo trường; mạng / 5xx / mã lạ → câu chung", () => {
    expect(
      readErrorMessage(err(400, "BAD_REQUEST", [{ field: "q", message: "Nhập ít nhất 2 ký tự" }])),
    ).toBe("Nhập ít nhất 2 ký tự");
    expect(readErrorMessage(err(0, NETWORK_ERROR))).toBe(
      "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại",
    );
    expect(readErrorMessage(err(500, "INTERNAL_ERROR"))).toBe(
      "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
    );
    expect(readErrorMessage(err(404, "CUSTOMER_NOT_FOUND"))).toBe("Không tìm thấy khách hàng");
    expect(readErrorMessage(err(403, "FORBIDDEN"))).toBe("Bạn không có quyền xem trang này");
    expect(readErrorMessage(new Error("x"))).toBe("Đã có lỗi xảy ra, vui lòng thử lại");
  });
});

describe("loginHref", () => {
  it("giữ đường dẫn, bộ lọc và customerId", () => {
    window.history.replaceState(null, "", "/admin/customers?status=INACTIVE&customerId=12");
    expect(loginHref()).toBe(
      `/login?next=${encodeURIComponent("/admin/customers?status=INACTIVE&customerId=12")}`,
    );
  });
});
