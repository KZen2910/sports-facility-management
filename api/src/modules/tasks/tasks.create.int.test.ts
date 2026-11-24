import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  CR,
  DAY,
  MINUTE,
  MISSING_ID,
  MY,
  N0,
  TASK_VIEW_KEYS,
  type TasksWorld,
  UP,
  allIds,
  cleanupTasksWorld,
  detailsOf,
  mkTask,
  mkTasks,
  plus,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks tạo việc (test-cases mục 2 + TC-105): TC-015..TC-027, TC-105.
const { NEW, ASSIGNED, DONE } = TaskStatus;
let w: TasksWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await wipeTasks();
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupTasksWorld();
  } finally {
    await prisma.$disconnect();
  }
});

const count = () => prisma.task.count();
const positionOf = async (id: number) =>
  (await prisma.task.findUniqueOrThrow({ where: { id } })).position;

describe("tasks TC-015, TC-016: tạo ở đầu cột", () => {
  it("tasks TC-015: không người làm → đầu cột Mới; createdBy từ phiên; hạn lưu UTC", async () => {
    const res = await CR(w.QL.cookie, {
      title: "Thay lưới sân 2",
      courtId: w.A2.id,
      dueAt: "2026-11-24T17:00:00+07:00",
    });
    expect(res.status).toBe(201);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(TASK_VIEW_KEYS);
    expect(res.body.data).toMatchObject({
      title: "Thay lưới sân 2",
      status: NEW,
      assignee: null,
      version: 0,
      completedAt: null,
      createdBy: { id: w.QL.user.id },
      dueAt: "2026-11-24T10:00:00.000Z",
      attachment: { type: "COURT", court: { id: w.A2.id } },
    });
    expect(await positionOf(res.body.data.id)).toBe(0);
    const r2 = await CR(w.QL.cookie, { title: "Việc 2" });
    const r3 = await CR(w.QL.cookie, { title: "Việc 3" });
    expect(await positionOf(r2.body.data.id)).toBe(-1024);
    expect(await positionOf(r3.body.data.id)).toBe(-2048);
    const board = await BL(w.QL.cookie);
    expect(allIds(board, NEW)).toEqual([r3.body.data.id, r2.body.data.id, res.body.data.id]);
  });

  it("tasks TC-016: có người làm → đầu cột Đã giao; cột Mới không đổi", async () => {
    const g0 = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, position: 0 });
    const n0 = await mkTask({ createdById: w.QL.user.id, position: 0 });
    const res = await CR(w.QL.cookie, {
      title: "Dọn sân",
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: ASSIGNED,
      assignee: { id: w.NV1.user.id, name: "Trần Văn Bình", isActive: true },
    });
    expect(await positionOf(res.body.data.id)).toBe(-1024);
    expect(await positionOf(g0.id)).toBe(0);
    expect(await positionOf(n0.id)).toBe(0);
  });
});

describe("tasks TC-017: gắn đơn", () => {
  it("đơn thường / đơn cụm ngừng / đơn sân ngừng → 201, không thông tin khách", async () => {
    const r = await CR(w.QL.cookie, { title: "Chuẩn bị bóng", bookingId: w.DA.id });
    expect(r.status).toBe(201);
    expect(r.body.data.attachment).toEqual({
      type: "BOOKING",
      booking: {
        id: w.DA.id,
        startAt: w.DA.startAt.toISOString(),
        endAt: w.DA.endAt.toISOString(),
        cancelled: false,
      },
      court: { id: w.A1.id, name: "Sân 1", isActive: true },
      venue: { id: w.A.id, name: w.A.name, isActive: true },
    });
    const rx = await CR(w.QL.cookie, { title: "Đơn cụm ngừng", bookingId: w.DX.id });
    expect(rx.status).toBe(201);
    expect(rx.body.data.attachment.venue.isActive).toBe(false);
    const rs = await CR(w.QL.cookie, { title: "Đơn sân ngừng", bookingId: w.DS.id });
    expect(rs.status).toBe(201);
    expect(rs.body.data.attachment.court.isActive).toBe(false);
    const json = JSON.stringify([r.body, rx.body, rs.body]);
    expect(json).not.toContain(w.KA.user.email);
    expect(json).not.toContain("Nguyễn Khách An");
    expect(json).not.toContain("0901234567");
  });
});

