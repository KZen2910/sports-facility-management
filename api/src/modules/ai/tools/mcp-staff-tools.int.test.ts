import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../../app";
import { env } from "../../../config/env";
import { BookingStatus, TaskStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../../lib/prisma";
import { ensureTestDatabase } from "../../../../test/db";
import { cleanupTasksWorld, assign, mkTask } from "../../../../test/taskFixtures";
import { createBookingRow, uid } from "../../../../test/venueFixtures";
import {
  NOW,
  TODAY,
  TOMORROW,
  bookRow,
  call,
  closeClients,
  connect,
  freezeNow,
  mcpWorld,
  piiProblems,
  plusDays,
  setMcpEnabled,
  stopServer,
  tokensFor,
  vn,
  type McpWorld,
} from "../../../../test/mcpFixtures";

// TC-082..TC-101: tool Nhân viên qua MCP (lich_san_hom_nay, viec_cua_toi, cap_nhat_viec).
let w: McpWorld;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  w = await mcpWorld();
});
afterEach(async () => {
  await closeClients();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupTasksWorld();
});
afterAll(async () => {
  await stopServer();
  await prisma.$disconnect();
});

const staff = async (userId = w.nvA.user.id, write = false) => {
  const t = await tokensFor(userId);
  return connect(write ? t.write : t.read);
};
type Cum = {
  ten: string;
  tong_don: number;
  da_nhan_san: number;
  don: Array<Record<string, unknown>>;
};

