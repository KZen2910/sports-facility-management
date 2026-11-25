import { describe, expect, it } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import type { AppError } from "../../lib/errors";
import { NOT_DEMO } from "../../lib/demoViewer";
import {
  type TaskState,
  applyData,
  classifyTaskWrite,
  demoTaskViolation,
  invariantHolds,
  isNoopUpdate,
  planCreate,
  planMove,
  planTransition,
  planUpdate,
  staffTransition,
  validateDue,
} from "./tasks.rules";

const { NEW, ASSIGNED, IN_PROGRESS, DONE } = TaskStatus;
const N0 = new Date("2026-11-24T02:00:00.000Z");
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const at = (ms: number) => new Date(N0.getTime() + ms);

const task = (over: Partial<TaskState> = {}): TaskState => ({
  id: 7,
  status: ASSIGNED,
  assigneeId: 5,
  createdById: 1,
  courtId: 4,
  bookingId: null,
  dueAt: null,
  completedAt: null,
  version: 3,
  ...over,
});

const errorOf = (fn: () => unknown): AppError | undefined => {
  try {
    fn();
  } catch (err) {
    return err as AppError;
  }
  return undefined;
};

describe("tasks TC-020, TC-037: validateDue", () => {
  it("≤ now → quá khứ; > now + 90 ngày → quá xa; biên đúng 90 ngày hợp lệ", () => {
    expect(validateDue(at(-15 * MIN), N0)?.details).toEqual([
      { field: "dueAt", message: "Hạn phải sau thời điểm hiện tại" },
    ]);
    expect(validateDue(N0, N0)?.status).toBe(400);
    expect(validateDue(at(15 * MIN), N0)).toBeNull();
    expect(validateDue(at(90 * DAY), N0)).toBeNull();
    expect(validateDue(at(90 * DAY + 15 * MIN), N0)?.details).toEqual([
      { field: "dueAt", message: "Hạn không được xa quá 90 ngày" },
    ]);
  });

  it("gửi lại đúng hạn cũ (kể cả đã quá) → không kiểm lại", () => {
    expect(validateDue(at(-60 * MIN), N0, at(-60 * MIN))).toBeNull();
    expect(validateDue(at(-60 * MIN), N0, at(-45 * MIN))?.status).toBe(400);
  });
});

describe("tasks TC-094, TC-097: demoTaskViolation (Q11, Q-QA-01)", () => {
  const demo = { isDemo: true, seedUserIds: new Set([1, 5, 6]) };
  it("chế độ demo tắt / người xem không demo → luôn hợp lệ", () => {
    expect(demoTaskViolation(NOT_DEMO, { task: { createdById: 99, assigneeId: 98 } })).toBe(false);
    expect(demoTaskViolation(NOT_DEMO, { newAssigneeId: 98 })).toBe(false);
  });
  it("người tạo / người làm hiện tại / người làm mới không phải seed → vi phạm", () => {
    expect(demoTaskViolation(demo, { task: { createdById: 1, assigneeId: null } })).toBe(false);
    expect(demoTaskViolation(demo, { task: { createdById: 1, assigneeId: 5 } })).toBe(false);
    expect(demoTaskViolation(demo, { task: { createdById: 99, assigneeId: 5 } })).toBe(true);
    expect(demoTaskViolation(demo, { task: { createdById: 1, assigneeId: 98 } })).toBe(true);
    expect(demoTaskViolation(demo, { newAssigneeId: 98 })).toBe(true);
    expect(demoTaskViolation(demo, { newAssigneeId: 6 })).toBe(false);
    expect(demoTaskViolation(demo, { newAssigneeId: null })).toBe(false);
    expect(demoTaskViolation(demo, {})).toBe(false);
  });
});