describe("tasks TC-018, TC-019: tiêu đề, mô tả", () => {
  it.each([
    [{}, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "" }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "   " }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "ab" }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "  ab  " }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "a".repeat(121) }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "😀".repeat(61) }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: 123 }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: null }, "Tiêu đề từ 3 đến 120 ký tự"],
    [{ title: "Abc\u0000" }, "Tiêu đề chứa ký tự không hợp lệ"],
    [{ title: "Abc‮" }, "Tiêu đề chứa ký tự không hợp lệ"],
    [{ title: "Abc\nDef" }, "Tiêu đề chứa ký tự không hợp lệ"],
  ])("tasks TC-018: %j → 400 %s", async (body, message) => {
    const before = await count();
    const res = await CR(w.QL.cookie, body);
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([{ field: "title", message }]);
    expect(await count()).toBe(before);
  });

  it("tasks TC-018: biên hợp lệ, gộp khoảng trắng, NFC, emoji .length (Q-QA-11)", async () => {
    expect((await CR(w.QL.cookie, { title: "abc" })).status).toBe(201);
    expect((await CR(w.QL.cookie, { title: "a".repeat(120) })).status).toBe(201);
    const spaced = await CR(w.QL.cookie, { title: "  Thay   lưới\tsân  " });
    expect(spaced.body.data.title).toBe("Thay lưới sân");
    const nfd = await CR(w.QL.cookie, { title: "Thay lưới".normalize("NFD") });
    expect(nfd.body.data.title).toBe("Thay lưới".normalize("NFC"));
    expect((await CR(w.QL.cookie, { title: "😀".repeat(60) })).status).toBe(201);
  });

  it("tasks TC-019: mô tả – null hoá, giữ xuống dòng, 2.000 / 2.001, ký tự cấm, HTML nguyên văn", async () => {
    for (const description of [undefined, null, "", "   "]) {
      const r = await CR(w.QL.cookie, {
        title: "Abc",
        ...(description === undefined ? {} : { description }),
      });
      expect(r.status).toBe(201);
      expect(r.body.data.description).toBeNull();
    }
    expect((await CR(w.QL.cookie, { title: "Abc", description: "x".repeat(2000) })).status).toBe(
      201,
    );
    const crlf = await CR(w.QL.cookie, { title: "Abc", description: "Dòng 1\r\nDòng 2" });
    expect(crlf.body.data.description).toBe("Dòng 1\nDòng 2");
    const trimmed = await CR(w.QL.cookie, { title: "Abc", description: "  \nA\n  " });
    expect(trimmed.body.data.description).toBe("A");
    const tab = await CR(w.QL.cookie, { title: "Abc", description: "a\tb" });
    expect(tab.status).toBe(201);
    const html = await CR(w.QL.cookie, { title: "Abc", description: "<b>x</b>" });
    expect(html.body.data.description).toBe("<b>x</b>");
    const before = await count();
    const tooLong = await CR(w.QL.cookie, { title: "Abc", description: "x".repeat(2001) });
    expect(detailsOf(tooLong)).toEqual([
      { field: "description", message: "Mô tả tối đa 2.000 ký tự" },
    ]);
    for (const bad of ["a\u0007b", "a‮b", "á̂̃̄̅"]) {
      const r = await CR(w.QL.cookie, { title: "Abc", description: bad });
      expect(detailsOf(r)).toEqual([
        { field: "description", message: "Mô tả chứa ký tự không hợp lệ" },
      ]);
    }
    expect(await count()).toBe(before);
  });
});

