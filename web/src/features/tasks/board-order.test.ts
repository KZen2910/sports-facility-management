import { describe, expect, it } from "vitest";
import {
  applyMove,
  columnDragId,
  computeDrop,
  currentAfterId,
  moveDownAfterId,
  moveTaskLocal,
  moveUpAfterId,
  replaceTask,
} from "./board-order";
import { board, sampleTasks, task } from "./fixtures";

// tasks FE-3 board-order: kéo thả (onDragOver → computeDrop), lạc quan (applyMove), menu Lên / Xuống.

const ids = (list: { id: number }[]) => list.map((t) => t.id);

describe("moveTaskLocal + computeDrop", () => {
  const b = board(sampleTasks());

  it("cùng cột: đổi chỗ; afterId = thẻ ngay trên", () => {
    const next = moveTaskLocal(b.columns, 9, 7);
    expect(ids(next.ASSIGNED)).toEqual([9, 7, 8]);
    expect(computeDrop(next, 9)).toEqual({ status: "ASSIGNED", afterId: null });
    expect(computeDrop(next, 7)).toEqual({ status: "ASSIGNED", afterId: 9 });
  });

  it("sang cột khác qua thẻ: chèn trước thẻ đó, đổi status", () => {
    const next = moveTaskLocal(b.columns, 7, 12);
    expect(ids(next.ASSIGNED)).toEqual([8, 9]);
    expect(ids(next.IN_PROGRESS)).toEqual([7, 12]);
    expect(next.IN_PROGRESS[0].status).toBe("IN_PROGRESS");
    expect(computeDrop(next, 7)).toEqual({ status: "IN_PROGRESS", afterId: null });
  });

  it("thả vào vùng trống cột: cuối cột; cùng cột → không đổi", () => {
    const next = moveTaskLocal(b.columns, 7, columnDragId("IN_PROGRESS"));
    expect(ids(next.IN_PROGRESS)).toEqual([12, 7]);
    expect(computeDrop(next, 7)).toEqual({ status: "IN_PROGRESS", afterId: 12 });
    expect(moveTaskLocal(b.columns, 7, columnDragId("ASSIGNED"))).toBe(b.columns);
    expect(moveTaskLocal(b.columns, 7, 7)).toBe(b.columns);
  });

  it("vào Xong: luôn đầu cột (afterId null) dù vị trí cục bộ ở giữa", () => {
    const next = moveTaskLocal(b.columns, 7, columnDragId("DONE"));
    expect(ids(next.DONE)).toEqual([20, 7]);
    expect(computeDrop(next, 7)).toEqual({ status: "DONE", afterId: null });
  });

  it("currentAfterId", () => {
    expect(currentAfterId(b.columns, 7)).toBe(null);
    expect(currentAfterId(b.columns, 9)).toBe(8);
  });
});

describe("menu Lên / Xuống", () => {
  const b = board(sampleTasks());
  it("đầu / giữa / cuối cột, cột Xong", () => {
    expect(moveUpAfterId(b.columns, 7)).toBeUndefined();
    expect(moveUpAfterId(b.columns, 8)).toBe(null);
    expect(moveUpAfterId(b.columns, 9)).toBe(7);
    expect(moveDownAfterId(b.columns, 7)).toBe(8);
    expect(moveDownAfterId(b.columns, 9)).toBeUndefined();
    expect(moveUpAfterId(b.columns, 20)).toBeUndefined();
    expect(moveDownAfterId(b.columns, 20)).toBeUndefined();
  });

  it("Xuống dưới bằng applyMove: thẻ xuống đúng 1 bậc", () => {
    const next = applyMove(b, 7, { status: "ASSIGNED", afterId: 8 });
    expect(ids(next.columns.ASSIGNED)).toEqual([8, 7, 9]);
  });
});

describe("applyMove (lạc quan)", () => {
  const b = board(sampleTasks());

  it("khác cột: đặt sau afterId, cập nhật counts", () => {
    const next = applyMove(b, 7, { status: "IN_PROGRESS", afterId: 12 });
    expect(ids(next.columns.IN_PROGRESS)).toEqual([12, 7]);
    expect(next.counts).toMatchObject({ ASSIGNED: 2, IN_PROGRESS: 2 });
    expect(b.columns.ASSIGNED).toHaveLength(3); // không sửa dữ liệu cũ
  });

  it("afterId không ở cột đích → đầu cột (TL-13); Xong luôn đầu", () => {
    expect(
      ids(applyMove(b, 7, { status: "IN_PROGRESS", afterId: 999 }).columns.IN_PROGRESS),
    ).toEqual([7, 12]);
    expect(ids(applyMove(b, 7, { status: "DONE", afterId: 20 }).columns.DONE)).toEqual([7, 20]);
  });

  it("về Mới bỏ người làm; rời Mới gán người được chọn", () => {
    expect(applyMove(b, 7, { status: "NEW", afterId: null }).columns.NEW[0].assignee).toBe(null);
    const assignee = { id: 6, name: "Phạm Minh Đức", isActive: true };
    const next = applyMove(b, 1, { status: "ASSIGNED", afterId: null, assignee });
    expect(next.columns.ASSIGNED[0]).toMatchObject({ id: 1, status: "ASSIGNED", assignee });
  });

  it("replaceTask giữ chỗ", () => {
    const next = replaceTask(b, task({ id: 8, title: "Dọn Sân 1", version: 9 }));
    expect(next.columns.ASSIGNED[1].version).toBe(9);
    expect(replaceTask(b, task({ id: 999 }))).toBe(b);
  });
});