describe("tasks TC-095: classifyTaskWrite – thứ tự 404 → 403 demo → 409 (Q-QA-02)", () => {
  it("ưu tiên đúng", () => {
    expect(
      classifyTaskWrite({ found: false, demoViolation: true, versionMatches: false })?.code,
    ).toBe("TASK_NOT_FOUND");
    expect(
      classifyTaskWrite({ found: true, demoViolation: true, versionMatches: false })?.code,
    ).toBe("DEMO_ACCOUNT_READONLY");
    expect(
      classifyTaskWrite({ found: true, demoViolation: false, versionMatches: false })?.code,
    ).toBe("TASK_CHANGED");
    expect(
      classifyTaskWrite({ found: true, demoViolation: false, versionMatches: null }),
    ).toBeNull();
    expect(
      classifyTaskWrite({ found: true, demoViolation: false, versionMatches: true }),
    ).toBeNull();
  });
});

describe("tasks TC-015, TC-016: planCreate", () => {
  it("không người làm → NEW; có → ASSIGNED; hạn quá khứ → 400", () => {
    const p = planCreate({ title: "Abc", courtId: 4 }, N0);
    expect(p.data).toMatchObject({ status: NEW, assigneeId: null, courtId: 4, bookingId: null });
    expect(p.attachment).toEqual({ courtId: 4, bookingId: null });
    expect(p.assigneeCheck).toBeNull();
    const q = planCreate({ title: "Abc", assigneeId: 5 }, N0);
    expect(q.data.status).toBe(ASSIGNED);
    expect(q.attachment).toBeNull();
    expect(q.assigneeCheck).toEqual({ assigneeId: 5, venueOf: "new" });
    expect(errorOf(() => planCreate({ title: "Abc", dueAt: N0 }, N0))?.status).toBe(400);
  });
});

