import { Prisma } from "../../generated/prisma/client";
import { TaskStatus } from "../../generated/prisma/enums";
import type { DemoViewer } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { notifyTask } from "../notifications/inApp.tasks";
import { TASK_MESSAGES, fieldError, taskChanged, taskDemoReadonly } from "./tasks.errors";
import {
  type Tx,
  assertOpenLimit,
  currentVenueId,
  resolveAttachment,
  validateAssignee,
  withTaskBoardLock,
} from "./tasks.lock";
import { type Slot, placeInColumn } from "./tasks.position";
import {
  type AssigneeCheck,
  type AttachmentInput,
  type TaskData,
  type TaskState,
  classifyTaskWrite,
  demoTaskViolation,
  isNoopUpdate,
  planCreate,
  planMove,
  planTransition,
  planUpdate,
} from "./tasks.rules";
import type { CreateBody, MoveBody, TransitionBody, UpdateBody } from "./tasks.schema";
import { type TaskSnapshot, taskChangeOf } from "./tasks.notify";
import { type TaskView, taskSelect, toTaskView } from "./tasks.view";

// Lệnh ghi việc (design tasks 2.6–2.13). Mỗi lệnh: loadDemoViewer NGOÀI transaction (0 câu khi tắt
// demo) → withTaskBoardLock (câu đầu = khoá task_boards) → đọc thường → hàm thuần tasks.rules.ts theo
// thứ tự lỗi 2.11 → ghi tasks theo khoá chính kèm `AND version = ?` (ADR-0009, ADR-0013).

const stateSelect = {
  id: true,
  status: true,
  assigneeId: true,
  createdById: true,
  courtId: true,
  bookingId: true,
  dueAt: true,
  completedAt: true,
  version: true,
} as const satisfies Prisma.TaskSelect;

// Mô tả theo người xem (demo: M-3)
const readView = async (tx: Tx, id: number, viewer: DemoViewer): Promise<TaskView> =>
  toTaskView(await tx.task.findUniqueOrThrow({ where: { id }, select: taskSelect }), viewer);

// Thẻ của một cột (trừ chính thẻ đang chuyển), theo (position, id)
const columnSlots = (tx: Tx, status: TaskStatus, excludeId?: number): Promise<Slot[]> =>
  tx.task.findMany({
    where: { status, ...(excludeId === undefined ? {} : { id: { not: excludeId } }) },
    select: { id: true, position: true },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });

// Đánh lại số cả cột: MỘT câu UPDATE … CASE id theo khoá chính, không tăng version (3.2)
const applyRenumber = async (tx: Tx, slots: Slot[]) => {
  if (slots.length === 0) return;
  const cases = Prisma.join(
    slots.map((s) => Prisma.sql`WHEN ${s.id} THEN ${s.position}`),
    " ",
  );
  const ids = Prisma.join(slots.map((s) => s.id));
  await tx.$executeRaw`UPDATE tasks SET position = CASE id ${cases} END WHERE id IN (${ids})`;
};

// Vị trí trong cột đích (sau afterId; null / không có trong cột → đầu cột)
const placeIn = async (
  tx: Tx,
  status: TaskStatus,
  afterId: number | null,
  excludeId?: number,
): Promise<number> => {
  const placement = placeInColumn(await columnSlots(tx, status, excludeId), afterId);
  if (placement.renumbered) await applyRenumber(tx, placement.renumbered);
  return placement.position;
};

// Kiểm theo thứ tự cố định (mọi đường): giới hạn 500 (+ 50 của demo, M-2) → gắn kèm mới → người làm
// (đều 422). `opensFor` = người tạo của việc được mở thêm (tạo mới / rời Xong), null = không mở thêm.
// Người làm kiểm với cụm của gắn kèm MỚI (venueOf "new", kể cả vừa bỏ gắn → không ràng buộc cụm)
// hoặc của gắn kèm HIỆN TẠI.
const runChecks = async (
  tx: Tx,
  current: AttachmentInput | null,
  checks: {
    opensFor: number | null;
    attachment: AttachmentInput | null;
    assigneeCheck: AssigneeCheck | null;
  },
) => {
  if (checks.opensFor !== null) await assertOpenLimit(tx, checks.opensFor);
  const newVenue = checks.attachment ? await resolveAttachment(tx, checks.attachment) : null;
  const a = checks.assigneeCheck;
  if (!a) return;
  const venueId =
    a.venueOf === "new" || current === null ? newVenue : await currentVenueId(tx, current);
  await validateAssignee(tx, a.assigneeId, venueId);
};

