import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, type TaskStatus } from "../../generated/prisma/enums";
import { type DemoViewer, NOT_DEMO } from "../../lib/demoViewer";

// Dạng dữ liệu TaskView (design tasks 2.3). Hàm THUẦN + select Prisma dùng chung.
// KHÔNG có: position (thứ tự = thứ tự trong mảng), tên / SĐT / email / userId của khách đơn gắn kèm
// (BR-05), email / SĐT người làm, người tạo. Nhãn "Quá hạn", "Đơn đã huỷ", "Sân ngừng hoạt động",
// "Ngừng hoạt động" do web suy ra từ các trường dưới đây.

const venueSelect = { select: { id: true, name: true, isActive: true } } as const;
const courtSelect = {
  select: { id: true, name: true, isActive: true, venue: venueSelect },
} as const;

// Thẻ trên bảng (GET /api/admin/tasks, review bảo mật L-5): KHÔNG có mô tả – mô tả chỉ đọc ở
// GET /:id, response tạo / sửa và Việc của tôi.
export const boardTaskSelect = {
  id: true,
  title: true,
  status: true,
  version: true,
  dueAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true, isActive: true } },
  court: courtSelect,
  booking: {
    select: { id: true, startAt: true, endAt: true, status: true, court: courtSelect },
  },
} as const satisfies Prisma.TaskSelect;

export const taskSelect = {
  ...boardTaskSelect,
  description: true,
} as const satisfies Prisma.TaskSelect;

export type BoardTaskRow = Prisma.TaskGetPayload<{ select: typeof boardTaskSelect }>;
export type TaskRow = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

type Ref = { id: number; name: string; isActive: boolean };
type CourtRow = { id: number; name: string; isActive: boolean; venue: Ref };

export type TaskAttachment =
  | { type: "COURT"; court: Ref; venue: Ref }
  | {
      type: "BOOKING";
      booking: { id: number; startAt: string; endAt: string; cancelled: boolean };
      court: Ref;
      venue: Ref;
    };

// Thẻ trên bảng: như TaskView nhưng không có `description` / `descriptionHidden` (L-5)
export type BoardTaskView = {
  id: number;
  title: string;
  status: TaskStatus;
  version: number;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: number; name: string };
  assignee: Ref | null;
  attachment: TaskAttachment | null;
};

// Một việc đầy đủ (GET /:id, response ghi, Việc của tôi). `descriptionHidden: true` khi người xem là
// tài khoản demo và việc không do tài khoản seed tạo → `description: null` (review bảo mật M-3).
export type TaskView = BoardTaskView & {
  description: string | null;
  descriptionHidden: boolean;
};

const ref = (r: Ref): Ref => ({ id: r.id, name: r.name, isActive: r.isActive });
const courtAndVenue = (c: CourtRow) => ({ court: ref(c), venue: ref(c.venue) });
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export const toAttachment = (row: Pick<TaskRow, "court" | "booking">): TaskAttachment | null => {
  if (row.booking) {
    return {
      type: "BOOKING",
      booking: {
        id: row.booking.id,
        startAt: row.booking.startAt.toISOString(),
        endAt: row.booking.endAt.toISOString(),
        cancelled: row.booking.status === BookingStatus.CANCELLED,
      },
      ...courtAndVenue(row.booking.court),
    };
  }
  if (row.court) return { type: "COURT", ...courtAndVenue(row.court) };
  return null;
};

export const toBoardTaskView = (row: BoardTaskRow): BoardTaskView => ({
  id: row.id,
  title: row.title,
  status: row.status,
  version: row.version,
  dueAt: iso(row.dueAt),
  completedAt: iso(row.completedAt),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  createdBy: { id: row.createdBy.id, name: row.createdBy.name },
  assignee: row.assignee ? ref(row.assignee) : null,
  attachment: toAttachment(row),
});

// Người xem demo chỉ thấy mô tả của việc do tài khoản seed tạo (M-3) – mô tả do Quản lý thật viết có
// thể chứa thông tin nội bộ. Chế độ demo tắt / người xem không phải demo → luôn thấy.
export const hidesDescriptionOf = (viewer: DemoViewer, createdById: number): boolean =>
  viewer.isDemo && !viewer.seedUserIds.has(createdById);

export const toTaskView = (row: TaskRow, viewer: DemoViewer = NOT_DEMO): TaskView => {
  const hidden = hidesDescriptionOf(viewer, row.createdBy.id);
  return {
    ...toBoardTaskView(row),
    description: hidden ? null : row.description,
    descriptionHidden: hidden,
  };
};

// Danh sách người làm (2.5): không email / SĐT
export const assigneeSelect = {
  id: true,
  name: true,
  staffVenues: {
    select: { venue: { select: { id: true, name: true } } },
    orderBy: [{ venue: { name: "asc" } }, { venueId: "asc" }],
  },
} as const satisfies Prisma.UserSelect;

export type AssigneeRow = Prisma.UserGetPayload<{ select: typeof assigneeSelect }>;
export type AssigneeItem = {
  id: number;
  name: string;
  venues: Array<{ id: number; name: string }>;
};

export const toAssigneeItem = (row: AssigneeRow): AssigneeItem => ({
  id: row.id,
  name: row.name,
  venues: row.staffVenues.map((sv) => ({ id: sv.venue.id, name: sv.venue.name })),
});
