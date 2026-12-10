import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../../config/env";
import { Role } from "../../../generated/prisma/enums";
import { prisma } from "../../../lib/prisma";
import { ensureTestDatabase } from "../../../../test/db";
import { cleanupTasksWorld } from "../../../../test/taskFixtures";
import {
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
  type McpWorld,
} from "../../../../test/mcpFixtures";
import { ProposalStore } from "../ai.proposals";
import { ALL_TOOLS, executeTool } from "./registry";

// TC-133..TC-138: 5 tool Khách và dùng chung cho kết quả giống chat bước 24 (trừ liên kết).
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
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupTasksWorld();
});
afterAll(async () => {
  await stopServer();
  await prisma.$disconnect();
});

const viaChat = async (name: string, args: unknown, userId: number) => {
  const run = await executeTool(ALL_TOOLS, name, args, {
    actor: { kind: "customer", userId },
    now: new Date(),
    proposals: new ProposalStore(),
    turn: { cardIssued: false },
  });
  return { run, data: JSON.parse(run.content) as Record<string, unknown> };
};
const withoutLinks = (body: Record<string, unknown>) => {
  const { lien_ket: _links, ...rest } = body;
  void _links;
  return rest;
};

describe("MCP và chat cho cùng kết quả (TC-133, TC-138)", () => {
  it("TC-133 5 tool: dữ liệu giống hệt (trừ liên kết)", async () => {
    await bookRow(w.an.user.id, w.A1.id, TOMORROW, "18:00", "19:00");
    const client = await connect((await tokensFor(w.an.user.id)).read);
    const cases: Array<[string, Record<string, unknown>]> = [
      ["tim_san", { ngay: TOMORROW, mon: "pickleball" }],
      ["gio_trong", { slug: w.A.slug, ngay: TOMORROW }],
      [
        "bao_gia",
        { court_id: w.A1.id, ngay: TOMORROW, gio_bat_dau: "18:00", gio_ket_thuc: "19:30" },
      ],
      ["chinh_sach", { chu_de: "huy_don" }],
      ["don_cua_toi", {}],
    ];
    for (const [name, args] of cases) {
      const mcp = await call(client, name, args);
      const chat = await viaChat(name, args, w.an.user.id);
      expect(mcp.isError, name).toBe(chat.run.isError);
      expect(withoutLinks(mcp.body), name).toEqual(chat.data);
    }
  });

  it("TC-138 Nhân viên và Quản lý dùng được 4 tool chung, kết quả giống của Khách", async () => {
    const args: Array<[string, Record<string, unknown>]> = [
      ["tim_san", { ngay: TOMORROW }],
      ["gio_trong", { slug: w.A.slug, ngay: TOMORROW }],
      [
        "bao_gia",
        { court_id: w.A1.id, ngay: TOMORROW, gio_bat_dau: "18:00", gio_ket_thuc: "19:00" },
      ],
      ["chinh_sach", { chu_de: "dat_san" }],
    ];
    const customer = await connect((await tokensFor(w.an.user.id)).read);
    for (const owner of [w.nvA.user.id, w.ql.user.id]) {
      const client = await connect((await tokensFor(owner)).read);
      for (const [name, a] of args) {
        const mine = await call(client, name, a);
        const theirs = await call(customer, name, a);
        expect(mine.isError, name).toBe(false);
        expect(withoutLinks(mine.body), name).toEqual(withoutLinks(theirs.body));
      }
    }
  });
});

describe("giới hạn như chat (TC-134)", () => {
  it("TC-134 ngày, thời lượng, giờ bắt đầu", async () => {
    const client = await connect((await tokensFor(w.an.user.id)).read);
    const base = { mon: "pickleball" };
    const ok = [
      { ngay: plusDays(TODAY, 13) },
      { ngay: TOMORROW, thoi_luong_phut: 60 },
      { ngay: TOMORROW, thoi_luong_phut: 240 },
      { ngay: TOMORROW, gio_bat_dau: "18:30" },
    ];
    const bad = [
      { ngay: plusDays(TODAY, 14) },
      { ngay: plusDays(TODAY, -1) },
      { ngay: TOMORROW, thoi_luong_phut: 30 },
      { ngay: TOMORROW, thoi_luong_phut: 270 },
      { ngay: TOMORROW, gio_bat_dau: "18:15" },
    ];
    for (const a of ok)
      expect((await call(client, "tim_san", { ...base, ...a })).isError, JSON.stringify(a)).toBe(
        false,
      );
    for (const a of bad) {
      const r = await call(client, "tim_san", { ...base, ...a });
      expect(r.isError, JSON.stringify(a)).toBe(true);
      const chat = await viaChat("tim_san", { ...base, ...a }, w.an.user.id);
      expect(chat.run.isError).toBe(true);
      expect(r.body["code"]).toBe(chat.data["code"]);
    }
  });
});