// UPDATE có điều kiện phiên bản. 0 dòng không thể xảy ra trong khoá bảng – vẫn giữ điều kiện để
// phòng thủ và phân loại như 409.
const updateVersioned = async (
  tx: Tx,
  current: TaskState,
  data: TaskData & { position?: number },
  extraWhere: Prisma.TaskWhereInput = {},
) => {
  const { count } = await tx.task.updateMany({
    where: { id: current.id, version: current.version, ...extraWhere },
    data: { ...data, version: { increment: 1 } },
  });
  if (count === 0) throw taskChanged();
};

const loadState = (tx: Tx, id: number) =>
  tx.task.findUnique({ where: { id }, select: stateSelect });

// PATCH cần thêm nội dung để biết có thay đổi thật không (gợi ý review 3)
const loadStateWithContent = (tx: Tx, id: number) =>
  tx.task.findUnique({
    where: { id },
    select: { ...stateSelect, title: true, description: true },
  });

// Ảnh chụp để so trước / sau cho thông báo việc (design notification-center 2.7)
const snapshotOf = (view: TaskView): TaskSnapshot & { id: number } => ({
  id: view.id,
  assigneeId: view.assignee?.id ?? null,
  title: view.title,
  dueAt: view.dueAt === null ? null : new Date(view.dueAt),
});

// Gọi SAU withTaskBoardLock (đã commit). `before` undefined = lệnh không ghi gì (noop, reorder): bỏ qua.
const announce = (view: TaskView, before: TaskSnapshot | null | undefined, actorId: number) => {
  if (before === undefined) return;
  notifyTask(taskChangeOf(before, snapshotOf(view), actorId));
};

const attachmentOf = (t: TaskState): AttachmentInput => ({
  courtId: t.courtId,
  bookingId: t.bookingId,
});

// ----- POST /api/admin/tasks (2.6) -----
export const createTask = async (body: CreateBody, adminId: number): Promise<TaskView> => {
  const now = new Date();
  const viewer = await loadDemoViewer(adminId);
  if (demoTaskViolation(viewer, { newAssigneeId: body.assigneeId })) throw taskDemoReadonly();
  const view = await withTaskBoardLock("tasks.create", async (tx) => {
    const plan = planCreate(body, now); // 400 hạn
    await runChecks(tx, null, {
      opensFor: adminId, // tạo mới cũng làm tăng số việc chưa Xong
      attachment: plan.attachment,
      assigneeCheck: plan.assigneeCheck,
    });
    const position = await placeIn(tx, plan.data.status, null);
    const created = await tx.task.create({
      data: { ...plan.data, position, createdById: adminId, version: 0 },
      select: taskSelect,
    });
    return toTaskView(created, viewer);
  });
  announce(view, null, adminId);
  return view;
};

// ----- PATCH /api/admin/tasks/:id (2.7) -----
export const updateTask = async (
  id: number,
  body: UpdateBody,
  adminId: number,
): Promise<TaskView> => {
  const now = new Date();
  const viewer = await loadDemoViewer(adminId);
  const { view, before } = await withTaskBoardLock("tasks.update", async (tx) => {
    const current = await loadStateWithContent(tx, id);
    const error = classifyTaskWrite({
      found: current !== null,
      demoViolation:
        current !== null &&
        demoTaskViolation(viewer, { task: current, newAssigneeId: body.assigneeId }),
      versionMatches: current === null ? null : current.version === body.version,
    });
    if (error || !current) throw error;

    const plan = planUpdate(current, body, now); // 400 hạn
    // Không có thay đổi thật (gửi lại đúng giá trị đang lưu): không ghi, không tăng version
    if (isNoopUpdate(current, plan.data)) {
      return {
        view: await readView(tx, id, viewer),
        before: undefined as TaskSnapshot | undefined,
      };
    }
    await runChecks(tx, attachmentOf(current), {
      opensFor: plan.leavesDone ? current.createdById : null,
      attachment: plan.attachment,
      assigneeCheck: plan.assigneeCheck,
    });
    const target = plan.data.status;
    const position =
      plan.moveToTop && target !== undefined && target !== TaskStatus.DONE
        ? await placeIn(tx, target, null, id)
        : undefined;
    await updateVersioned(tx, current, {
      ...plan.data,
      ...(position === undefined ? {} : { position }),
    });
    const snapshot: TaskSnapshot = {
      assigneeId: current.assigneeId,
      title: current.title,
      dueAt: current.dueAt,
    };
    return { view: await readView(tx, id, viewer), before: snapshot as TaskSnapshot | undefined };
  });
  announce(view, before, adminId);
  return view;
};

