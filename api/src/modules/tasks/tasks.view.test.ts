import { describe, expect, it } from "vitest";
import { BookingStatus, TaskStatus } from "../../generated/prisma/enums";
import {
  type TaskRow,
  hidesDescriptionOf,
  toAssigneeItem,
  toBoardTaskView,
  toTaskView,
} from "./tasks.view";

const at = new Date("2026-11-24T10:00:00.000Z");
const venue = { id: 2, name: "CLB Pickleball Sao Mai", isActive: true };
const court = { id: 4, name: "Sân 2", isActive: true, venue };

const row = (over: Partial<TaskRow> = {}): TaskRow => ({
  id: 7,
  title: "Thay lưới sân 2",
  description: "Lưới rách góc trái\nMang lưới dự phòng",
  status: TaskStatus.ASSIGNED,
  version: 3,
  dueAt: at,
  completedAt: null,
  createdAt: at,
  updatedAt: at,
  createdBy: { id: 1, name: "Quản lý Demo" },
  assignee: { id: 5, name: "Trần Văn Bình", isActive: true },
  court,
  booking: null,
  ...over,
});

describe("tasks TC-002: toTaskView (design 2.3)", () => {
  it("gắn sân: đúng tập khoá, không position", () => {
    const v = toTaskView(row());
    expect(Object.keys(v).sort()).toEqual(
      [
        "assignee",
        "attachment",
        "completedAt",
        "createdAt",
        "createdBy",
        "description",
        "descriptionHidden",
        "dueAt",
        "id",
        "status",
        "title",
        "updatedAt",
        "version",
      ].sort(),
    );
    expect(v).toEqual({
      id: 7,
      title: "Thay lưới sân 2",
      description: "Lưới rách góc trái\nMang lưới dự phòng",
      descriptionHidden: false,
      status: "ASSIGNED",
      version: 3,
      dueAt: "2026-11-24T10:00:00.000Z",
      completedAt: null,
      createdAt: "2026-11-24T10:00:00.000Z",
      updatedAt: "2026-11-24T10:00:00.000Z",
      createdBy: { id: 1, name: "Quản lý Demo" },
      assignee: { id: 5, name: "Trần Văn Bình", isActive: true },
      attachment: {
        type: "COURT",
        court: { id: 4, name: "Sân 2", isActive: true },
        venue: { id: 2, name: "CLB Pickleball Sao Mai", isActive: true },
      },
    });
  });

  it("gắn đơn: booking {id, startAt, endAt, cancelled} + sân + cụm của đơn; không thông tin khách", () => {
    const booking = {
      id: 1024,
      startAt: at,
      endAt: new Date(at.getTime() + 90 * 60_000),
      status: BookingStatus.CANCELLED,
      court: { ...court, isActive: false, venue: { ...venue, isActive: false } },
      // dữ liệu thừa nếu lỡ select – không được lộ
      user: { name: "Khách", email: "k@x.vn", phone: "0901" },
      userId: 99,
    } as unknown as TaskRow["booking"];
    const v = toTaskView(row({ court: null, booking }));
    expect(v.attachment).toEqual({
      type: "BOOKING",
      booking: {
        id: 1024,
        startAt: "2026-11-24T10:00:00.000Z",
        endAt: "2026-11-24T11:30:00.000Z",
        cancelled: true,
      },
      court: { id: 4, name: "Sân 2", isActive: false },
      venue: { id: 2, name: "CLB Pickleball Sao Mai", isActive: false },
    });
    expect(JSON.stringify(v)).not.toMatch(/k@x\.vn|0901|Khách|userId/);
  });

  it("không gắn, không người làm, không hạn; người làm ngừng hoạt động", () => {
    const v = toTaskView(row({ court: null, booking: null, assignee: null, dueAt: null }));
    expect(v.attachment).toBeNull();
    expect(v.assignee).toBeNull();
    expect(v.dueAt).toBeNull();
    const inactive = toTaskView(
      row({ assignee: { id: 5, name: "B", isActive: false, email: "x@y" } as TaskRow["assignee"] }),
    );
    expect(inactive.assignee).toEqual({ id: 5, name: "B", isActive: false });
  });
});

describe("tasks TC-192, TC-194: mô tả theo người xem (M-3), thẻ bảng không mô tả (L-5)", () => {
  const demo = { isDemo: true, seedUserIds: new Set([1]) };
  const desc = row().description;

  it("người xem demo: việc không do seed tạo → description null, descriptionHidden true", () => {
    expect(hidesDescriptionOf(demo, 1)).toBe(false);
    expect(hidesDescriptionOf(demo, 2)).toBe(true);
    expect(hidesDescriptionOf({ isDemo: false, seedUserIds: new Set() }, 2)).toBe(false);
    const real = toTaskView(row({ createdBy: { id: 2, name: "Quản lý thật" } }), demo);
    expect(real).toMatchObject({ description: null, descriptionHidden: true });
    expect(JSON.stringify(real)).not.toContain("Mang");
    expect(toTaskView(row(), demo)).toMatchObject({ description: desc, descriptionHidden: false });
    // Mặc định (không truyền người xem) = không phải demo
    expect(toTaskView(row({ createdBy: { id: 2, name: "X" } })).descriptionHidden).toBe(false);
  });

  it("toBoardTaskView: không có description / descriptionHidden kể cả khi row lỡ có", () => {
    const v = toBoardTaskView(row());
    expect(v).not.toHaveProperty("description");
    expect(v).not.toHaveProperty("descriptionHidden");
    expect(JSON.stringify(v)).not.toContain("Mang");
  });
});

describe("tasks TC-068: toAssigneeItem", () => {
  it("chỉ id, name, venues {id, name}", () => {
    expect(
      toAssigneeItem({
        id: 5,
        name: "Bình",
        staffVenues: [{ venue: { id: 2, name: "Sao Mai" } }],
      }),
    ).toEqual({ id: 5, name: "Bình", venues: [{ id: 2, name: "Sao Mai" }] });
  });
});