describe("tasks TC-030..TC-037, TC-042: planUpdate (bảng 2.7)", () => {
  it("sửa nội dung: giữ cột / vị trí / người làm, không kiểm người làm", () => {
    const p = planUpdate(task(), { title: "Mới" }, N0);
    expect(p).toEqual({
      data: { title: "Mới" },
      moveToTop: false,
      leavesDone: false,
      attachment: null,
      assigneeCheck: null,
    });
  });

  it("null → A: ASSIGNED đầu cột, kiểm A với cụm hiện tại", () => {
    const p = planUpdate(task({ status: NEW, assigneeId: null }), { assigneeId: 9 }, N0);
    expect(p.data).toEqual({ assigneeId: 9, status: ASSIGNED, completedAt: null });
    expect(p.moveToTop).toBe(true);
    expect(p.assigneeCheck).toEqual({ assigneeId: 9, venueOf: "current" });
  });

  it("A → B từ Đang làm / Xong: về đầu Đã giao, xoá giờ xong; Xong → rời Xong (TL-14, Q-QA-04)", () => {
    const fromL = planUpdate(task({ status: IN_PROGRESS }), { assigneeId: 9 }, N0);
    expect(fromL.data).toMatchObject({ status: ASSIGNED, completedAt: null });
    expect(fromL.leavesDone).toBe(false);
    const fromX = planUpdate(task({ status: DONE, completedAt: at(-DAY) }), { assigneeId: 9 }, N0);
    expect(fromX.data).toMatchObject({ status: ASSIGNED, completedAt: null, assigneeId: 9 });
    expect(fromX.leavesDone).toBe(true);
  });

  it("A → null: NEW đầu cột, không kiểm người làm", () => {
    const p = planUpdate(task({ status: DONE, completedAt: at(-DAY) }), { assigneeId: null }, N0);
    expect(p.data).toEqual({ assigneeId: null, status: NEW, completedAt: null });
    expect(p.leavesDone).toBe(true);
    expect(p.assigneeCheck).toBeNull();
  });

  it("A → A / không gửi người làm: không kiểm lại (Q-QA-03)", () => {
    const p = planUpdate(task(), { title: "Abc", assigneeId: 5 }, N0);
    expect(p.assigneeCheck).toBeNull();
    expect(p.moveToTop).toBe(false);
    expect(p.data).toEqual({ title: "Abc" });
  });

  it("đổi gắn kèm giữ người làm → kiểm lại với cụm mới (TL-6); bỏ gắn → KHÔNG kiểm (gợi ý review 2)", () => {
    const p = planUpdate(task(), { courtId: 8 }, N0);
    expect(p.data).toEqual({ courtId: 8, bookingId: null });
    expect(p.attachment).toEqual({ courtId: 8, bookingId: null });
    expect(p.assigneeCheck).toEqual({ assigneeId: 5, venueOf: "new" });
    const clear = planUpdate(task(), { courtId: null }, N0);
    expect(clear.attachment).toBeNull();
    expect(clear.data).toEqual({ courtId: null, bookingId: null });
    expect(clear.assigneeCheck).toBeNull();
    // Bỏ gắn kèm cùng lúc đổi người → vẫn kiểm người MỚI (không ràng buộc cụm)
    const clearAndAssign = planUpdate(task(), { courtId: null, assigneeId: 6 }, N0);
    expect(clearAndAssign.assigneeCheck).toEqual({ assigneeId: 6, venueOf: "new" });
    // Gửi một trong hai → thay cả gắn kèm
    const toBooking = planUpdate(task(), { bookingId: 20 }, N0);
    expect(toBooking.data).toEqual({ courtId: null, bookingId: 20 });
    // Gửi lại đúng gắn kèm cũ → không đổi, không kiểm
    const same = planUpdate(task(), { courtId: 4 }, N0);
    expect(same.attachment).toBeNull();
    expect(same.assigneeCheck).toBeNull();
    // Việc chưa giao đổi gắn kèm → chỉ kiểm gắn kèm
    const unassigned = planUpdate(task({ status: NEW, assigneeId: null }), { courtId: 8 }, N0);
    expect(unassigned.assigneeCheck).toBeNull();
  });

  it("hạn: gửi lại đúng hạn cũ → không kiểm; null → bỏ; hạn mới sai → 400", () => {
    const old = at(-HOUR_MS());
    expect(planUpdate(task({ dueAt: old }), { dueAt: new Date(old) }, N0).data).toEqual({
      dueAt: old,
    });
    expect(planUpdate(task({ dueAt: old }), { dueAt: null }, N0).data).toEqual({ dueAt: null });
    expect(errorOf(() => planUpdate(task(), { dueAt: at(-15 * MIN) }, N0))?.status).toBe(400);
    expect(errorOf(() => planUpdate(task(), { dueAt: at(91 * DAY) }, N0))?.status).toBe(400);
  });
});

function HOUR_MS() {
  return 60 * MIN;
}