describe("lich_san_hom_nay (TC-082..TC-092)", () => {
  it("TC-082/083 chỉ đơn hôm nay chưa huỷ; định dạng; không PII", async () => {
    const khach = w.an.user.id;
    const b1 = await bookRow(khach, w.A1.id, TODAY, "18:00", "19:30");
    const b2 = await createBookingRow({
      userId: khach,
      courtId: w.A2.id,
      startAt: vn(TODAY, "20:00"),
      endAt: vn(TODAY, "21:00"),
      status: BookingStatus.CHECKED_IN,
    });
    await createBookingRow({
      userId: khach,
      courtId: w.A1.id,
      startAt: vn(TODAY, "10:00"),
      endAt: vn(TODAY, "11:00"),
      status: BookingStatus.CANCELLED,
    });
    await bookRow(khach, w.A1.id, TOMORROW, "18:00", "19:00");
    const r = await call(await staff(), "lich_san_hom_nay", {});
    expect(r.isError).toBe(false);
    const cum = (r.body["cum"] as Cum[])[0];
    expect(cum?.tong_don).toBe(2);
    expect(cum?.da_nhan_san).toBe(1);
    const don = cum?.don ?? [];
    expect(don.map((d) => d["ma_don"])).toEqual([b1.id, b2.id]);
    expect(don[0]).toMatchObject({
      san: "Sân 1",
      gio: "18:00–19:30",
      khach: "Khách An",
      dinh_ky: null,
    });
    expect(String(don[0]?.["tong_tien"])).toMatch(/₫/);
    expect(piiProblems(r.text).filter((p) => p !== "ký tự @")).toEqual([]);
    expect(r.text).not.toContain("0901234567");
  });

  it("TC-084 khớp GET /api/staff/venues/:slug/schedule", async () => {
    await bookRow(w.an.user.id, w.A1.id, TODAY, "18:00", "19:00");
    await bookRow(w.binh.user.id, w.A2.id, TODAY, "19:00", "20:00");
    const web = await request(app)
      .get(`/api/staff/venues/${w.A.slug}/schedule`)
      .set("Cookie", w.nvA.cookie);
    const webIds = (web.body.data.courts as Array<{ bookings: Array<{ id: number }> }>)
      .flatMap((c) => c.bookings.map((b) => b.id))
      .sort();
    const r = await call(await staff(), "lich_san_hom_nay", {});
    const ids = (r.body["cum"] as Cum[])
      .flatMap((c) => c.don.map((d) => d["ma_don"] as number))
      .sort();
    expect(ids).toEqual(webIds);
    expect((r.body["cum"] as Cum[])[0]?.da_nhan_san).toBe(web.body.data.summary.checkedIn);
  });

  it("TC-086 cum không được gán và cum không tồn tại: cùng lỗi", async () => {
    const client = await staff();
    const other = await call(client, "lich_san_hom_nay", { cum: w.B.slug });
    const missing = await call(client, "lich_san_hom_nay", { cum: "khong-ton-tai" });
    expect(other.isError && missing.isError).toBe(true);
    expect(other.body).toMatchObject({
      code: "CUM_KHONG_DUOC_GAN",
      message: "Bạn chỉ xem được lịch hôm nay của cụm được gán",
    });
    expect(missing.text).toBe(other.text);
  });

  it("TC-087 chỉ hôm nay: hôm qua / ngày mai CHI_HOM_NAY, định dạng sai THAM_SO_SAI", async () => {
    const client = await staff();
    expect((await call(client, "lich_san_hom_nay", { ngay: TODAY })).isError).toBe(false);
    for (const ngay of [plusDays(TODAY, -1), TOMORROW]) {
      expect((await call(client, "lich_san_hom_nay", { ngay })).body).toMatchObject({
        code: "CHI_HOM_NAY",
      });
    }
    for (const ngay of ["10/12/2026", "2026-02-30"]) {
      expect((await call(client, "lich_san_hom_nay", { ngay })).body).toMatchObject({
        code: "THAM_SO_SAI",
      });
    }
  });

  it("TC-088 chưa được gán cụm nào", async () => {
    const lone = w.nvB;
    await prisma.staffVenue.deleteMany({ where: { userId: lone.user.id } });
    const r = await call(await staff(lone.user.id), "lich_san_hom_nay", {});
    expect(r.isError).toBe(false);
    expect(r.body).toMatchObject({ cum: [], ghi_chu: "Bạn chưa được gán cụm sân nào" });
  });

  it("TC-089/090 quyền đọc từ DB mỗi lần; lọc theo cum", async () => {
    await assign(w.nvA.user.id, [w.B.id]);
    await bookRow(w.an.user.id, w.A1.id, TODAY, "18:00", "19:00");
    await bookRow(w.an.user.id, w.B1.id, TODAY, "18:00", "19:00");
    const client = await staff();
    expect(((await call(client, "lich_san_hom_nay", {})).body["cum"] as Cum[]).length).toBe(2);
    const onlyA = (await call(client, "lich_san_hom_nay", { cum: w.A.slug })).body["cum"] as Cum[];
    expect(onlyA.map((c) => c.ten)).toEqual([w.A.name]);
    await prisma.staffVenue.deleteMany({ where: { userId: w.nvA.user.id, venueId: w.A.id } });
    const after = (await call(client, "lich_san_hom_nay", {})).body["cum"] as Cum[];
    expect(after.map((c) => c.ten)).toEqual([w.B.name]);
    await assign(w.nvA.user.id, [w.A.id]);
    expect(((await call(client, "lich_san_hom_nay", {})).body["cum"] as Cum[]).length).toBe(2);
  });

  it("TC-091 biên 50 dòng: 50 đủ, 51 cắt còn 1", async () => {
    const rows = Array.from({ length: 51 }, (_, i) => ({
      userId: w.an.user.id,
      courtId: i % 2 === 0 ? w.A1.id : w.A2.id,
      startAt: new Date(vn(TODAY, "06:00").getTime() + Math.floor(i / 2) * 30 * 60_000),
      endAt: new Date(vn(TODAY, "06:00").getTime() + (Math.floor(i / 2) + 1) * 30 * 60_000),
      status: BookingStatus.CONFIRMED,
      totalPrice: 100000,
    }));
    await prisma.booking.createMany({ data: rows.slice(0, 50) });
    const client = await staff();
    const fifty = await call(client, "lich_san_hom_nay", {});
    expect((fifty.body["cum"] as Cum[])[0]?.don).toHaveLength(50);
    expect(fifty.body["con_lai"]).toBeUndefined();
    await prisma.booking.createMany({ data: rows.slice(50) });
    const cut = await call(client, "lich_san_hom_nay", {});
    expect((cut.body["cum"] as Cum[])[0]?.don).toHaveLength(50);
    expect(cut.body["con_lai"]).toBe(1);
    expect(cut.body["ghi_chu"]).toBe("còn 1 dòng, hãy thu hẹp bộ lọc");
  });

  it("TC-092 mô tả có đường dẫn check-in trên web; liên kết /staff tuyệt đối", async () => {
    const client = await staff();
    const tool = (await client.listTools()).tools.find((t) => t.name === "lich_san_hom_nay");
    expect(tool?.description).toContain("Check-in làm trên web: /staff");
    const r = await call(client, "lich_san_hom_nay", {});
    const links = r.body["lien_ket"] as Array<{ url: string }>;
    expect(links.some((l) => l.url === `${env.WEB_URL.replace(/\/$/, "")}/staff`)).toBe(true);
  });
});

