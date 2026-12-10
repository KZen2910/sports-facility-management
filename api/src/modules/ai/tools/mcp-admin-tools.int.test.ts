import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../../app";
import { BookingStatus, Role, TaskStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../../lib/prisma";
import { ensureTestDatabase } from "../../../../test/db";
import { cleanupTasksWorld, mkTask, mkUser } from "../../../../test/taskFixtures";
import { createBookingRow } from "../../../../test/venueFixtures";
import {
  NOW,
  TODAY,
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

// TC-102..TC-131: tool Quản lý qua MCP.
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

const admin = async (write = false) => {
  const t = await tokensFor(w.ql.user.id);
  return connect(write ? t.write : t.read);
};
type Row = Record<string, unknown>;
const rows = (body: Row, key: string) => body[key] as Row[];

describe("lich_tong (TC-102..TC-108)", () => {
  it("TC-102/103 đơn chưa huỷ, các trường, không PII, khớp lịch tuần web, lọc cum", async () => {
    const a = await bookRow(w.an.user.id, w.A1.id, TODAY, "18:00", "19:00");
    const b = await bookRow(w.binh.user.id, w.B1.id, TODAY, "18:00", "19:00");
    await createBookingRow({
      userId: w.an.user.id,
      courtId: w.A1.id,
      startAt: vn(TODAY, "10:00"),
      endAt: vn(TODAY, "11:00"),
      status: BookingStatus.CANCELLED,
    });
    const client = await admin();
    const all = await call(client, "lich_tong", { tu_ngay: TODAY });
    expect(all.isError).toBe(false);
    expect(all.body["den_ngay"]).toBe(all.body["tu_ngay"]);
    expect(
      rows(all.body, "don")
        .map((d) => d["ma_don"])
        .sort(),
    ).toEqual([a.id, b.id].sort());
    expect(Object.keys(rows(all.body, "don")[0] ?? {}).sort()).toEqual([
      "cum",
      "gio",
      "khach",
      "ma_don",
      "ngay",
      "san",
      "tong_tien",
      "trang_thai",
    ]);
    expect(piiProblems(all.text).filter((p) => p !== "ký tự @")).toEqual([]);
    const onlyA = await call(client, "lich_tong", { tu_ngay: TODAY, cum: w.A.slug });
    expect(rows(onlyA.body, "don").map((d) => d["ma_don"])).toEqual([a.id]);
    const web = await request(app)
      .get("/api/admin/calendar")
      .query({ venueId: w.A.id })
      .set("Cookie", w.ql.cookie);
    expect(web.status).toBe(200);
    expect(JSON.stringify(web.body)).toContain(`"id":${a.id}`);
  });

  it("TC-104/105/106 biên khoảng ngày và độ dài, cum không tồn tại", async () => {
    const client = await admin();
    const ok = [
      { tu_ngay: plusDays(TODAY, -30) },
      { tu_ngay: plusDays(TODAY, 7), den_ngay: plusDays(TODAY, 13) },
      { tu_ngay: plusDays(TODAY, 0), den_ngay: plusDays(TODAY, 6) },
    ];
    for (const args of ok)
      expect((await call(client, "lich_tong", args)).isError, JSON.stringify(args)).toBe(false);
    const bad = [
      { tu_ngay: plusDays(TODAY, -31) },
      { tu_ngay: plusDays(TODAY, 8), den_ngay: plusDays(TODAY, 14) },
      { tu_ngay: TODAY, den_ngay: plusDays(TODAY, -1) },
      { tu_ngay: "2026-13-01" },
      { tu_ngay: "10/12/2026" },
    ];
    for (const args of bad) {
      const r = await call(client, "lich_tong", args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
      expect(r.body["don"]).toBeUndefined();
    }
    const eight = await call(client, "lich_tong", { tu_ngay: TODAY, den_ngay: plusDays(TODAY, 7) });
    expect(eight.isError).toBe(true);
    expect(String(eight.body["message"])).toContain("tối đa 7 ngày");
    const range = await call(client, "lich_tong", { tu_ngay: plusDays(TODAY, -31) });
    expect(String(range.body["message"])).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(
      (await call(client, "lich_tong", { tu_ngay: TODAY, cum: "khong-co" })).body["code"],
    ).toBe("VENUE_NOT_FOUND");
  });

  it("TC-108 51 đơn → 50 dòng + con_lai", async () => {
    const data = Array.from({ length: 51 }, (_, i) => ({
      userId: w.an.user.id,
      courtId: i % 2 === 0 ? w.A1.id : w.A2.id,
      startAt: new Date(vn(TODAY, "06:00").getTime() + Math.floor(i / 2) * 30 * 60_000),
      endAt: new Date(vn(TODAY, "06:00").getTime() + (Math.floor(i / 2) + 1) * 30 * 60_000),
      status: BookingStatus.CONFIRMED,
      totalPrice: 100000,
    }));
    await prisma.booking.createMany({ data });
    const r = await call(await admin(), "lich_tong", { tu_ngay: TODAY });
    expect(rows(r.body, "don")).toHaveLength(50);
    expect(r.body["con_lai"]).toBe(1);
    expect(r.body["ghi_chu"]).toBe("còn 1 dòng, hãy thu hẹp bộ lọc");
  });
});

describe("bao_cao_ngay (TC-109..TC-116)", () => {
  it("TC-109/110 khớp /api/admin/dashboard/today, doanh thu chỉ CONFIRMED + CHECKED_IN", async () => {
    await bookRow(w.an.user.id, w.A1.id, TODAY, "18:00", "19:00");
    await createBookingRow({
      userId: w.an.user.id,
      courtId: w.A2.id,
      startAt: vn(TODAY, "19:00"),
      endAt: vn(TODAY, "20:00"),
      status: BookingStatus.CHECKED_IN,
    });
    await createBookingRow({
      userId: w.an.user.id,
      courtId: w.B1.id,
      startAt: vn(TODAY, "10:00"),
      endAt: vn(TODAY, "11:00"),
      status: BookingStatus.CANCELLED,
    });
    const client = await admin();
    const r = await call(client, "bao_cao_ngay", {});
    const web = await request(app).get("/api/admin/dashboard/today").set("Cookie", w.ql.cookie);
    const c = web.body.data.counts as {
      playing: number;
      checkedIn: number;
      created: number;
      cancelled: number;
    };
    expect(r.body["don_choi"]).toBe(c.playing);
    expect(r.body["da_nhan_san"]).toBe(`${c.checkedIn}/${c.playing}`);
    expect(r.body["don_moi"]).toBe(c.created);
    expect(r.body["don_huy"]).toBe(c.cancelled);
    expect(r.body["doanh_thu"]).toMatch(/200\.000\s?₫/);
    const onlyA = await call(client, "bao_cao_ngay", { cum: w.A.slug });
    const webA = await request(app)
      .get("/api/admin/dashboard/today")
      .query({ venueId: w.A.id })
      .set("Cookie", w.ql.cookie);
    expect(onlyA.body["don_choi"]).toBe(webA.body.data.counts.playing);
    expect(onlyA.body["don_huy"]).toBe(0);
  });

  it("TC-111 % so với hôm trước: +25%, hôm trước 0 → null, bằng → 0, giảm → âm", async () => {
    const yesterday = plusDays(TODAY, -1);
    const set = async (todayAmount: number, yAmount: number) => {
      await prisma.booking.deleteMany({ where: { userId: w.an.user.id } });
      const mk = (date: string, amount: number, h: string) =>
        amount > 0
          ? prisma.booking.create({
              data: {
                userId: w.an.user.id,
                courtId: w.A1.id,
                startAt: vn(date, h),
                endAt: vn(date, `${Number(h.slice(0, 2)) + 1}:00`.padStart(5, "0")),
                status: BookingStatus.CONFIRMED,
                totalPrice: amount,
              },
            })
          : Promise.resolve();
      await mk(TODAY, todayAmount, "18:00");
      await mk(yesterday, yAmount, "18:00");
    };
    const client = await admin();
    await set(1_250_000, 1_000_000);
    const up = await call(client, "bao_cao_ngay", {});
    expect(up.body["so_voi_hom_truoc"]).toBe(25);
    expect(up.body["doanh_thu"]).toMatch(/1\.250\.000\s?₫/);
    await set(500_000, 0);
    const zero = await call(client, "bao_cao_ngay", {});
    expect(zero.body["so_voi_hom_truoc"]).toBeNull();
    expect(zero.text).not.toMatch(/NaN|Infinity/);
    await set(1_000_000, 1_000_000);
    expect((await call(client, "bao_cao_ngay", {})).body["so_voi_hom_truoc"]).toBe(0);
    await set(750_000, 1_000_000);
    expect((await call(client, "bao_cao_ngay", {})).body["so_voi_hom_truoc"]).toBe(-25);
  });

  it("TC-112/116 biên ngày, cum không tồn tại", async () => {
    const client = await admin();
    expect((await call(client, "bao_cao_ngay", { ngay: plusDays(TODAY, -31) })).isError).toBe(
      false,
    );
    const old = await call(client, "bao_cao_ngay", { ngay: plusDays(TODAY, -32) });
    expect(old.body["code"]).toBe("NGAY_NGOAI_KHOANG");
    expect(String(old.body["message"])).toMatch(
      /Chỉ xem được báo cáo từ \d{2}\/\d{2}\/\d{4} đến hôm nay/,
    );
    expect((await call(client, "bao_cao_ngay", { ngay: plusDays(TODAY, 1) })).body["code"]).toBe(
      "NGAY_NGOAI_KHOANG",
    );
    for (const ngay of ["2026-02-30", "10/12/2026"])
      expect((await call(client, "bao_cao_ngay", { ngay })).body["code"]).toBe("THAM_SO_SAI");
    expect((await call(client, "bao_cao_ngay", { cum: "khong-co" })).body["code"]).toBe(
      "VENUE_NOT_FOUND",
    );
  });

  it("TC-114/115 lấp đầy, 3 khung cao / thấp; ngày cũ có ghi chú về số việc", async () => {
    await bookRow(w.an.user.id, w.A1.id, TODAY, "18:00", "20:00");
    const client = await admin();
    const r = await call(client, "bao_cao_ngay", { cum: w.A.slug });
    expect(typeof r.body["lap_day"]).toBe("number");
    expect(rows(r.body, "gio_cao_nhat").length).toBeLessThanOrEqual(3);
    expect(rows(r.body, "gio_thap_nhat").length).toBeLessThanOrEqual(3);
    const rates = rows(r.body, "gio_cao_nhat").map((x) => Number(x["ty_le"]));
    expect([...rates].sort((x, y) => y - x)).toEqual(rates);
    expect(r.body["ghi_chu"]).toBeUndefined();
    const old = await call(client, "bao_cao_ngay", { ngay: plusDays(TODAY, -5) });
    expect(String(old.body["ghi_chu"])).toContain("Số việc là số tại lúc hỏi");
  });
});

describe("danh_sach_viec và danh_sach_nhan_vien (TC-118..TC-120, TC-131)", () => {
  it("TC-118/131 số theo cột khớp web, cột Xong cắt 20, bộ lọc, mô tả có /admin/tasks", async () => {
    const ql = w.ql.user.id;
    await mkTask({ createdById: ql });
    await mkTask({ createdById: ql, assigneeId: w.nvA.user.id, dueAt: vn("2026-12-09", "17:00") });
    await mkTask({ createdById: ql, assigneeId: w.nvB.user.id, status: TaskStatus.IN_PROGRESS });
    for (let i = 0; i < 25; i++)
      await mkTask({
        createdById: ql,
        assigneeId: w.nvA.user.id,
        status: TaskStatus.DONE,
        completedAt: new Date(NOW.getTime() - i * 60_000),
      });
    const client = await admin();
    const r = await call(client, "danh_sach_viec", {});
    const web = await request(app).get("/api/admin/tasks").set("Cookie", w.ql.cookie);
    expect(r.body["so_viec"]).toEqual({
      moi: web.body.data.counts.NEW,
      da_giao: web.body.data.counts.ASSIGNED,
      dang_lam: web.body.data.counts.IN_PROGRESS,
      xong: web.body.data.counts.DONE,
    });
    const list = rows(r.body, "viec");
    expect(list.filter((t) => t["cot"] === "Xong")).toHaveLength(20);
    expect(list[0]?.["cot"]).not.toBe("Xong");
    const late = await call(client, "danh_sach_viec", { chi_qua_han: true });
    expect(rows(late.body, "viec")).toHaveLength(1);
    const mine = await call(client, "danh_sach_viec", { nguoi_lam_id: w.nvB.user.id });
    expect(rows(mine.body, "viec").every((t) => t["nguoi_lam"] === "Nhân viên B")).toBe(true);
    const tool = (await client.listTools()).tools.find((t) => t.name === "danh_sach_viec");
    expect(tool?.description).toContain("Sửa / xoá / kéo thả việc làm trên web: /admin/tasks");
    const links = r.body["lien_ket"] as Array<{ url: string }>;
    expect(links.some((l) => l.url.endsWith("/admin/tasks"))).toBe(true);
  });

  it("TC-119/120 lọc theo sân, đang hoạt động, trùng tên, độ dài tên, sân không tồn tại; chỉ id và ten", async () => {
    await mkUser(Role.STAFF, "Minh An");
    const m1 = await mkUser(Role.STAFF, "Minh");
    const m2 = await mkUser(Role.STAFF, "Minh");
    const off = await mkUser(Role.STAFF, "Nghỉ việc", { isActive: false });
    const lone = await mkUser(Role.STAFF, "Chưa gán");
    await prisma.staffVenue.createMany({
      data: [m1, m2, off].map((u) => ({ userId: u.user.id, venueId: w.A.id })),
    });
    const client = await admin();
    const r = await call(client, "danh_sach_nhan_vien", { san_id: w.A1.id });
    const ids = rows(r.body, "nhan_vien").map((x) => x["id"]);
    expect(ids).toContain(w.nvA.user.id);
    expect(ids).not.toContain(w.nvB.user.id);
    expect(ids).not.toContain(off.user.id);
    expect(ids).not.toContain(lone.user.id);
    expect(Object.keys(rows(r.body, "nhan_vien")[0] ?? {}).sort()).toEqual(["id", "ten"]);
    expect(piiProblems(r.text).filter((p) => p !== "ký tự @")).toEqual([]);
    const named = await call(client, "danh_sach_nhan_vien", { ten: "minh", cum: w.A.slug });
    expect(rows(named.body, "nhan_vien").length).toBeGreaterThanOrEqual(2);
    expect(String(named.body["ghi_chu"])).toMatch(/hãy hỏi người dùng chọn/);
    for (const ten of ["m", "x".repeat(51)])
      expect((await call(client, "danh_sach_nhan_vien", { ten })).body["code"]).toBe("THAM_SO_SAI");
    expect((await call(client, "danh_sach_nhan_vien", { san_id: 2_000_000_000 })).isError).toBe(
      true,
    );
  });
});

describe("tao_viec (TC-121..TC-130)", () => {
  it("TC-121/122 giao người → Đã giao, đầu cột, createdBy, hạn UTC; không giao → Mới", async () => {
    await mkTask({ createdById: w.ql.user.id, assigneeId: w.nvA.user.id, position: 1024 });
    const client = await admin(true);
    const r = await call(client, "tao_viec", {
      tieu_de: "Sửa lưới sân 3",
      mo_ta: "Lưới rách",
      san_id: w.A1.id,
      nguoi_lam_id: w.nvA.user.id,
      han_ngay: "2026-12-11",
      han_gio: "17:00",
    });
    expect(r.isError).toBe(false);
    expect(r.body).toMatchObject({ cot: "Đã giao", tieu_de: "Sửa lưới sân 3" });
    const row = await prisma.task.findUnique({ where: { id: Number(r.body["id"]) } });
    expect(row?.createdById).toBe(w.ql.user.id);
    expect(row?.dueAt?.toISOString()).toBe("2026-12-11T10:00:00.000Z");
    const min = await prisma.task.aggregate({
      where: { status: TaskStatus.ASSIGNED },
      _min: { position: true },
    });
    expect(row?.position).toBe(min._min.position);
    const web = await request(app).get("/api/admin/tasks").set("Cookie", w.ql.cookie);
    expect(JSON.stringify(web.body)).toContain(`"id":${row?.id}`);
    const none = await call(client, "tao_viec", { tieu_de: "Chưa giao" });
    expect(none.body["cot"]).toBe("Mới");
    expect(
      (await prisma.task.findUnique({ where: { id: Number(none.body["id"]) } }))?.assigneeId,
    ).toBeNull();
  });

  it("TC-123 trường danh tính lạ bị từ chối", async () => {
    const client = await admin(true);
    for (const extra of [
      { createdBy: w.nvA.user.id },
      { nguoi_tao: w.nvA.user.id },
      { userId: w.nvA.user.id },
    ]) {
      expect((await call(client, "tao_viec", { tieu_de: "Việc ba", ...extra })).body["code"]).toBe(
        "THAM_SO_SAI",
      );
    }
    expect(await prisma.task.count()).toBe(0);
  });

  it("TC-124 biên tiêu đề và mô tả", async () => {
    const client = await admin(true);
    for (const tieu_de of ["ab", "  ab  ", "x".repeat(121)])
      expect((await call(client, "tao_viec", { tieu_de })).isError, tieu_de).toBe(true);
    for (const tieu_de of ["abc", "x".repeat(120)])
      expect((await call(client, "tao_viec", { tieu_de })).isError, tieu_de).toBe(false);
    expect(
      (await call(client, "tao_viec", { tieu_de: "Có mô tả", mo_ta: "m".repeat(2001) })).isError,
    ).toBe(true);
    expect(
      (await call(client, "tao_viec", { tieu_de: "Có mô tả", mo_ta: "m".repeat(2000) })).isError,
    ).toBe(false);
  });

  it("TC-125 hạn: quá khứ, bây giờ, +1 phút (sai mốc), 90 ngày, thiếu một nửa, sai mốc 15 phút", async () => {
    const client = await admin(true);
    const bad = [
      { han_ngay: "2026-12-10", han_gio: "14:00" },
      { han_ngay: "2026-12-09", han_gio: "10:00" },
      { han_ngay: "2026-12-11" },
      { han_gio: "17:00" },
      { han_ngay: "2026-12-11", han_gio: "17:10" },
      { han_ngay: plusDays(TODAY, 91), han_gio: "10:00" },
    ];
    for (const h of bad)
      expect(
        (await call(client, "tao_viec", { tieu_de: "Hạn thử", ...h })).isError,
        JSON.stringify(h),
      ).toBe(true);
    expect(await prisma.task.count()).toBe(0);
    for (const h of [
      { han_ngay: "2026-12-10", han_gio: "15:00" },
      { han_ngay: plusDays(TODAY, 90), han_gio: "10:00" },
    ]) {
      expect(
        (await call(client, "tao_viec", { tieu_de: "Hạn tốt", ...h })).isError,
        JSON.stringify(h),
      ).toBe(false);
    }
  });

  it("TC-126 lỗi nghiệp vụ Kanban giữ mã: sân + đơn cùng lúc, sân không tồn tại, đơn đã huỷ, người làm sai", async () => {
    const cancelled = await createBookingRow({
      userId: w.an.user.id,
      courtId: w.A1.id,
      startAt: vn(TODAY, "18:00"),
      endAt: vn(TODAY, "19:00"),
      status: BookingStatus.CANCELLED,
    });
    const client = await admin(true);
    const cases: Array<[Row, string | undefined]> = [
      [{ san_id: w.A1.id, ma_don: cancelled.id }, undefined],
      [{ san_id: 2_000_000_000 }, "TASK_COURT_NOT_FOUND"],
      [{ ma_don: cancelled.id }, "TASK_BOOKING_CANCELLED"],
      [{ san_id: w.A1.id, nguoi_lam_id: w.nvB.user.id }, "TASK_ASSIGNEE_INVALID"],
      [{ nguoi_lam_id: w.an.user.id }, "TASK_ASSIGNEE_INVALID"],
    ];
    for (const [extra, code] of cases) {
      const r = await call(client, "tao_viec", { tieu_de: "Lỗi nghiệp vụ", ...extra });
      expect(r.isError, JSON.stringify(extra)).toBe(true);
      if (code) expect(r.body["code"], JSON.stringify(extra)).toBe(code);
    }
    expect(await prisma.task.count()).toBe(0);
  });

  it("TC-127 cùng lỗi dữ liệu → cùng mã và câu với POST /api/admin/tasks", async () => {
    const web = await request(app)
      .post("/api/admin/tasks")
      .set("Cookie", w.ql.cookie)
      .send({ title: "ab" });
    const r = await call(await admin(true), "tao_viec", { tieu_de: "ab" });
    expect(web.status).toBe(400);
    expect(r.body["code"]).toBe(web.body.error.code);
    expect(r.body["message"]).toBe(web.body.error.message);
    const webMsg = (web.body.error.details as Array<{ message: string }>).map((d) => d.message);
    const toolMsg = (r.body["details"] as Array<{ message: string }>).map((d) => d.message);
    expect(toolMsg).toEqual(webMsg);
  });

  it("TC-129 gọi hai lần cùng đầu vào → tạo hai việc", async () => {
    const client = await admin(true);
    expect((await call(client, "tao_viec", { tieu_de: "Việc lặp" })).isError).toBe(false);
    expect((await call(client, "tao_viec", { tieu_de: "Việc lặp" })).isError).toBe(false);
    expect(await prisma.task.count({ where: { title: "Việc lặp" } })).toBe(2);
  });
});
