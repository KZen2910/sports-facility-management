import { describe, expect, it } from "vitest";
import { TaskStatus } from "../src/generated/prisma/enums";
import { floorTo15, taskSeedRows } from "./seedTasks";

const refs = {
  adminId: 1,
  staffId: 2,
  staff2Id: 5,
  anhDuongFootball2: 10,
  saoMai1: 20,
  saoMai2: 21,
  binhMinh1: 30,
  binhMinh2: 31,
  khach2BookingId: 99,
};

describe("tasks seed (design 6.1, BR-16)", () => {
  const now = new Date("2026-11-24T02:07:31.000Z");
  const rows = taskSeedRows(now, refs);
  const byTitle = (t: string) => rows.find((r) => r.title === t)!;

  it("11 việc do admin@ tạo (bảng design 6.1): Mới 3, Đã giao 3, Đang làm 2, Xong 3; vị trí bội 1024", () => {
    expect(rows).toHaveLength(11);
    const count = (s: TaskStatus) => rows.filter((r) => r.status === s).length;
    expect([count("NEW"), count("ASSIGNED"), count("IN_PROGRESS"), count("DONE")]).toEqual([
      3, 3, 2, 3,
    ]);
    for (const r of rows) {
      expect(r.createdById).toBe(1);
      expect((r.position ?? 0) % 1024).toBe(0);
    }
  });

  it("bất biến NEW ⇔ không người làm, DONE ⇔ completed_at; không gắn cả sân lẫn đơn", () => {
    for (const r of rows) {
      expect(r.status === TaskStatus.NEW).toBe((r.assigneeId ?? null) === null);
      expect(r.status === TaskStatus.DONE).toBe((r.completedAt ?? null) !== null);
      expect(r.courtId != null && r.bookingId != null).toBe(false);
    }
  });

  it("quá hạn, sắp đến hạn (≤ 2 giờ), hạn bước 15 phút, gắn đơn khach2, Xong −10 ngày", () => {
    const overdue = byTitle("Thay lưới sân 2");
    expect((overdue.dueAt as Date).getTime()).toBeLessThan(now.getTime());
    const soon = (byTitle("Dọn Sân 1 sau ca tối").dueAt as Date).getTime();
    expect(soon).toBeGreaterThanOrEqual(now.getTime());
    expect(soon).toBeLessThanOrEqual(now.getTime() + 2 * 3_600_000);
    for (const r of rows) {
      if (r.dueAt) expect((r.dueAt as Date).getTime() % (15 * 60_000)).toBe(0);
    }
    expect(byTitle("Chuẩn bị bóng cho đơn của khach2").bookingId).toBe(99);
    expect(byTitle("Thay khăn lưới").completedAt).toEqual(new Date("2026-11-14T02:07:31.000Z"));
    expect(byTitle("Kiểm tra đèn nhà thi đấu").assigneeId).toBe(5);
    expect(floorTo15(now)).toEqual(new Date("2026-11-24T02:00:00.000Z"));
  });
});