describe("tasks TC-020: hạn", () => {
  const due = (ms: number) => plus(N0, ms).toISOString();
  it.each([
    [due(-15 * MINUTE), "Hạn phải sau thời điểm hiện tại"],
    ["2026-11-24T09:00:00+07:00", "Hạn phải sau thời điểm hiện tại"],
    [due(90 * DAY + 15 * MINUTE), "Hạn không được xa quá 90 ngày"],
    ["2026-11-24T10:10:00Z", "Hạn theo bước 15 phút"],
    ["2026-11-24T10:15:30Z", "Hạn theo bước 15 phút"],
    ["2026-11-24T10:15:00.500Z", "Hạn theo bước 15 phút"],
    ["2026-11-24T17:00:00", "Hạn không hợp lệ"],
    ["24/11/2026 17:00", "Hạn không hợp lệ"],
  ])("%s → 400 %s", async (dueAt, message) => {
    const before = await count();
    const res = await CR(w.QL.cookie, { title: "Abc", dueAt });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([{ field: "dueAt", message }]);
    expect(await count()).toBe(before);
  });

  it("N0 + 15', đúng + 90 ngày → 201; Z và +07:00 cùng UTC; null / vắng → không hạn", async () => {
    expect((await CR(w.QL.cookie, { title: "Abc", dueAt: due(15 * MINUTE) })).status).toBe(201);
    expect((await CR(w.QL.cookie, { title: "Abc", dueAt: due(90 * DAY) })).status).toBe(201);
    const z = await CR(w.QL.cookie, { title: "Abc", dueAt: "2026-11-24T10:00:00Z" });
    const vnz = await CR(w.QL.cookie, { title: "Abc", dueAt: "2026-11-24T17:00:00+07:00" });
    expect(z.body.data.dueAt).toBe(vnz.body.data.dueAt);
    expect((await CR(w.QL.cookie, { title: "Abc", dueAt: null })).body.data.dueAt).toBeNull();
    expect((await CR(w.QL.cookie, { title: "Abc" })).body.data.dueAt).toBeNull();
  });
});

describe("tasks TC-021..TC-024: gắn kèm, người làm, giới hạn", () => {
  it("tasks TC-021: sân và đơn cùng lúc → 400 bookingId", async () => {
    const both = await CR(w.QL.cookie, { title: "Abc", courtId: w.A1.id, bookingId: w.DA.id });
    expect(both.status).toBe(400);
    expect(detailsOf(both)).toEqual([
      { field: "bookingId", message: "Chỉ gắn một sân hoặc một đơn" },
    ]);
    const a1 = await CR(w.QL.cookie, { title: "Abc", courtId: w.A1.id, bookingId: null });
    expect(a1.body.data.attachment.court.id).toBe(w.A1.id);
    const none = await CR(w.QL.cookie, { title: "Abc", courtId: null, bookingId: null });
    expect(none.body.data.attachment).toBeNull();
  });

  it.each([
    ["courtId", () => MISSING_ID, "TASK_COURT_NOT_FOUND", "Không tìm thấy sân"],
    ["courtId", () => w.A3.id, "TASK_COURT_INACTIVE", "Sân đang ngừng hoạt động"],
    ["courtId", () => w.X1.id, "TASK_COURT_INACTIVE", "Sân đang ngừng hoạt động"],
    ["bookingId", () => MISSING_ID, "TASK_BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân"],
    ["bookingId", () => w.DC.id, "TASK_BOOKING_CANCELLED", "Đơn đã bị huỷ, không gắn được"],
  ])("tasks TC-022: %s sai → 422 %s", async (key, id, code, message) => {
    const res = await CR(w.QL.cookie, { title: "Abc", [key]: id() });
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: { code, message } });
    expect(await count()).toBe(0);
  });

  it("tasks TC-023: người làm sai → 422; hợp lệ theo cụm", async () => {
    const invalid = [w.NV3, w.KA, w.QL, w.QLD].map((p) => p.user.id);
    for (const assigneeId of [...invalid, MISSING_ID, w.NV2.user.id]) {
      const res = await CR(w.QL.cookie, { title: "Abc", courtId: w.A1.id, assigneeId });
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual({
        code: "TASK_ASSIGNEE_INVALID",
        message: "Nhân viên không hợp lệ hoặc không làm ở cụm sân này",
      });
    }
    expect(await count()).toBe(0);
    expect(
      (await CR(w.QL.cookie, { title: "Abc", courtId: w.A1.id, assigneeId: w.NV4.user.id })).status,
    ).toBe(201);
    expect((await CR(w.QL.cookie, { title: "Abc", assigneeId: w.NV2.user.id })).status).toBe(201);
    expect(
      (await CR(w.QL.cookie, { title: "Abc", bookingId: w.DA.id, assigneeId: w.NV2.user.id }))
        .status,
    ).toBe(422);
    expect(
      (await CR(w.QL.cookie, { title: "Abc", bookingId: w.DX.id, assigneeId: w.NV1.user.id }))
        .status,
    ).toBe(422);
  });

  it("tasks TC-024: giới hạn 500 việc chưa Xong (Xong không tính)", async () => {
    const rows = Array.from({ length: 499 }, (_, i) => ({
      title: `Mở ${i}`,
      status: NEW,
      createdById: w.QL.user.id,
      position: i * 1024,
    }));
    await mkTasks(rows);
    await mkTasks(
      Array.from({ length: 50 }, (_, i) => ({
        title: `Xong ${i}`,
        status: DONE,
        assigneeId: w.NV1.user.id,
        createdById: w.QL.user.id,
        completedAt: plus(N0, -i * MINUTE - MINUTE),
      })),
    );
    const first = await CR(w.QL.cookie, { title: "Việc 500" });
    expect(first.status).toBe(201);
    expect((await BL(w.QL.cookie)).body.data.openTotal).toBe(500);
    const second = await CR(w.QL.cookie, { title: "Việc 501" });
    expect(second.status).toBe(422);
    expect(second.body.error).toEqual({
      code: "TASK_LIMIT_REACHED",
      message: "Đã đạt giới hạn 500 công việc chưa xong",
    });
    expect(await prisma.task.count({ where: { status: { not: DONE } } })).toBe(500);
    await prisma.task.delete({ where: { id: first.body.data.id } });
    expect((await CR(w.QL.cookie, { title: "Việc 500 lại" })).status).toBe(201);
  });
});