describe("viec_cua_toi (TC-093..TC-095)", () => {
  it("TC-093/094 nhóm theo cột, tối đa 10 xong, không việc người khác / chưa giao; hạn VN, quá hạn, gắn với", async () => {
    const ql = w.ql.user.id;
    const me = w.nvA.user.id;
    const late = await mkTask({
      createdById: ql,
      assigneeId: me,
      title: "Quá hạn",
      dueAt: vn("2026-12-09", "17:00"),
    });
    await mkTask({
      createdById: ql,
      assigneeId: me,
      title: "Còn hạn",
      dueAt: vn("2026-12-11", "09:00"),
      courtId: w.A1.id,
    });
    await mkTask({ createdById: ql, assigneeId: me, status: TaskStatus.IN_PROGRESS });
    for (let i = 0; i < 12; i++) {
      await mkTask({
        createdById: ql,
        assigneeId: me,
        status: TaskStatus.DONE,
        completedAt: new Date(NOW.getTime() - i * 60_000),
      });
    }
    await mkTask({ createdById: ql }); // NEW không giao
    for (let i = 0; i < 3; i++) await mkTask({ createdById: ql, assigneeId: w.nvB.user.id });
    const r = await call(await staff(), "viec_cua_toi", {});
    const b = r.body as Record<string, Array<Record<string, unknown>>>;
    expect(b["da_giao"]).toHaveLength(2);
    expect(b["dang_lam"]).toHaveLength(1);
    expect(b["xong"]).toHaveLength(10);
    const first = b["da_giao"]?.find((t) => t["tieu_de"] === "Quá hạn");
    expect(first).toMatchObject({
      id: late.id,
      phien_ban: late.version,
      han: "09/12/2026 17:00",
      qua_han: true,
    });
    expect(Object.keys(first ?? {})).toEqual(
      expect.arrayContaining([
        "id",
        "phien_ban",
        "tieu_de",
        "trang_thai",
        "han",
        "qua_han",
        "gan_voi",
      ]),
    );
    const near = b["da_giao"]?.find((t) => t["tieu_de"] === "Còn hạn");
    expect(String(near?.["gan_voi"])).toContain("Sân 1");
    expect(near?.["qua_han"]).toBe(false);
    expect(first?.["gan_voi"]).toBeNull();
  });

  it("TC-095 chưa có việc → 3 mảng rỗng", async () => {
    const r = await call(await staff(), "viec_cua_toi", {});
    expect(r.body).toMatchObject({ da_giao: [], dang_lam: [], xong: [] });
  });
});

