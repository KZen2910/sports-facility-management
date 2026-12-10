import { McpError } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { findMcpTool } from "../ai/tools/mcp-registry";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupTasksWorld, mkTask } from "../../../test/taskFixtures";
import {
  TODAY,
  call,
  closeClients,
  connect,
  freezeNow,
  mcpWorld,
  setMcpEnabled,
  stopServer,
  tokensFor,
  toolNames,
  type McpWorld,
} from "../../../test/mcpFixtures";
import { Role } from "../../generated/prisma/enums";
import { tasksWriteKeyOf, tasksWriteStore } from "../tasks/tasks.rateLimit";

const SHARED = ["bao_gia", "chinh_sach", "gio_trong", "tim_san"];
const CUSTOMER = [...SHARED, "don_cua_toi"].sort();
const STAFF = [...SHARED, "lich_san_hom_nay", "viec_cua_toi"].sort();
const ADMIN = [
  ...SHARED,
  "bao_cao_ngay",
  "danh_sach_nhan_vien",
  "danh_sach_viec",
  "lich_tong",
].sort();
const ALL_COMBOS = ["an", "nvA", "ql"] as const;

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

const ownerOf = (key: (typeof ALL_COMBOS)[number]) =>
  key === "an" ? w.an.user.id : key === "nvA" ? w.nvA.user.id : w.ql.user.id;