describe("tasks TC-025, TC-027, TC-105: mass assignment, kiểu dữ liệu, prototype", () => {
  it.each([
    { status: "DONE" },
    { position: -99999 },
    { createdById: 1 },
    { version: 5 },
    { completedAt: "2026-11-24T10:00:00Z" },
    { id: 1 },
    { createdAt: "2026-11-24T10:00:00Z" },
    { assignee: {} },
  ])("tasks TC-025: %j → 400 trường không được phép", async (extra) => {
    const res = await CR(w.QL.cookie, { title: "Abc", ...extra });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: "", message: "Dữ liệu có trường không được phép" },
    ]);
    expect(await count()).toBe(0);
  });

  it("tasks TC-025, TC-105: __proto__ JSON thô → 400; việc tạo sau vẫn NEW; Object.prototype sạch", async () => {
    const raw = await CR(w.QL.cookie)
      .set("Content-Type", "application/json")
      .send('{"__proto__":{"status":"DONE"},"title":"Abc"}');
    expect(raw.status).toBe(400);
    const ok = await CR(w.QL.cookie, { title: "Abc" });
    expect(ok.body.data.status).toBe(NEW);
    expect(({} as Record<string, unknown>)["status"]).toBeUndefined();
    const created = await prisma.task.findUniqueOrThrow({ where: { id: ok.body.data.id } });
    expect(created.createdById).toBe(w.QL.user.id);
  });

  it.each(["1", 0, -1, 1.5, 2147483648, true])(
    "tasks TC-027: mã = %j → 400 đúng field",
    async (v) => {
      for (const key of ["courtId", "bookingId", "assigneeId"]) {
        const res = await CR(w.QL.cookie, { title: "Abc", [key]: v });
        expect(res.status).toBe(400);
        expect(detailsOf(res).map((d) => d.field)).toEqual([key]);
      }
      expect(await count()).toBe(0);
    },
  );

  it("tasks TC-027: body mảng / không phải JSON / quá lớn", async () => {
    expect((await CR(w.QL.cookie, [])).status).toBe(400);
    const notJson = await CR(w.QL.cookie).set("Content-Type", "application/json").send("{abc");
    expect(notJson.status).toBe(400);
    const big = await CR(w.QL.cookie, { title: "Abc", description: "x".repeat(110_000) });
    expect(big.status).toBe(413);
    expect(await count()).toBe(0);
  });
});

describe("tasks TC-026: nội dung HTML trả nguyên văn (JSON)", () => {
  it("API không lọc / không đổi; MY cũng nguyên văn", async () => {
    const title = "<img src=x onerror=alert(1)>";
    const description = "<script>alert(1)</script>\n**đậm**";
    const res = await CR(w.QL.cookie, { title, description });
    expect(res.status).toBe(201);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body.data).toMatchObject({ title, description });
    const up = await UP(w.QL.cookie, res.body.data.id, { version: 0, assigneeId: w.NV2.user.id });
    expect(up.status).toBe(200);
    const my = await MY(w.NV2.cookie);
    expect(my.body.data.ASSIGNED[0]).toMatchObject({ title, description });
  });
});
