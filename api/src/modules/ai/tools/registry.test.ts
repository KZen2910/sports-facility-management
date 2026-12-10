import { describe, expect, it, vi } from "vitest";
import { ProposalStore } from "../ai.proposals";
import {
  ALL_TOOLS,
  STRICT_SCHEMA_KEYWORDS,
  executeTool,
  sanitizeSchema,
  toAnthropicTools,
  toolJsonSchema,
  toolsFor,
} from "./registry";
import type { ToolContext } from "./tool";

// TC-032, TC-094, TC-100, TC-101: bộ tool, JSON schema strict, kiểm lại input bằng Zod.
const guestCtx = (): ToolContext => ({
  actor: { kind: "guest" },
  now: new Date("2026-12-10T07:05:00.000Z"),
  proposals: new ProposalStore(),
  turn: { cardIssued: false },
});

const PUBLIC = ["tim_san", "gio_trong", "bao_gia", "chinh_sach", "goi_y_nut"];
const CUSTOMER_ONLY = ["don_cua_toi", "de_xuat_dat", "de_xuat_huy"];

// Mọi khoá của một JSON schema, kể cả lồng nhau (không tính tên thuộc tính trong `properties`)
const keywordsOf = (node: unknown, out = new Set<string>()): Set<string> => {
  if (typeof node !== "object" || node === null) return out;
  for (const [key, value] of Object.entries(node)) {
    out.add(key);
    if (key === "properties" && typeof value === "object" && value !== null) {
      for (const sub of Object.values(value)) keywordsOf(sub, out);
    } else if (key === "items") {
      keywordsOf(value, out);
    }
  }
  return out;
};

describe("TC-094 bộ tool theo người dùng", () => {
  it("có đúng 8 tool", () => {
    expect(ALL_TOOLS.map((t) => t.name).sort()).toEqual([...PUBLIC, ...CUSTOMER_ONLY].sort());
  });

  it("vãng lai nhận đúng 5 tool công khai; khách nhận đủ 8", () => {
    expect(
      toolsFor("guest")
        .map((t) => t.name)
        .sort(),
    ).toEqual([...PUBLIC].sort());
    expect(toolsFor("customer")).toHaveLength(8);
    for (const name of CUSTOMER_ONLY) {
      expect(toolsFor("guest").map((t) => t.name)).not.toContain(name);
    }
  });

  it("tool khách gọi bởi vãng lai bị executor chặn (CAN_DANG_NHAP + nút đăng nhập), không chạy tool", async () => {
    for (const name of CUSTOMER_ONLY) {
      const run = await executeTool(toolsFor("customer"), name, {}, guestCtx());
      expect(run.isError).toBe(true);
      expect(JSON.parse(run.content).code).toBe("CAN_DANG_NHAP");
      expect(run.effects?.action).toBe("login");
      expect(run.effects?.card).toBeUndefined();
    }
  });

  it("tool không có trong bộ của người dùng, hoặc không tồn tại → TOOL_KHONG_TON_TAI", async () => {
    const run = await executeTool(toolsFor("guest"), "xoa_don", {}, guestCtx());
    expect(run.isError).toBe(true);
    expect(JSON.parse(run.content).code).toBe("TOOL_KHONG_TON_TAI");
  });
});

describe("TC-032 không tool nào nhận danh tính từ mô hình", () => {
  it("schema không có userId / user_id / email / phone, additionalProperties false", () => {
    for (const tool of ALL_TOOLS) {
      const schema = toolJsonSchema(tool) as { properties?: Record<string, unknown> };
      const names = Object.keys(schema.properties ?? {});
      for (const banned of [
        "userId",
        "user_id",
        "email",
        "phone",
        "sdt",
        "so_dien_thoai",
        "role",
      ]) {
        expect(names, `${tool.name}.${banned}`).not.toContain(banned);
      }
      expect(schema).toMatchObject({ type: "object", additionalProperties: false });
    }
  });

  it("schema strict bác tham số lạ (userId) khi parse bằng Zod", () => {
    const tool = ALL_TOOLS.find((t) => t.name === "don_cua_toi");
    expect(tool?.input.safeParse({ userId: 5 }).success).toBe(false);
    expect(tool?.input.safeParse({ so_dien_thoai: "0901" }).success).toBe(false);
  });
});

