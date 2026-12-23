import { describe, expect, it } from "vitest";
import { type TaskSnapshot, taskChangeOf } from "./tasks.notify";

// notification-center TC-1796 (hàm thuần, không DB): bảng 2.7.

const due = new Date("2026-12-26T10:00:00.000Z");
const after = (over: Partial<TaskSnapshot> = {}) => ({
  id: 7,
  assigneeId: 20,
  title: "Thay lưới",
  dueAt: due,
  ...over,
});
const before = (over: Partial<TaskSnapshot> = {}): TaskSnapshot => ({
  assigneeId: 20,
  title: "Thay lưới",
  dueAt: due,
  ...over,
});
const ADMIN = 1;

describe("TC-1796 – taskChangeOf", () => {
  it("tạo mới có người làm → TASK_ASSIGNED; không người làm → không tạo", () => {
    expect(taskChangeOf(null, after(), ADMIN)).toEqual({
      type: "TASK_ASSIGNED",
      taskId: 7,
      recipientId: 20,
      title: "Thay lưới",
      dueAt: due,
    });
    expect(taskChangeOf(null, after({ assigneeId: null }), ADMIN)).toBeNull();
  });

  it("đổi người làm → người làm mới nhận TASK_ASSIGNED (người cũ không nhận gì)", () => {
    const change = taskChangeOf(before({ assigneeId: 21 }), after(), ADMIN);
    expect(change?.type).toBe("TASK_ASSIGNED");
    expect(change?.recipientId).toBe(20);
  });

  it("từ không người làm sang có người làm → TASK_ASSIGNED; bỏ người làm → không tạo", () => {
    expect(taskChangeOf(before({ assigneeId: null }), after(), ADMIN)?.type).toBe("TASK_ASSIGNED");
    expect(taskChangeOf(before(), after({ assigneeId: null }), ADMIN)).toBeNull();
  });

  it("cùng người làm: đổi tiêu đề, đổi hạn, đổi cả hai → TASK_UPDATED", () => {
    expect(taskChangeOf(before({ title: "Cũ" }), after(), ADMIN)?.type).toBe("TASK_UPDATED");
    expect(taskChangeOf(before({ dueAt: null }), after(), ADMIN)?.type).toBe("TASK_UPDATED");
    expect(
      taskChangeOf(before({ title: "Cũ", dueAt: new Date(due.getTime() + 1) }), after(), ADMIN)
        ?.type,
    ).toBe("TASK_UPDATED");
    expect(taskChangeOf(before({ dueAt: due }), after({ dueAt: null }), ADMIN)?.type).toBe(
      "TASK_UPDATED",
    );
  });

  it("không đổi gì đáng kể (cùng người, cùng tiêu đề, cùng hạn theo thời điểm) → không tạo", () => {
    expect(taskChangeOf(before(), after({ dueAt: new Date(due.getTime()) }), ADMIN)).toBeNull();
    expect(taskChangeOf(before({ dueAt: null }), after({ dueAt: null }), ADMIN)).toBeNull();
  });

  it("người làm mới là chính người thao tác → không tạo (BR-02)", () => {
    expect(taskChangeOf(null, after({ assigneeId: ADMIN }), ADMIN)).toBeNull();
    expect(
      taskChangeOf(before({ title: "Cũ", assigneeId: ADMIN }), after({ assigneeId: ADMIN }), ADMIN),
    ).toBeNull();
  });
});