describe("tasks TC-045..TC-057: planMove (bảng 2.8)", () => {
  it("Xong → Xong: noop, không kiểm version (Q-QA-05)", () => {
    const t = task({ status: DONE, completedAt: at(-DAY) });
    expect(planMove(t, { version: 0, status: DONE, afterId: 99 }, N0)).toEqual({ kind: "noop" });
  });

  it("cùng cột: reorder, bỏ qua version; gửi kèm người làm → 400", () => {
    expect(planMove(task(), { version: 1, status: ASSIGNED, afterId: 3 }, N0)).toEqual({
      kind: "reorder",
      status: ASSIGNED,
      afterId: 3,
    });
    expect(
      errorOf(() =>
        planMove(task(), { version: 3, status: ASSIGNED, afterId: null, assigneeId: 5 }, N0),
      )?.details,
    ).toEqual([{ field: "assigneeId", message: "Dùng ô Người làm để đổi người" }]);
  });

  it("khác cột: version cũ → 409 trước mọi 400 / 422", () => {
    const err = errorOf(() =>
      planMove(
        task({ status: NEW, assigneeId: null }),
        { version: 2, status: IN_PROGRESS, afterId: null },
        N0,
      ),
    );
    expect(err?.code).toBe("TASK_CHANGED");
  });

  it("rời Mới chưa có người làm → 422 REQUIRED; có assigneeId → kiểm người làm", () => {
    const t = task({ status: NEW, assigneeId: null });
    expect(
      errorOf(() => planMove(t, { version: 3, status: ASSIGNED, afterId: null }, N0))?.code,
    ).toBe("TASK_ASSIGNEE_REQUIRED");
    expect(
      errorOf(() =>
        planMove(t, { version: 3, status: ASSIGNED, afterId: null, assigneeId: null }, N0),
      )?.code,
    ).toBe("TASK_ASSIGNEE_REQUIRED");
    const p = planMove(t, { version: 3, status: DONE, afterId: 4, assigneeId: 9 }, N0);
    expect(p).toEqual({
      kind: "change",
      status: DONE,
      afterId: null,
      data: { status: DONE, assigneeId: 9, completedAt: N0 },
      leavesDone: false,
      assigneeCheck: { assigneeId: 9, venueOf: "current" },
    });
  });

  it("về Mới bỏ người làm; đã có người mà gửi người khác → 400; trùng → hợp lệ", () => {
    const p = planMove(
      task({ status: DONE, completedAt: at(-DAY) }),
      { version: 3, status: NEW, afterId: null },
      N0,
    );
    expect(p).toMatchObject({
      kind: "change",
      data: { status: NEW, assigneeId: null, completedAt: null },
      leavesDone: true,
      assigneeCheck: null,
    });
    expect(
      errorOf(() =>
        planMove(task(), { version: 3, status: IN_PROGRESS, afterId: null, assigneeId: 6 }, N0),
      )?.status,
    ).toBe(400);
    expect(
      planMove(task(), { version: 3, status: IN_PROGRESS, afterId: 2, assigneeId: 5 }, N0),
    ).toMatchObject({
      kind: "change",
      afterId: 2,
      data: { status: IN_PROGRESS, completedAt: null },
    });
  });
});

describe("tasks TC-077, TC-078: staffTransition / planTransition (Q1, Q-QA-13)", () => {
  it("chỉ 4 bước liền kề hợp lệ", () => {
    const all = [NEW, ASSIGNED, IN_PROGRESS, DONE];
    const ok = all.flatMap((a) => all.filter((b) => staffTransition(a, b)).map((b) => `${a}>${b}`));
    expect(ok.sort()).toEqual(
      [
        "ASSIGNED>IN_PROGRESS",
        "DONE>IN_PROGRESS",
        "IN_PROGRESS>ASSIGNED",
        "IN_PROGRESS>DONE",
      ].sort(),
    );
  });
  it("409 trước 422; vào Xong đặt completedAt; rời Xong xoá + leavesDone", () => {
    expect(errorOf(() => planTransition(task(), { version: 2, status: DONE }, N0))?.code).toBe(
      "TASK_CHANGED",
    );
    expect(errorOf(() => planTransition(task(), { version: 3, status: DONE }, N0))?.code).toBe(
      "TASK_TRANSITION_INVALID",
    );
    expect(errorOf(() => planTransition(task(), { version: 3, status: ASSIGNED }, N0))?.code).toBe(
      "TASK_TRANSITION_INVALID",
    );
    expect(planTransition(task({ status: IN_PROGRESS }), { version: 3, status: DONE }, N0)).toEqual(
      {
        status: DONE,
        data: { status: DONE, completedAt: N0 },
        leavesDone: false,
      },
    );
    expect(
      planTransition(
        task({ status: DONE, completedAt: at(-DAY) }),
        { version: 3, status: IN_PROGRESS },
        N0,
      ),
    ).toEqual({
      status: IN_PROGRESS,
      data: { status: IN_PROGRESS, completedAt: null },
      leavesDone: true,
    });
  });
});