describe("TC-100 JSON schema gửi cho mô hình", () => {
  it("chỉ dùng keyword mà strict tool use hỗ trợ", () => {
    for (const tool of ALL_TOOLS) {
      for (const keyword of keywordsOf(toolJsonSchema(tool))) {
        expect(STRICT_SCHEMA_KEYWORDS.has(keyword), `${tool.name}: ${keyword}`).toBe(true);
      }
    }
  });

  it("strict: true, required khớp, không còn minLength / minimum / format", () => {
    for (const t of toAnthropicTools(ALL_TOOLS)) {
      expect(t.strict).toBe(true);
      expect(t.description?.length ?? 0).toBeGreaterThan(20);
      const text = JSON.stringify(t.input_schema);
      for (const banned of [
        "minLength",
        "maxLength",
        "minimum",
        "maximum",
        "format",
        "$schema",
        "default",
      ]) {
        expect(text, `${t.name}: ${banned}`).not.toContain(`"${banned}"`);
      }
    }
    const tim = toAnthropicTools(ALL_TOOLS).find((t) => t.name === "tim_san");
    expect(tim?.input_schema).toMatchObject({ required: ["ngay"], additionalProperties: false });
    const bao = toAnthropicTools(ALL_TOOLS).find((t) => t.name === "bao_gia");
    expect((bao?.input_schema as { required: string[] }).required.sort()).toEqual(
      ["court_id", "gio_bat_dau", "gio_ket_thuc", "ngay"].sort(),
    );
  });

  it("sanitizeSchema bỏ keyword lạ ở mọi cấp, giữ enum / pattern / description", () => {
    const out = sanitizeSchema({
      type: "object",
      properties: {
        a: { type: "string", minLength: 2, pattern: "^x$", description: "d", format: "date" },
        b: { type: "integer", minimum: 1, maximum: 5, enum: [1, 2] },
      },
      required: ["a"],
    });
    expect(out).toEqual({
      type: "object",
      properties: {
        a: { type: "string", pattern: "^x$", description: "d" },
        b: { type: "integer", enum: [1, 2] },
      },
      required: ["a"],
      additionalProperties: false,
    });
  });
});

describe("TC-101 executeTool kiểm lại input bằng Zod", () => {
  it("thiếu trường, sai kiểu, trường lạ → is_error tiếng Việt, KHÔNG gọi service", async () => {
    const ctx = guestCtx();
    const create = vi.spyOn(ctx.proposals, "create");
    const cases: Array<[string, unknown]> = [
      ["tim_san", {}],
      ["tim_san", { ngay: 20261211 }],
      ["tim_san", { ngay: "2026-12-11", nguoi: 4 }],
      [
        "bao_gia",
        { court_id: "1", ngay: "2026-12-11", gio_bat_dau: "18:00", gio_ket_thuc: "19:00" },
      ],
      ["chinh_sach", { chu_de: "khong_co" }],
      ["goi_y_nut", { loai: "xoa" }],
    ];
    for (const [name, input] of cases) {
      const run = await executeTool(toolsFor("guest"), name, input, ctx);
      expect(run.isError, name).toBe(true);
      const body = JSON.parse(run.content) as { code: string; message: string };
      expect(body.code).toBe("THAM_SO_SAI");
      expect(body.message.length).toBeGreaterThan(5);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("input hợp lệ chạy tool, kết quả là JSON và effects do máy chủ dựng", async () => {
    const run = await executeTool(
      toolsFor("guest"),
      "goi_y_nut",
      { loai: "gap_nhan_vien" },
      guestCtx(),
    );
    expect(run.isError).toBe(false);
    expect(JSON.parse(run.content)).toEqual({ ok: true });
    expect(run.effects?.action).toBe("handoff");
  });
});