describe("liên kết (TC-135, TC-136)", () => {
  it("TC-135 MCP có liên kết 'Đặt trên web' tuyệt đối; chat không có", async () => {
    const client = await connect((await tokensFor(w.an.user.id)).read);
    const args = { court_id: w.A1.id, ngay: TOMORROW, gio_bat_dau: "18:00", gio_ket_thuc: "19:30" };
    const mcp = await call(client, "bao_gia", args);
    const links = mcp.body["lien_ket"] as Array<{ label: string; url: string }>;
    const book = links.find((l) => l.label === "Đặt trên web");
    const origin = env.WEB_URL.replace(/\/$/, "");
    expect(book?.url).toBe(
      `${origin}/booking/new?courtId=${w.A1.id}&date=${TOMORROW}&start=18:00&duration=90`,
    );
    const chat = await viaChat("bao_gia", args, w.an.user.id);
    const chatLinks = chat.run.effects?.links ?? [];
    expect(chatLinks.some((l) => l.label === "Đặt trên web")).toBe(false);
    for (const l of chatLinks) if ("href" in l) expect(String(l.href).startsWith("/")).toBe(true);

    const free = await call(client, "gio_trong", { slug: w.A.slug, ngay: TOMORROW });
    expect(
      (free.body["lien_ket"] as Array<{ label: string }>).some((l) => l.label === "Đặt trên web"),
    ).toBe(true);
  });

  it("TC-136 don_cua_toi có liên kết /account/bookings; không tool đặt / huỷ", async () => {
    const client = await connect((await tokensFor(w.an.user.id)).read);
    const r = await call(client, "don_cua_toi", {});
    expect(
      (r.body["lien_ket"] as Array<{ url: string }>).some((l) =>
        l.url.endsWith("/account/bookings"),
      ),
    ).toBe(true);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names.some((n) => /dat_san|huy|de_xuat/.test(n))).toBe(false);
  });
});

describe("don_cua_toi (TC-137)", () => {
  it("TC-137 chỉ đơn của mình, tối đa 10; đơn người khác và không tồn tại → cùng lời; không PII", async () => {
    for (let i = 0; i < 12; i++)
      await bookRow(
        w.an.user.id,
        w.A1.id,
        plusDays(TODAY, 1 + Math.floor(i / 6)),
        `${String(7 + (i % 6)).padStart(2, "0")}:00`,
        `${String(8 + (i % 6)).padStart(2, "0")}:00`,
      );
    const theirs = await bookRow(w.binh.user.id, w.A2.id, TOMORROW, "20:00", "21:00");
    const client = await connect((await tokensFor(w.an.user.id)).read);
    const r = await call(client, "don_cua_toi", {});
    const orders = (r.body["don"] ??
      r.body["don_hang"] ??
      Object.values(r.body).find(Array.isArray)) as Array<Record<string, unknown>>;
    expect(orders.length).toBe(10);
    expect(JSON.stringify(orders)).not.toContain(`"id":${theirs.id}`);
    expect(piiProblems(r.text).filter((p) => p !== "ký tự @")).toEqual([]);
    expect(r.text).not.toContain("0907654321");
    // Không có tool tra cứu theo mã đơn qua MCP (IDOR): don_cua_toi nhận tham số lạ → từ chối
    const probe = await call(client, "don_cua_toi", { ma_don: theirs.id });
    expect(probe.isError).toBe(true);
    const nope = await call(client, "don_cua_toi", { ma_don: 2_000_000_000 });
    expect(nope.text).toBe(probe.text);
  });
});

void Role;
