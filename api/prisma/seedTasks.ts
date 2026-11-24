import type { Prisma } from "../src/generated/prisma/client";
import { TaskStatus } from "../src/generated/prisma/enums";

// Công việc mẫu trên bảng Kanban (design tasks 6.1, BR-16). Hàm THUẦN để test không cần DB
// (seedTasks.test.ts): giờ tính theo lúc chạy seed, hạn theo bước 15 phút, vị trí bội 1024, giữ bất
// biến NEW ⇔ không người làm, DONE ⇔ có completed_at. seed.ts xoá mọi việc do tài khoản seed tạo
// TRƯỚC khi làm mới đơn mẫu rồi tạo lại đúng 11 việc này (bảng design 6.1 – Mới 3, Đã giao 3,
// Đang làm 2, Xong 3) – chạy lại seed về đúng trạng thái này.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const GAP = 1024;

// Làm tròn xuống bội 15 phút (hạn nhập trên web theo bước 15 phút)
export const floorTo15 = (d: Date): Date =>
  new Date(Math.floor(d.getTime() / (15 * MINUTE)) * 15 * MINUTE);

export type TaskSeedRefs = {
  adminId: number;
  staffId: number;
  staff2Id: number;
  // Sân Ánh Dương / Sân bóng 2; Sao Mai / Sân 1, Sân 2; Bình Minh / Sân cầu lông 1, 2
  anhDuongFootball2: number;
  saoMai1: number;
  saoMai2: number;
  binhMinh1: number;
  binhMinh2: number;
  // Đơn sắp tới của khach2 (null → việc không gắn đơn, seed in cảnh báo)
  khach2BookingId: number | null;
};

type Plan = Omit<Prisma.TaskCreateManyInput, "createdById" | "position">;

export const taskSeedRows = (now: Date, r: TaskSeedRefs): Prisma.TaskCreateManyInput[] => {
  const base = floorTo15(now);
  const at = (ms: number) => new Date(base.getTime() + ms);
  const columns: Record<TaskStatus, Plan[]> = {
    NEW: [
      { title: "Thay bóng đèn khu gửi xe", status: TaskStatus.NEW },
      {
        title: "Kiểm tra lưới Sân bóng 2",
        status: TaskStatus.NEW,
        courtId: r.anhDuongFootball2,
        dueAt: at(2 * DAY),
      },
      {
        title: "Chuẩn bị bóng cho đơn của khach2",
        status: TaskStatus.NEW,
        bookingId: r.khach2BookingId,
        description: "Mang 4 quả bóng pickleball mới và kiểm tra lưới trước giờ chơi.",
      },
    ],
    ASSIGNED: [
      {
        title: "Thay lưới sân 2",
        status: TaskStatus.ASSIGNED,
        assigneeId: r.staffId,
        courtId: r.saoMai2,
        // Quá hạn: hạn 1 giờ trước lúc chạy seed
        dueAt: at(-HOUR),
        description: "Lưới rách góc trái.\nLấy lưới dự phòng trong kho.",
      },
      {
        title: "Dọn Sân 1 sau ca tối",
        status: TaskStatus.ASSIGNED,
        assigneeId: r.staffId,
        courtId: r.saoMai1,
        // Sắp đến hạn: trong 2 giờ tới
        dueAt: at(HOUR),
      },
      {
        title: "Kiểm tra đèn nhà thi đấu",
        status: TaskStatus.ASSIGNED,
        assigneeId: r.staff2Id,
        courtId: r.binhMinh1,
      },
    ],
    IN_PROGRESS: [
      { title: "Bơm bóng pickleball", status: TaskStatus.IN_PROGRESS, assigneeId: r.staffId },
      {
        title: "Sơn lại vạch sân",
        status: TaskStatus.IN_PROGRESS,
        assigneeId: r.staff2Id,
        courtId: r.binhMinh2,
        dueAt: at(3 * DAY),
      },
    ],
    DONE: [
      {
        title: "Dọn kho dụng cụ",
        status: TaskStatus.DONE,
        assigneeId: r.staff2Id,
        completedAt: new Date(now.getTime() - 2 * HOUR),
      },
      {
        title: "Kiểm tra đèn sân cầu lông",
        status: TaskStatus.DONE,
        assigneeId: r.staffId,
        completedAt: new Date(now.getTime() - DAY),
      },
      // Xong 10 ngày trước: không hiện ở /staff/tasks (chỉ Xong 7 ngày)
      {
        title: "Thay khăn lưới",
        status: TaskStatus.DONE,
        assigneeId: r.staffId,
        completedAt: new Date(now.getTime() - 10 * DAY),
      },
    ],
  };
  return Object.values(columns).flatMap((plans) =>
    plans.map((p, i) => ({ ...p, createdById: r.adminId, position: i * GAP })),
  );
};