// TC-059: 1.000 thao tác ngẫu nhiên (seed cố định) trên mô hình trong bộ nhớ – bất biến luôn giữ
describe("tasks TC-059: bất biến qua chuỗi thao tác ngẫu nhiên", () => {
  it("NEW ⇔ không người làm, DONE ⇔ có completedAt, version không giảm", () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % n;
    };
    const statuses = [NEW, ASSIGNED, IN_PROGRESS, DONE];
    const people = [null, 5, 6];
    const tasks: TaskState[] = [];
    let applied = 0;
    for (let step = 0; step < 1000; step++) {
      const now = at(step * MIN);
      const op = tasks.length === 0 ? 0 : rand(4);
      try {
        if (op === 0) {
          const p = planCreate({ title: "Abc", assigneeId: people[rand(3)] ?? null }, now);
          tasks.push({
            ...task({ id: tasks.length + 1, version: 0, completedAt: null }),
            ...p.data,
          });
        } else {
          const i = rand(tasks.length);
          const cur = tasks[i]!;
          let next = cur;
          if (op === 1) {
            const p = planUpdate(cur, { assigneeId: people[rand(3)] ?? null }, now);
            next = { ...applyData(cur, p.data), version: cur.version + 1 };
          } else if (op === 2) {
            const p = planMove(
              cur,
              {
                version: cur.version,
                status: statuses[rand(4)]!,
                afterId: null,
                ...(rand(2) === 0 ? { assigneeId: people[1 + rand(2)] ?? null } : {}),
              },
              now,
            );
            if (p.kind === "change") next = { ...applyData(cur, p.data), version: cur.version + 1 };
          } else {
            const p = planTransition(
              cur,
              { version: cur.version, status: statuses[1 + rand(3)]! },
              now,
            );
            next = { ...applyData(cur, p.data), version: cur.version + 1 };
          }
          expect(next.version).toBeGreaterThanOrEqual(cur.version);
          tasks[i] = next;
        }
        applied++;
      } catch (err) {
        // Lỗi nghiệp vụ hợp lệ (400 / 409 / 422) – trạng thái không đổi
        expect([400, 409, 422]).toContain((err as AppError).status);
      }
      for (const t of tasks) expect(invariantHolds(t)).toBe(true);
    }
    expect(applied).toBeGreaterThan(300);
  });
});

describe("tasks TC-196: isNoopUpdate (gợi ý review 3)", () => {
  const due = new Date("2026-11-24T04:00:00.000Z");
  const cur = { ...task({ dueAt: due }), title: "Thay lưới", description: "A\nB" };
  it("mọi trường bằng giá trị đang lưu → true (ngày so theo thời điểm)", () => {
    expect(isNoopUpdate(cur, {})).toBe(true);
    expect(
      isNoopUpdate(cur, { title: "Thay lưới", description: "A\nB", dueAt: new Date(due) }),
    ).toBe(true);
    expect(isNoopUpdate(cur, planUpdate(cur, { title: "Thay lưới", courtId: 4 }, N0).data)).toBe(
      true,
    );
    expect(isNoopUpdate(cur, planUpdate(cur, { assigneeId: 5 }, N0).data)).toBe(true);
  });
  it("một trường khác → false", () => {
    expect(isNoopUpdate(cur, { title: "Thay lưới mới" })).toBe(false);
    expect(isNoopUpdate(cur, { description: null })).toBe(false);
    expect(isNoopUpdate(cur, { dueAt: null })).toBe(false);
    expect(isNoopUpdate(cur, { dueAt: new Date(due.getTime() + 900_000) })).toBe(false);
    expect(isNoopUpdate(cur, planUpdate(cur, { courtId: null }, N0).data)).toBe(false);
    expect(isNoopUpdate(cur, planUpdate(cur, { assigneeId: null }, N0).data)).toBe(false);
  });
});