describe("cap_nhat_viec (TC-096..TC-101)", () => {
  const mine = () => mkTask({ createdById: w.ql.user.id, assigneeId: w.nvA.user.id });

  it("TC-096 ASSIGNED → dang_lam → xong dùng phien_ban mỗi bước", async () => {
    const t = await mine();
    const client = await staff(w.nvA.user.id, true);
    let version = t.version;
    for (const trang_thai of ["dang_lam", "xong"] as const) {
      const r = await call(client, "cap_nhat_viec", {
        viec_id: t.id,
        trang_thai,
        phien_ban: version,
      });
      expect(r.isError, trang_thai).toBe(false);
      version = Number((r.body as Record<string, unknown>)["phien_ban"]);
      expect(version).toBeGreaterThan(t.version);
    }
    const row = await prisma.task.findUnique({ where: { id: t.id } });
    expect(row?.status).toBe(TaskStatus.DONE);
    expect(row?.version).toBe(version);
  });

  it("TC-097 phien_ban cũ và gọi lặp → TASK_CHANGED, không chuyển hai bước", async () => {
    const t = await mine();
    const client = await staff(w.nvA.user.id, true);
    await prisma.task.update({ where: { id: t.id }, data: { version: { increment: 1 } } });
    const stale = await call(client, "cap_nhat_viec", {
      viec_id: t.id,
      trang_thai: "dang_lam",
      phien_ban: t.version,
    });
    expect(stale.body).toEqual({
      code: "TASK_CHANGED",
      message: "Công việc vừa được người khác cập nhật, hãy xem lại việc của tôi",
    });
    const fresh = await prisma.task.findUnique({ where: { id: t.id } });
    const ok = await call(client, "cap_nhat_viec", {
      viec_id: t.id,
      trang_thai: "dang_lam",
      phien_ban: fresh?.version ?? 0,
    });
    expect(ok.isError).toBe(false);
    for (let i = 0; i < 2; i++) {
      const again = await call(client, "cap_nhat_viec", {
        viec_id: t.id,
        trang_thai: "xong",
        phien_ban: fresh?.version ?? 0,
      });
      expect(again.body).toMatchObject({ code: "TASK_CHANGED" });
    }
    expect((await prisma.task.findUnique({ where: { id: t.id } }))?.status).toBe(
      TaskStatus.IN_PROGRESS,
    );
  });

  it("TC-099 việc của người khác / không tồn tại: cùng TASK_NOT_FOUND, việc không đổi", async () => {
    const theirs = await mkTask({ createdById: w.ql.user.id, assigneeId: w.nvB.user.id });
    const client = await staff(w.nvA.user.id, true);
    const a = await call(client, "cap_nhat_viec", {
      viec_id: theirs.id,
      trang_thai: "dang_lam",
      phien_ban: theirs.version,
    });
    const b = await call(client, "cap_nhat_viec", {
      viec_id: 2_000_000_000,
      trang_thai: "dang_lam",
      phien_ban: 0,
    });
    expect(a.body).toEqual({ code: "TASK_NOT_FOUND", message: "Không tìm thấy công việc" });
    expect(b.text).toBe(a.text);
    expect((await prisma.task.findUnique({ where: { id: theirs.id } }))?.status).toBe(
      TaskStatus.ASSIGNED,
    );
  });

  it("TC-100 tham số sai THAM_SO_SAI; bước chuyển sai TASK_TRANSITION_INVALID; không ghi", async () => {
    const t = await mine();
    const done = await mkTask({
      createdById: w.ql.user.id,
      assigneeId: w.nvA.user.id,
      status: TaskStatus.DONE,
    });
    const client = await staff(w.nvA.user.id, true);
    for (const args of [
      { viec_id: t.id, trang_thai: "moi", phien_ban: 0 },
      { viec_id: t.id, trang_thai: "xong_roi", phien_ban: 0 },
      { viec_id: t.id, trang_thai: "", phien_ban: 0 },
      { viec_id: 0, trang_thai: "xong", phien_ban: 0 },
      { viec_id: -1, trang_thai: "xong", phien_ban: 0 },
      { viec_id: 1.5, trang_thai: "xong", phien_ban: 0 },
      { viec_id: "abc", trang_thai: "xong", phien_ban: 0 },
      { viec_id: t.id, trang_thai: "xong", phien_ban: -1 },
      { viec_id: t.id, trang_thai: "xong", phien_ban: 1.5 },
      { viec_id: t.id, trang_thai: "xong" },
    ]) {
      expect((await call(client, "cap_nhat_viec", args)).body, JSON.stringify(args)).toMatchObject({
        code: "THAM_SO_SAI",
      });
    }
    const back = await call(client, "cap_nhat_viec", {
      viec_id: done.id,
      trang_thai: "da_giao",
      phien_ban: done.version,
    });
    expect(back.isError).toBe(true);
    expect(back.body["code"]).toBe("TASK_TRANSITION_INVALID");
    expect((await prisma.task.findUnique({ where: { id: t.id } }))?.version).toBe(t.version);
    expect((await prisma.task.findUnique({ where: { id: done.id } }))?.status).toBe(
      TaskStatus.DONE,
    );
  });
});

void uid;