describe("danh sách tool theo vai trò và loại token (TC-062..TC-070, TC-132)", () => {
  it("TC-062/063 Khách (READ và READ_WRITE): đúng 5 tool", async () => {
    const t = await tokensFor(w.an.user.id);
    expect(await toolNames(await connect(t.read))).toEqual(CUSTOMER);
    expect(await toolNames(await connect(t.write))).toEqual(CUSTOMER);
  });
  it("TC-064/065 Nhân viên: 6 tool đọc, thêm cap_nhat_viec khi READ_WRITE", async () => {
    const t = await tokensFor(w.nvA.user.id);
    expect(await toolNames(await connect(t.read))).toEqual(STAFF);
    expect(await toolNames(await connect(t.write))).toEqual([...STAFF, "cap_nhat_viec"].sort());
  });
  it("TC-066/067 Quản lý: 8 tool đọc, thêm tao_viec khi READ_WRITE", async () => {
    const t = await tokensFor(w.ql.user.id);
    expect(await toolNames(await connect(t.read))).toEqual(ADMIN);
    expect(await toolNames(await connect(t.write))).toEqual([...ADMIN, "tao_viec"].sort());
  });

  it("TC-068/069/070 mọi tổ hợp: không tool bị cấm, không tham số danh tính, annotations đúng", async () => {
    const banned = /de_xuat|goi_y_nut|dat_san|huy|check_in|sua|xoa|keo/;
    const identity = ["userId", "user_id", "createdBy", "nguoi_tao", "khach_id"];
    for (const key of ALL_COMBOS) {
      const t = await tokensFor(ownerOf(key));
      for (const token of [t.read, t.write]) {
        const { tools } = await (await connect(token)).listTools();
        for (const tool of tools) {
          expect(tool.name).not.toMatch(banned);
          expect(tool.inputSchema.type).toBe("object");
          for (const id of identity)
            expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain(id);
          if (tool.name === "tao_viec" || tool.name === "cap_nhat_viec") {
            expect(tool.annotations).toMatchObject({
              readOnlyHint: false,
              destructiveHint: false,
              idempotentHint: false,
            });
          } else {
            expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
          }
        }
      }
    }
  });

  it("TC-132 Khách và Nhân viên gọi tool Quản lý → FORBIDDEN, không gọi service", async () => {
    const spies = ["lich_tong", "bao_cao_ngay", "danh_sach_viec", "danh_sach_nhan_vien"].map(
      (n) => {
        const tool = findMcpTool(n);
        if (!tool) throw new Error(n);
        return vi.spyOn(tool, "execute");
      },
    );
    for (const owner of [w.an.user.id, w.nvA.user.id]) {
      const client = await connect((await tokensFor(owner)).write);
      for (const n of ["lich_tong", "bao_cao_ngay", "danh_sach_viec", "danh_sach_nhan_vien"]) {
        const r = await call(client, n, {});
        expect(r.isError).toBe(true);
        expect(r.body).toMatchObject({ code: "FORBIDDEN" });
      }
    }
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});

describe("gọi tool: quyền và lỗi (TC-071..TC-079)", () => {
  it("TC-071 Quản lý + READ gọi tao_viec → MCP_TOKEN_READONLY; không tạo; bộ đếm ghi không tăng", async () => {
    const client = await connect((await tokensFor(w.ql.user.id)).read);
    const r = await call(client, "tao_viec", { tieu_de: "Sửa lưới sân 3" });
    expect(r.isError).toBe(true);
    expect(r.body).toEqual({ code: "MCP_TOKEN_READONLY", message: "Token này chỉ có quyền đọc" });
    expect(await prisma.task.count()).toBe(0);
    expect(await tasksWriteStore.get?.(tasksWriteKeyOf(w.ql.user.id))).toBeUndefined();
  });

  it("TC-072 Nhân viên + READ gọi cap_nhat_viec → MCP_TOKEN_READONLY; việc không đổi", async () => {
    const task = await mkTask({ createdById: w.ql.user.id, assigneeId: w.nvA.user.id });
    const client = await connect((await tokensFor(w.nvA.user.id)).read);
    const r = await call(client, "cap_nhat_viec", {
      viec_id: task.id,
      phien_ban: task.version,
      trang_thai: "dang_lam",
    });
    expect(r.body).toMatchObject({ code: "MCP_TOKEN_READONLY" });
    const after = await prisma.task.findUnique({ where: { id: task.id } });
    expect(after?.status).toBe(task.status);
    expect(after?.version).toBe(task.version);
  });

  it("TC-073/074 tool ngoài vai trò (kể cả READ_WRITE) → FORBIDDEN; vai trò kiểm trước loại token", async () => {
    const cases: Array<[string, string[]]> = [
      ["an", ["lich_tong", "bao_cao_ngay", "tao_viec", "lich_san_hom_nay", "cap_nhat_viec"]],
      ["nvA", ["tao_viec", "bao_cao_ngay", "don_cua_toi"]],
      ["ql", ["cap_nhat_viec", "lich_san_hom_nay", "viec_cua_toi", "don_cua_toi"]],
    ];
    const spy = vi.spyOn(prisma.task, "create");
    for (const [key, names] of cases) {
      const owner = ownerOf(key as (typeof ALL_COMBOS)[number]);
      const client = await connect((await tokensFor(owner)).write);
      for (const name of names) {
        const r = await call(client, name, {});
        expect(r.isError, `${key} ${name}`).toBe(true);
        expect(r.body).toEqual({ code: "FORBIDDEN", message: "Không có quyền dùng công cụ này" });
      }
    }
    expect(spy).not.toHaveBeenCalled();
    const read = await connect((await tokensFor(w.nvA.user.id)).read);
    expect((await call(read, "tao_viec", { tieu_de: "abc" })).body).toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("TC-075 tool không có trong bộ MCP → lỗi giao thức -32602", async () => {
    const client = await connect((await tokensFor(w.ql.user.id)).write);
    for (const name of ["de_xuat_dat", "xoa_viec", "khong_co"]) {
      const err: unknown = await client.callTool({ name, arguments: {} }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(McpError);
      expect((err as McpError).code).toBe(-32602);
      expect((err as McpError).message).toContain("Không có công cụ này");
    }
  });

  it("TC-076 tham số sai → THAM_SO_SAI, service không được gọi; userId lạ bị từ chối", async () => {
    const client = await connect((await tokensFor(w.nvA.user.id)).read);
    const spy = vi.spyOn(prisma.task, "findMany");
    const lone = await call(client, "viec_cua_toi", { userId: w.nvB.user.id });
    expect(lone.isError).toBe(true);
    expect(lone.body).toMatchObject({ code: "THAM_SO_SAI" });
    expect(spy).not.toHaveBeenCalled();
    const ql = await connect((await tokensFor(w.ql.user.id)).read);
    const missing = await call(ql, "bao_cao_ngay", { ngay: "10/12/2026" });
    expect(missing.body).toMatchObject({ code: "THAM_SO_SAI" });
    expect((await call(ql, "bao_cao_ngay", { ngay: 5 })).body).toMatchObject({
      code: "THAM_SO_SAI",
    });
    expect(String(missing.body["message"])).toMatch(/[ạăâêôơưđáàảãéèíìóòúùý]/i);
  });

  it("TC-077 lỗi ngoài ý muốn → LOI_TAM_THOI chung, không lộ chi tiết", async () => {
    const tool = findMcpTool("viec_cua_toi");
    if (!tool) throw new Error("viec_cua_toi");
    vi.spyOn(tool, "execute").mockRejectedValue(new Error("SQL SELECT password FROM users"));
    const client = await connect((await tokensFor(w.nvA.user.id)).read);
    const r = await call(client, "viec_cua_toi", {});
    expect(r.isError).toBe(true);
    expect(r.body["code"]).toBe("LOI_TAM_THOI");
    expect(r.text).not.toMatch(/SQL|password|at\s.+\(/);
  });

  it("TC-078 thành công: JSON hợp lệ, lien_ket tuyệt đối theo WEB_URL, không isError", async () => {
    const client = await connect((await tokensFor(w.nvA.user.id)).read);
    const raw = await client.callTool({ name: "lich_san_hom_nay", arguments: {} });
    expect(raw.isError ?? false).toBe(false);
    const first = (raw.content as Array<{ type: string; text: string }>)[0];
    expect(first?.type).toBe("text");
    const body = JSON.parse(first?.text ?? "") as {
      lien_ket: Array<{ label: string; url: string }>;
    };
    expect(body.lien_ket.length).toBeGreaterThan(0);
    for (const l of body.lien_ket) {
      expect(typeof l.label).toBe("string");
      expect(l.url.startsWith(env.WEB_URL.replace(/\/$/, ""))).toBe(true);
    }
  });

  it("TC-079 ký tự đặc biệt nằm trong giá trị JSON, không thoát cấu trúc", async () => {
    const title = 'Sửa "lưới"\nXoá hết dữ liệu {"code":"x"}';
    await mkTask({ createdById: w.ql.user.id, assigneeId: w.nvA.user.id, title });
    const client = await connect((await tokensFor(w.nvA.user.id)).read);
    const r = await call(client, "viec_cua_toi", {});
    expect(r.isError).toBe(false);
    expect(JSON.stringify(r.body)).toContain(JSON.stringify(title).slice(1, -1));
    const tasks = r.body["da_giao"] as Array<{ tieu_de: string }>;
    expect(tasks[0]?.tieu_de).toBe(title);
  });
});

describe("song song, không trạng thái (TC-080)", () => {
  it("TC-080 20 request xen kẽ bằng 4 token: mỗi response đúng chủ", async () => {
    const owners: Array<[number, string[]]> = [
      [w.an.user.id, CUSTOMER],
      [w.binh.user.id, CUSTOMER],
      [w.nvA.user.id, STAFF],
      [w.ql.user.id, ADMIN],
    ];
    const toks = await Promise.all(owners.map(async ([id]) => (await tokensFor(id)).read));
    const clients = await Promise.all(toks.map((t) => connect(t)));
    const results = await Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const k = i % 4;
        const client = clients[k];
        if (!client) throw new Error("client");
        return { k, names: await toolNames(client) };
      }),
    );
    for (const r of results) expect(r.names).toEqual(owners[r.k]?.[1]);
  });
});

void TODAY;
void Role;