// ----- POST /api/admin/tasks/:id/move (2.8) -----
export const moveTask = async (id: number, body: MoveBody, adminId: number): Promise<TaskView> => {
  // 400 afterId = chính nó: đầu service, TRƯỚC mọi câu SQL (Q-QA-02)
  if (body.afterId === id) throw fieldError("afterId", TASK_MESSAGES.afterSelf);
  const now = new Date();
  const viewer = await loadDemoViewer(adminId);
  type Before = Pick<TaskSnapshot, "assigneeId" | "dueAt">;
  const { view, before } = await withTaskBoardLock("tasks.move", async (tx) => {
    const none = async () => ({
      view: await readView(tx, id, viewer),
      before: undefined as Before | undefined,
    });
    const current = await loadState(tx, id);
    // Phiên bản kiểm trong planMove (chỉ khi đổi cột)
    const error = classifyTaskWrite({
      found: current !== null,
      demoViolation:
        current !== null &&
        demoTaskViolation(viewer, { task: current, newAssigneeId: body.assigneeId }),
      versionMatches: null,
    });
    if (error || !current) throw error;

    const plan = planMove(current, body, now); // 409 khác cột, 400 người làm thừa, 422 thiếu người
    if (plan.kind === "noop") return none();

    if (plan.kind === "reorder") {
      const position = await placeIn(tx, plan.status, plan.afterId, id);
      // Cùng cột: KHÔNG kiểm, KHÔNG tăng version – người sau thắng (Q6)
      await tx.task.updateMany({ where: { id }, data: { position } });
      return none();
    }

    await runChecks(tx, attachmentOf(current), {
      opensFor: plan.leavesDone ? current.createdById : null,
      attachment: null,
      assigneeCheck: plan.assigneeCheck,
    });
    // Đích Xong: sắp theo completed_at, giữ position (cột Xong không dùng)
    const position =
      plan.status === TaskStatus.DONE
        ? undefined
        : await placeIn(tx, plan.status, plan.afterId, id);
    await updateVersioned(tx, current, {
      ...plan.data,
      ...(position === undefined ? {} : { position }),
    });
    const snapshot: Before = { assigneeId: current.assigneeId, dueAt: current.dueAt };
    return { view: await readView(tx, id, viewer), before: snapshot as Before | undefined };
  });
  // Kéo thẻ không đổi tiêu đề: lấy tiêu đề hiện tại làm "trước"
  announce(view, before === undefined ? undefined : { ...before, title: view.title }, adminId);
  return view;
};

// ----- DELETE /api/admin/tasks/:id?version= (2.11, Q9) -----
export const deleteTask = async (id: number, version: number, adminId: number): Promise<void> => {
  const viewer = await loadDemoViewer(adminId);
  await withTaskBoardLock("tasks.delete", async (tx) => {
    const current = await loadState(tx, id);
    const error = classifyTaskWrite({
      found: current !== null,
      demoViolation: current !== null && demoTaskViolation(viewer, { task: current }),
      versionMatches: current === null ? null : current.version === version,
    });
    if (error) throw error;
    const { count } = await tx.task.deleteMany({ where: { id, version } });
    if (count === 0) throw taskChanged();
  });
};

// ----- POST /api/staff/tasks/:id/transition (2.13) -----
// Đọc và ghi đều có `assignee_id = <phiên>` (IDOR): việc của người khác / không có → CÙNG 404.
// Không có nhánh chặn demo (nhân viên demo cập nhật việc của mình như thường); người xem demo chỉ dùng
// để ẩn mô tả ở response (M-3) – loadDemoViewer 0 câu khi tắt demo.
export const transitionTask = async (
  id: number,
  body: TransitionBody,
  staffId: number,
): Promise<TaskView> => {
  const now = new Date();
  const viewer = await loadDemoViewer(staffId);
  return withTaskBoardLock("tasks.transition", async (tx) => {
    const current = await tx.task.findFirst({
      where: { id, assigneeId: staffId },
      select: stateSelect,
    });
    const error = classifyTaskWrite({
      found: current !== null,
      demoViolation: false,
      versionMatches: null,
    });
    if (error || !current) throw error;

    const plan = planTransition(current, body, now); // 409 → 422 TASK_TRANSITION_INVALID
    // Hoàn tác Xong → Đang làm (Q-QA-04; demo: M-2)
    if (plan.leavesDone) await assertOpenLimit(tx, current.createdById);
    const position =
      plan.status === TaskStatus.DONE ? undefined : await placeIn(tx, plan.status, null, id);
    await updateVersioned(
      tx,
      current,
      { ...plan.data, ...(position === undefined ? {} : { position }) },
      { assigneeId: staffId },
    );
    return readView(tx, id, viewer);
  });
};
