// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import {
  adminWriteOutcome,
  loginHref,
  readErrorMessage,
  staffWriteOutcome,
  type TaskErrorOutcome,
} from "./errors";

// tasks TC-155 (bắt buộc): câu tiếng Việt theo bảng 2.14; Nhân viên 404 / 409 cùng một câu; không lộ
// mã HTTP / tên mã; 401 → /login?next=<URL hiện tại>.

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "câu gốc của API", details);

const assertClean = (outcome: TaskErrorOutcome) => {
  if (!("message" in outcome)) return;
  // "500 công việc" là giới hạn nghiệp vụ, không phải mã HTTP
  expect(outcome.message).not.toMatch(/\b[1-5]\d\d\b(?! công việc)/);
  expect(outcome.message).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
  expect(outcome.message).not.toBe("câu gốc của API");
};

const SAVE = "Không lưu được thay đổi, vui lòng thử lại";

describe("TC-155 Quản lý", () => {
  it.each([
    [403, "DEMO_ACCOUNT_READONLY", "Tài khoản demo không được thực hiện thao tác này"],
    [422, "TASK_ASSIGNEE_INVALID", "Nhân viên không hợp lệ hoặc không làm ở cụm sân này"],
    [422, "TASK_ASSIGNEE_REQUIRED", "Chọn người làm trước khi chuyển việc"],
    [422, "TASK_COURT_NOT_FOUND", "Không tìm thấy sân"],
    [422, "TASK_COURT_INACTIVE", "Sân đang ngừng hoạt động"],
    [422, "TASK_BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân"],
    [422, "TASK_BOOKING_CANCELLED", "Đơn đã bị huỷ, không gắn được"],
    [422, "TASK_LIMIT_REACHED", "Đã đạt giới hạn 500 công việc chưa xong"],
    [422, "TASK_TRANSITION_INVALID", "Không thể chuyển công việc sang trạng thái này"],
    [429, "TOO_MANY_REQUESTS", "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"],
    [503, "SERVER_BUSY", SAVE],
    [500, "INTERNAL_ERROR", SAVE],
    [502, INVALID_RESPONSE, SAVE],
    [0, NETWORK_ERROR, SAVE],
    [418, "MA_LA", SAVE],
    [400, "BAD_REQUEST", SAVE],
  ])("%i %s → inline", (status, code, message) => {
    const outcome = adminWriteOutcome(err(status, code));
    expect(outcome).toEqual({ kind: "inline", message });
    assertClean(outcome);
  });

  it("lỗi không phải ApiError → câu chung", () => {
    expect(adminWriteOutcome(new TypeError("x"))).toEqual({ kind: "inline", message: SAVE });
  });

  it("400 có details → câu của API", () => {
    const outcome = adminWriteOutcome(
      err(400, "BAD_REQUEST", [{ field: "assigneeId", message: "Dùng ô Người làm để đổi người" }]),
    );
    expect(outcome).toEqual({ kind: "inline", message: "Dùng ô Người làm để đổi người" });
  });

  it("404 / 409 → stale, câu bảng 2.14", () => {
    expect(adminWriteOutcome(err(404, "TASK_NOT_FOUND"))).toEqual({
      kind: "stale",
      message: "Công việc không còn tồn tại. Bảng đã được tải lại.",
    });
    expect(adminWriteOutcome(err(409, "TASK_CHANGED"))).toEqual({
      kind: "stale",
      message: "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.",
    });
  });

  it("401 → login, 403 vai trò → forbidden", () => {
    expect(adminWriteOutcome(err(401, "UNAUTHORIZED"))).toEqual({ kind: "login" });
    expect(adminWriteOutcome(err(401, "SESSION_EXPIRED"))).toEqual({ kind: "login" });
    expect(adminWriteOutcome(err(403, "FORBIDDEN"))).toEqual({ kind: "forbidden" });
  });

  it("đọc bảng: câu chung, không mã", () => {
    expect(readErrorMessage(err(500, "INTERNAL_ERROR"))).toBe(
      "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
    );
  });
});

describe("TC-155 Nhân viên", () => {
  it.each([
    [404, "TASK_NOT_FOUND"],
    [409, "TASK_CHANGED"],
  ])("%i %s → cùng một câu", (status, code) => {
    expect(staffWriteOutcome(err(status, code))).toEqual({
      kind: "stale",
      message: "Công việc đã thay đổi hoặc không còn giao cho bạn",
    });
  });

  it("422 giới hạn 500 khi Hoàn tác → câu chung (Q-QA-04); nhảy bước → câu riêng", () => {
    expect(staffWriteOutcome(err(422, "TASK_LIMIT_REACHED"))).toEqual({
      kind: "inline",
      message: SAVE,
    });
    expect(staffWriteOutcome(err(422, "TASK_TRANSITION_INVALID"))).toEqual({
      kind: "inline",
      message: "Không thể chuyển công việc sang trạng thái này",
    });
    expect(staffWriteOutcome(err(0, NETWORK_ERROR))).toEqual({ kind: "inline", message: SAVE });
    expect(staffWriteOutcome(err(401, "UNAUTHORIZED"))).toEqual({ kind: "login" });
  });
});

describe("loginHref", () => {
  it("giữ đường dẫn và bộ lọc", () => {
    window.history.replaceState(null, "", "/admin/tasks?due=overdue&taskId=7");
    expect(loginHref()).toBe(
      `/login?next=${encodeURIComponent("/admin/tasks?due=overdue&taskId=7")}`,
    );
  });
});
